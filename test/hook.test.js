'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn } = require('child_process');
const { TemporaryHook, HOOK_PATH, hasStopped } = require('../lib/stop/hook');

const made = [];
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sr-office2-hook-')); made.push(d); return d; };
test.after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });
const read = (f) => fs.readFileSync(f, 'utf8');
const ORIGINAL = '{\r\n    "model": "opus",\r\n  "hooks": { "PreToolUse": [ { "matcher": "Bash", "hooks": [ { "type": "command", "command": "guard" } ] } ], "Stop": [] }\r\n}';

test('the hook is added beside existing ones and the file comes back byte for byte', () => {
  const f = path.join(tmp(), 'settings.json');
  fs.writeFileSync(f, ORIGINAL);
  const h = new TemporaryHook(f, 4999);
  h.install();
  const s = JSON.parse(read(f));
  assert.equal(s.model, 'opus');
  assert.equal(s.hooks.PreToolUse.length, 2);
  assert.equal(s.hooks.PreToolUse[0].hooks[0].command, 'guard');
  assert.equal(s.hooks.PreToolUse[1].hooks[0].url, 'http://127.0.0.1:4999' + HOOK_PATH);
  h.install();
  assert.equal(JSON.parse(read(f)).hooks.PreToolUse.length, 2, 'not added twice');
  h.remove();
  assert.equal(read(f), ORIGINAL);
  h.remove();
  assert.equal(read(f), ORIGINAL);
});

test('someone else changed the settings meanwhile: their change stays, only ours goes', () => {
  const f = path.join(tmp(), 'settings.json');
  fs.writeFileSync(f, ORIGINAL);
  const h = new TemporaryHook(f, 4999);
  h.install();
  const s = JSON.parse(read(f)); s.model = 'sonnet'; fs.writeFileSync(f, JSON.stringify(s));
  h.remove();
  const after = JSON.parse(read(f));
  assert.equal(after.model, 'sonnet');
  assert.deepEqual(after.hooks.PreToolUse.map((m) => m.hooks[0].command), ['guard']);
});

test('a leftover from a crash is cleaned up; another office on another port keeps its hook', () => {
  const f = path.join(tmp(), 'settings.json');
  fs.writeFileSync(f, '{"a":1}');
  new TemporaryHook(f, 4999).install();
  new TemporaryHook(f, 5000).remove();
  assert.ok(read(f).includes(':4999'));
  new TemporaryHook(f, 4999).remove();
  assert.deepEqual(JSON.parse(read(f)), { a: 1 });
});

test('no settings file: made and removed again; broken settings are never touched', () => {
  const f = path.join(tmp(), 'settings.json');
  const h = new TemporaryHook(f, 4999);
  h.install();
  assert.ok(fs.existsSync(f));
  h.remove();
  assert.ok(!fs.existsSync(f));
  fs.writeFileSync(f, '{ broken');
  assert.throws(() => h.install());
  assert.equal(read(f), '{ broken');
});

test('a linked settings file stays a link', (t) => {
  const d = tmp(), real = path.join(d, 'real.json'), link = path.join(d, 'settings.json');
  fs.writeFileSync(real, ORIGINAL);
  try { fs.symlinkSync(real, link, 'file'); } catch { t.skip('making links needs Developer Mode'); return; }
  const h = new TemporaryHook(link, 4999);
  h.install();
  assert.ok(fs.lstatSync(link).isSymbolicLink() && read(real).includes(HOOK_PATH));
  h.remove();
  assert.equal(read(real), ORIGINAL);
});

test('cleaning up fails once: it stays marked and the next try succeeds', () => {
  const f = path.join(tmp(), 'settings.json');
  fs.writeFileSync(f, '{"a":1}');
  new TemporaryHook(f, 4999).install();
  const good = read(f);
  const h = new TemporaryHook(f, 4999); // the office was restarted
  fs.writeFileSync(f, good.slice(0, -4)); // someone is halfway through writing it
  assert.throws(() => h.remove());
  assert.ok(h.dirty);
  fs.writeFileSync(f, good);
  h.install(); // already there
  assert.ok(h.dirty);
  h.remove();
  assert.ok(!h.dirty);
  assert.deepEqual(JSON.parse(read(f)), { a: 1 });
});

test('a helper counts as stopped only when its log ends or stays quiet', () => {
  const at = 1e6, s = (o) => hasStopped({ stoppedAt: at, lastActive: at, ended: false, now: at + 5000, ...o });
  assert.equal(s({}), false, 'too early to say');
  assert.equal(s({ ended: true }), true);
  assert.equal(s({ now: at + 21e3 }), true, 'quiet since');
  assert.equal(s({ lastActive: at + 15e3, now: at + 30e3 }), false, 'it carried on');
  assert.equal(s({ lastActive: at + 15e3, now: at + 110e3 }), true, 'then went quiet');
});

test('server: Fire works only from the office page, asks the helper to stop, then cleans up', async () => {
  const d = tmp(), port = 4600 + Math.floor(Math.random() * 300);
  const settings = path.join(d, 'settings.json');
  fs.writeFileSync(settings, ORIGINAL);
  const subs = path.join(d, 'root', 'proj', 'sess', 'subagents');
  fs.mkdirSync(subs, { recursive: true });
  const line = (o) => JSON.stringify({ timestamp: new Date().toISOString(), ...o }) + '\n';
  const work = line({ type: 'user', message: { content: 'go' } }) + line({ type: 'assistant', message: { content: [{ type: 'tool_use', id: '1', name: 'Bash', input: { command: 'x' } }] } });
  fs.writeFileSync(path.join(d, 'root', 'proj', 'sess.jsonl'), work);
  for (const a of ['h1', 'h2']) fs.writeFileSync(path.join(subs, `agent-${a}.jsonl`), work);
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js'), '--port', String(port), '--root', path.join(d, 'root')], { env: { ...process.env, AGENT_OFFICE2_SETTINGS: settings, AGENT_OFFICE2_SESSIONS: path.join(d, 'none') }, stdio: 'ignore' });
  const call = (p, body, headers = {}) => new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, path: p, method: body ? 'POST' : 'GET', headers }, (res) => { let s = ''; res.on('data', (c) => (s += c)); res.on('end', () => resolve({ code: res.statusCode, v: JSON.parse(s) })); });
    r.on('error', reject); r.end(body && JSON.stringify(body));
  });
  const page = { Origin: `http://localhost:${port}` };
  try {
    for (let i = 0; i < 60; i++) { try { if ((await call('/api/state')).v.agents.length === 3) break; } catch {} await new Promise((r) => setTimeout(r, 100)); }
    assert.equal((await call('/api/fire', { key: 'a_h1' })).code, 403, 'no origin');
    assert.equal((await call('/api/fire', { key: 'a_h1' }, { Origin: 'https://evil.example' })).code, 403);
    assert.equal((await call('/api/fire', { key: 'a_nobody' }, page)).code, 404);
    assert.equal(read(settings), ORIGINAL);

    assert.deepEqual((await call('/api/fire', { key: 'a_h1' }, page)).v, { ok: true, phase: 'pending' });
    assert.ok(read(settings).includes(HOOK_PATH));
    assert.deepEqual((await call(HOOK_PATH, { agent_id: 'h2', tool_name: 'Bash' })).v, {}, 'the other helper carries on');
    assert.deepEqual((await call(HOOK_PATH, { tool_name: 'Bash' })).v, {}, 'so does the lead');
    const stop = (await call(HOOK_PATH, { agent_id: 'h1', tool_name: 'Bash' })).v;
    assert.equal(stop.continue, false);
    assert.equal(stop.hookSpecificOutput.permissionDecision, 'deny');
    // it carries on anyway: still refused, still shown as packing up
    await new Promise((r) => setTimeout(r, 1200));
    assert.equal((await call(HOOK_PATH, { agent_id: 'h1', tool_name: 'Read' })).v.continue, false);
    const h1 = (await call('/api/state')).v.agents.find((a) => a.key === 'a_h1');
    assert.deepEqual([h1.status, h1.firing], ['working', true]);
    // now its log ends
    fs.appendFileSync(path.join(subs, 'agent-h1.jsonl'), line({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: '1', content: 'x' }] } }) + line({ type: 'assistant', message: { stop_reason: 'end_turn', content: [{ type: 'text', text: 'stopped' }] } }));
    for (let i = 0; i < 40 && read(settings) !== ORIGINAL; i++) await new Promise((r) => setTimeout(r, 100));
    assert.equal(read(settings), ORIGINAL, 'settings restored once it stopped');
    const st = Object.fromEntries((await call('/api/state')).v.agents.map((a) => [a.key, a.status]));
    assert.deepEqual([st.a_h1, st.a_h2, st.s_sess], ['fired', 'working', 'working']);

    // no process found for a lead that is clearly busy: say so instead of pretending
    const r = await call('/api/fire', { key: 's_sess' }, page);
    assert.deepEqual([r.code, r.v.ok], [500, false]);
    assert.equal((await call('/api/state')).v.agents.find((a) => a.key === 's_sess').status, 'working');
  } finally { srv.kill(); }
});
