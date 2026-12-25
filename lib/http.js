'use strict';
// The page and its small API, for this computer only.

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { PORT, DEMO } = require('./config');
const { safeStat } = require('./files');
const { LEAVE_MS, fireCrew, fire, answerHook, noticeStops, checkFires } = require('./firing');
const { cpuLoad, freeMemory } = require('./pc');
const { buildState, rehearsal, details } = require('./state');
const { HOOK_PATH } = require('./stop/hook');
const { clean, briefsFor } = require('./swarm/briefs');
const { findTool, launch } = require('./swarm/terminal');
const { findByKey, folders, scan } = require('./watch');

// ---- small helpers

function readBody(req, max) {
  return new Promise((resolve) => {
    let size = 0;
    const parts = [];
    req.on('data', (b) => { size += b.length; if (size <= max) parts.push(b); });
    req.on('end', () => {
      let v = null;
      try { if (size <= max) v = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch {}
      resolve(v);
    });
  });
}
function sendJson(res, code, v) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(v));
}
function safeDecode(s) {
  try { return decodeURIComponent(s); } catch { return ''; }
}

// Only this machine's browser, by name: blocks DNS-rebinding pages from reading the logs.
const NAMES = [`localhost:${PORT}`, `127.0.0.1:${PORT}`, `[::1]:${PORT}`];
const ALLOWED_HOSTS = new Set(NAMES), ORIGINS = new Set(NAMES.map((n) => 'http://' + n));
// Anything that changes something comes from the office page itself: other websites can't send this Origin.
function fromPage(req, res) {
  if (req.method === 'POST' && ORIGINS.has(req.headers.origin)) return true;
  sendJson(res, 403, { ok: false, error: 'Not allowed.' });
  return false;
}

// ---- the page's own files

const PUBLIC = path.join(__dirname, '..', 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };

function serveStatic(res, urlPath) {
  const full = path.normalize(path.join(PUBLIC, safeDecode(urlPath).slice(1) || 'index.html'));
  const st = full.startsWith(PUBLIC + path.sep) ? safeStat(full) : null;
  if (!st || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); return; }
  const stream = fs.createReadStream(full);
  stream.on('error', () => { if (!res.headersSent) res.writeHead(404); res.end(); });
  stream.once('open', () => {
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(full)] || 'application/octet-stream', 'Cache-Control': urlPath.startsWith('/vendor/') ? 'max-age=86400' : 'no-cache' });
    stream.pipe(res);
  });
}

// ---- the live picture: looked at every second, sent when it changed

const clients = new Set();
let lastPayload = '';

function tick() {
  try {
    scan();
    noticeStops(Date.now());
    checkFires(Date.now());
    const payload = JSON.stringify(buildState(), (k, v) => (k === 'now' ? undefined : v));
    if (payload !== lastPayload) {
      lastPayload = payload;
      for (const c of clients) c.write('data: ' + payload + '\n\n');
    }
  } catch (e) {
    console.error('[agent-office-v2] scan failed:', e.message);
  }
}

function events(req, res) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
  res.write('retry: 2000\n\n');
  if (lastPayload) res.write('data: ' + lastPayload + '\n\n');
  clients.add(res);
  req.on('close', () => clients.delete(res));
}

// ---- what the page can ask for

function agent(res, key) {
  const actor = rehearsal.state(Date.now(), LEAVE_MS).find((a) => a.key === key), t = findByKey(key);
  if (actor || t) sendJson(res, 200, actor || details(t, Date.now()));
  else sendJson(res, 404, {});
}

function screenshot(res, key) {
  const t = findByKey(key);
  if (!t || !t.log.shot) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': t.log.shot.mime, 'Cache-Control': 'max-age=3600' });
  res.end(Buffer.from(t.log.shot.data, 'base64'));
}

async function fireRoute(req, res) {
  if (!fromPage(req, res)) return;
  const b = await readBody(req, 10e3), key = b && typeof b.key === 'string' ? b.key : '';
  if (rehearsal.fire(key, Date.now())) { sendJson(res, 200, { ok: true, phase: 'out' }); tick(); return; }
  const t = findByKey(key);
  if (!t) { sendJson(res, 404, { ok: false, error: "It isn't in the office any more." }); return; }
  const r = await (b.crew ? fireCrew(t) : fire(t)).catch((e) => { console.error('[agent-office-v2] fire:', e); return { ok: false, error: 'Something went wrong while stopping it.' }; });
  sendJson(res, r.ok ? 200 : 500, r);
  tick();
}

// what the swarm window needs to know: installed tools, your folders, how busy the computer is
async function setup(res) {
  sendJson(res, 200, { claude: !!findTool('claude'), codex: !!findTool('codex'), folders: folders(), pc: { free: await freeMemory(), total: os.totalmem(), cores: os.cpus().length, cpu: cpuLoad() } });
}

async function swarm(req, res) {
  if (!fromPage(req, res)) return;
  const b = (await readBody(req, 40e3)) || {};
  if (b.mode === 'stop') { rehearsal.stop(); sendJson(res, 200, { ok: true }); tick(); return; }
  const s = clean(b.mode === 'rehearse' ? { ...b, task: 'rehearsal' } : b);
  if (s.error) { sendJson(res, 400, { ok: false, error: s.error }); return; }
  if (b.mode === 'rehearse') { rehearsal.start(s, Date.now()); sendJson(res, 200, { ok: true }); tick(); return; }
  if (b.mode === 'copy') { sendJson(res, 200, { ok: true, briefs: briefsFor(s) }); return; }
  if (b.mode !== 'launch' || b.confirmed !== s.count) { sendJson(res, 400, { ok: false, error: 'The swarm was not confirmed.' }); return; }
  const r = DEMO ? { ok: false, error: 'This is the demo office: it starts no real agents.' } : await launch(s, String(b.folder || '').trim()).catch((e) => ({ ok: false, error: "Couldn't start it: " + e.message }));
  sendJson(res, r.ok ? 200 : 500, r);
}

const server = http.createServer((req, res) => {
  if (!ALLOWED_HOSTS.has(String(req.headers.host || '').toLowerCase())) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    res.end('Agent Office v2 only answers on localhost.');
    return;
  }
  let p;
  try { p = new URL(req.url, 'http://localhost').pathname; } catch { res.writeHead(400); res.end(); return; }
  if (p === '/events') events(req, res);
  else if (p === '/api/state') sendJson(res, 200, buildState());
  else if (p === '/api/pid') sendJson(res, 200, process.pid); // so a test can stop exactly this one
  else if (p.startsWith('/api/agent/')) agent(res, safeDecode(p.slice(11)));
  else if (p.startsWith('/shot/')) screenshot(res, safeDecode(p.slice(6)));
  else if (p === '/api/fire') fireRoute(req, res);
  else if (p === '/api/setup') setup(res);
  else if (p === '/api/swarm') swarm(req, res);
  else if (p === HOOK_PATH && req.method === 'POST') readBody(req, 64e6).then((b) => sendJson(res, 200, answerHook(b)));
  else serveStatic(res, p);
});

module.exports = { server, clients, tick };
