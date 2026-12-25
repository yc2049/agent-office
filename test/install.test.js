'use strict';
// Installs into a temp folder, starts what was installed, and asks it for its page.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawnSync, execFileSync } = require('child_process');

const win = process.platform === 'win32', mac = process.platform === 'darwin';
const ROOT = path.join(__dirname, '..');
const get = (port, p) => new Promise((resolve) => {
  http.get({ host: '127.0.0.1', port, path: p, headers: { Host: 'localhost:' + port } }, (r) => { let s = ''; r.on('data', (c) => { s += c; }); r.on('end', () => resolve({ code: r.statusCode, body: s })); }).on('error', () => resolve({ code: 0, body: '' }));
});

test('installs, starts and serves its page, and leaves strange folders alone', async () => {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "sr-office2 install it's ")));
  const dir = path.join(tmp, mac ? 'Agent Office v2.app' : 'Agent Office v2'), port = 4950 + Math.floor(Math.random() * 40);
  const app = mac ? path.join(dir, 'Contents', 'Resources', 'app') : dir;
  const install = (to) => spawnSync(process.execPath, [path.join(ROOT, 'install', 'setup.js'), '--dir', to, '--shortcuts', path.join(tmp, 'links')], { encoding: 'utf8' });
  let pid = 0;
  try {
    for (const time of ['first', 'update']) { const r = install(dir); assert.equal(r.status, 0, time + ': ' + r.stderr); }
    for (const f of ['server.js', 'launch.js', 'LICENSE', 'public/index.html', 'public/vendor/three/three.core.js']) assert.ok(fs.existsSync(path.join(app, f)), f);
    assert.ok(!fs.existsSync(path.join(app, 'test')) && !fs.existsSync(path.join(app, 'tools')), 'only what it needs');
    if (win) assert.deepEqual(fs.readdirSync(path.join(tmp, 'links')), ['Agent Office v2.lnk']);
    if (mac) execFileSync('/usr/bin/plutil', ['-lint', path.join(dir, 'Contents', 'Info.plist')]);

    // started the way a click does it, only without the window
    const env = { ...process.env, AGENT_OFFICE2_PORT: String(port), AGENT_OFFICE2_ROOT: path.join(tmp, 'logs'), AGENT_OFFICE2_CODEX_HOME: path.join(tmp, 'codex'), AGENT_OFFICE2_SETTINGS: path.join(tmp, 'settings.json'), AGENT_OFFICE2_SESSIONS: path.join(tmp, 'sessions') };
    const r = mac ? spawnSync(path.join(dir, 'Contents', 'MacOS', 'agent-office'), ['--no-window'], { env, encoding: 'utf8' }) : spawnSync(process.execPath, [path.join(app, 'launch.js'), '--no-window'], { env, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    pid = Number((await get(port, '/api/pid')).body);
    const page = await get(port, '/');
    assert.equal(page.code, 200);
    assert.match(page.body, /<title>Agent Office v2/);
    for (const m of page.body.matchAll(/(?:src|href)="(\/[^"]+)"/g)) assert.equal((await get(port, m[1])).code, 200, m[1]);
    assert.equal((await get(port, '/../server.js')).code, 404);
    assert.equal((await get(port, '/..%2fserver.js')).code, 404, 'nothing outside its public folder');

    const strange = path.join(tmp, 'photos');
    fs.mkdirSync(strange); fs.writeFileSync(path.join(strange, 'cat.jpg'), 'x');
    assert.notEqual(install(strange).status, 0);
    assert.deepEqual(fs.readdirSync(strange), ['cat.jpg']);
  } finally {
    if (pid) try { process.kill(pid); } catch {}
    await new Promise((ok) => setTimeout(ok, 300));
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
});
