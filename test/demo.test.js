'use strict';
// Someone you fire in the demo office stays fired.
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

test('a fired demo agent stays away', { timeout: 40000 }, async () => {
  const port = 4900 + Math.floor(Math.random() * 40), root = path.join(os.tmpdir(), 'agent-office2-test-demo-' + process.pid);
  const ask = (method, p, body) => new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, path: p, method, headers: { Host: 'localhost:' + port, Origin: 'http://localhost:' + port, 'Content-Type': 'application/json' } }, (x) => { let s = ''; x.on('data', (c) => { s += c; }); x.on('end', () => resolve(JSON.parse(s))); });
    r.on('error', reject); r.end(body && JSON.stringify(body));
  });
  const until = async (ms, f) => { for (const end = Date.now() + ms; Date.now() < end;) { try { const v = await f(); if (v) return v; } catch {} await new Promise((ok) => setTimeout(ok, 200)); } return null; };
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'tools', 'demo-server.js'), '--port', String(port), '--root', root, '--leads', '1', '--helpers', '0', '--codex', '1'], { stdio: 'ignore' });
  try {
    const list = async () => (await ask('GET', '/api/state')).agents;
    const team = await until(15000, async () => { const l = await list(); return l.length >= 2 && l; });
    assert.ok(team, 'the demo has agents');
    for (const a of team.filter((x) => !x.parent)) assert.equal((await ask('POST', '/api/fire', { key: a.key })).ok, true);
    // a log line more than 5 seconds after firing used to count as hired back
    const back = await until(9000, async () => (await list()).find((a) => a.status !== 'fired'));
    assert.equal(back, null, 'back at work: ' + JSON.stringify(back));
  } finally {
    if (srv.exitCode === null) { const gone = new Promise((ok) => srv.once('exit', ok)); srv.kill(); await gone; }
    for (const d of [root, root + '-codex']) fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});
