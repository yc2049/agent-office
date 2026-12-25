'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const { findSessions, stopLead } = require('../lib/stop/claude');

const made = [];
const dir = () => { made.push(fs.mkdtempSync(path.join(os.tmpdir(), 'sr-office2-fire-'))); return made.at(-1); };
test.after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); });
const alive = (p) => p.exitCode === null && p.signalCode === null;
const win = process.platform === 'win32';

// a harmless stand-in for a chat's process
function dummy(...args) {
  const p = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)', ...args], { stdio: 'ignore' });
  const procStart = win ? execFileSync('powershell.exe', ['-NoProfile', '-Command', `(Get-Process -Id ${p.pid}).StartTime.ToFileTimeUtc()`]).toString().trim() : '';
  return { p, procStart, startedAt: Date.now() };
}
const record = (d, o) => fs.writeFileSync(path.join(d, o.pid + '.json'), JSON.stringify(o));

test('finds the process of a chat, and only that chat', () => {
  const d = dir();
  record(d, { pid: 1001, sessionId: 'a', procStart: '5', startedAt: 1 });
  record(d, { pid: 1002, sessionId: 'a', procStart: '6', startedAt: 2 });
  record(d, { pid: 1003, sessionId: 'b', procStart: '7', startedAt: 3 });
  fs.writeFileSync(path.join(d, '1004.json'), 'not json');
  fs.writeFileSync(path.join(d, '1005.json'), JSON.stringify({ pid: 9, sessionId: 'c' })); // file and record disagree
  const pids = (id, where = d) => findSessions(where, id).map((s) => s.pid);
  assert.deepEqual(pids('a'), [1002, 1001], 'newest first');
  assert.deepEqual(pids('b'), [1003]);
  assert.deepEqual(pids('c'), []);
  assert.deepEqual(pids('nobody'), []);
  assert.deepEqual(pids('a', path.join(d, 'missing')), []);
});

test('a chat open in two places: both stop, and an old leftover record changes nothing', async () => {
  const d = dir(), one = dummy(), two = dummy(), other = dummy();
  try {
    record(d, { pid: one.p.pid, sessionId: 'x', procStart: one.procStart, startedAt: one.startedAt });
    record(d, { pid: two.p.pid, sessionId: 'x', procStart: two.procStart, startedAt: two.startedAt });
    record(d, { pid: other.p.pid, sessionId: 'x', procStart: '134000000000000000', startedAt: 0 });
    assert.equal(await stopLead(d, 'x', 'node'), 'stopped');
    await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual([alive(one.p), alive(two.p), alive(other.p)], [false, false, true]);
  } finally { one.p.kill(); two.p.kill(); other.p.kill(); }
});

test('an office started from inside that chat survives; the chat itself stops', async () => {
  const d = dir();
  // chat (node) -> its child runs stopLead on the chat, like an office opened by it
  const child = `const { stopLead } = require(${JSON.stringify(path.join(__dirname, '..', 'lib', 'stop', 'claude.js'))}); const fs = require('fs'); const go = setInterval(() => { if (!fs.existsSync(${JSON.stringify(path.join(d, 'go'))})) return; clearInterval(go); stopLead(${JSON.stringify(d)}, 'me', 'node').then((r) => fs.writeFileSync(${JSON.stringify(path.join(d, 'result'))}, r)); }, 50);`;
  const p = spawn(process.execPath, ['-e', `require('child_process').spawn(process.execPath, ['-e', ${JSON.stringify(child)}], { stdio: 'ignore', detached: true }); setInterval(() => {}, 1000)`], { stdio: 'ignore' });
  try {
    const procStart = win && execFileSync('powershell.exe', ['-NoProfile', '-Command', `(Get-Process -Id ${p.pid}).StartTime.ToFileTimeUtc()`]).toString().trim();
    record(d, { pid: p.pid, sessionId: 'me', procStart, startedAt: Date.now() });
    fs.writeFileSync(path.join(d, 'go'), '');
    for (let i = 0; i < 150 && !fs.existsSync(path.join(d, 'result')); i++) await new Promise((r) => setTimeout(r, 100));
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(fs.readFileSync(path.join(d, 'result'), 'utf8'), 'stopped', 'the office lived to say so');
    assert.ok(!alive(p));
  } finally { p.kill(); }
});

test('firing a lead stops its process and no other', async () => {
  const d = dir(), one = dummy(), two = dummy();
  try {
    record(d, { pid: one.p.pid, sessionId: 'one', procStart: one.procStart, startedAt: one.startedAt });
    record(d, { pid: two.p.pid, sessionId: 'two', procStart: two.procStart, startedAt: two.startedAt });
    assert.equal(await stopLead(d, 'one', 'node'), 'stopped');
    await new Promise((r) => setTimeout(r, 100));
    assert.ok(!alive(one.p) && alive(two.p));
    assert.equal(await stopLead(d, 'one', 'node'), 'gone');
  } finally { one.p.kill(); two.p.kill(); }
});

test('a reused process id is left alone: wrong start time or wrong program', async () => {
  const d = dir(), one = dummy();
  try {
    record(d, { pid: one.p.pid, sessionId: 'old', procStart: '134000000000000000', startedAt: 1 });
    assert.equal(await stopLead(d, 'old', 'node'), 'mismatch');
    record(d, { pid: one.p.pid, sessionId: 'old', procStart: one.procStart, startedAt: one.startedAt });
    assert.equal(await stopLead(d, 'old', 'claude'), 'mismatch');
    record(d, { pid: one.p.pid, sessionId: 'old', procStart: win ? "1; calc" : '', startedAt: 1 });
    assert.equal(await stopLead(d, 'old', 'node'), 'mismatch');
    assert.ok(alive(one.p));
  } finally { one.p.kill(); }
});

test('Claude Code installed with npm runs inside node: it stops, any other node does not', async () => {
  const d = dir(), npm = dummy('node_modules/@anthropic-ai/claude-code/cli.js'), other = dummy();
  try {
    record(d, { pid: npm.p.pid, sessionId: 'npm', procStart: npm.procStart, startedAt: npm.startedAt });
    record(d, { pid: other.p.pid, sessionId: 'other', procStart: other.procStart, startedAt: other.startedAt });
    assert.deepEqual([await stopLead(d, 'npm'), await stopLead(d, 'other')], ['stopped', 'mismatch']);
    await new Promise((r) => setTimeout(r, 100));
    assert.deepEqual([alive(npm.p), alive(other.p)], [false, true]);
  } finally { npm.p.kill(); other.p.kill(); }
});
