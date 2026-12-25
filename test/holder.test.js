const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { stopCodex } = require('../lib/stop/codex');

const win = process.platform === 'win32';
// on Linux lsof isn't always there
const skip = !win && spawnSync('lsof', ['-v']).error ? 'no lsof' : false;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sr-office2 it's "));
const started = [];
test.after(async () => {
  await Promise.all(started.filter(alive).map((p) => new Promise((r) => { p.once('exit', r); p.kill(); })));
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

// a stand-in for Codex: a program called codex that keeps files open
const fake = path.join(dir, win ? 'codex.exe' : 'codex');
// a link is quicker, but Node 20 on Windows can't delete a second name of a program that is running
const copy = () => fs.copyFileSync(process.execPath, fake);
if (win && parseInt(process.versions.node) < 22) copy(); else try { fs.linkSync(process.execPath, fake); } catch { copy(); }
async function hold(exe, files) {
  const p = spawn(exe, ['-e', `for (const f of ${JSON.stringify(files)}) require('fs').openSync(f, 'a'); console.log('ready'); setInterval(() => {}, 1000);`], { stdio: ['ignore', 'pipe', 'inherit'] });
  started.push(p);
  await new Promise((r) => p.stdout.once('data', r));
  return p;
}
const file = (n) => { const f = path.join(dir, n); fs.writeFileSync(f, ''); return f; };
const alive = (p) => p.exitCode === null && p.signalCode === null;

test('stops exactly the Codex that has the chat open', { skip }, async () => {
  const [a, b] = [file('a.jsonl'), file('b.jsonl')];
  const [pa, pb] = [await hold(fake, [a]), await hold(fake, [b])];
  const gone = new Promise((r) => pa.once('exit', r));
  assert.equal(await stopCodex([a, path.join(dir, 'no-such.lock')], [b]), 'stopped');
  await gone;
  assert.ok(alive(pb), 'the other Codex keeps running');
  assert.equal(await stopCodex([a], [b]), 'gone');
});

test('copes with a hundred other chats, more than fits on a command line', { skip }, async () => {
  const g = file('g.jsonl');
  const many = Array.from({ length: 100 }, (_, i) => file(`rollout-2026-12-23T10-00-00-019b4a00-0000-7000-8000-${String(i).padStart(12, '0')}-${'x'.repeat(60)}.jsonl`));
  const p = await hold(fake, [g]);
  const gone = new Promise((r) => p.once('exit', r));
  assert.equal(await stopCodex([g], many), 'stopped');
  await gone;
  assert.equal(fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith(`agent-office2-${process.pid}-`)).length, 0, 'its lists are tidied up');
});

test('leaves a process alone that also runs another chat', { skip }, async () => {
  const [c, d] = [file('c.jsonl'), file('d.jsonl')];
  const p = await hold(fake, [c, d]);
  assert.equal(await stopCodex([c], [d]), 'shared');
  assert.ok(alive(p));
});

test('never stops another program that has the file open', { skip }, async () => {
  const e = file('e.jsonl');
  const p = await hold(process.execPath, [e]);
  assert.equal(await stopCodex([e], []), 'mismatch');
  assert.ok(alive(p));
});
