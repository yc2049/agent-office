const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { clean, briefsFor } = require('../lib/swarm/briefs');
const { behindCmd, launch, openLead, macScript } = require('../lib/swarm/terminal');
const { Rehearsal } = require('../lib/swarm/rehearsal');

test('refuses an empty task, a silly number and an unknown tool', () => {
  assert.ok(clean({ task: '  ', count: 8, tool: 'claude' }).error);
  assert.ok(clean({ task: 'x', count: 1, tool: 'claude' }).error);
  assert.ok(clean({ task: 'x', count: 129, tool: 'claude' }).error);
  assert.ok(clean({ task: 'x', count: 'many', tool: 'claude' }).error);
  assert.ok(clean({ task: 'x', count: 8, tool: 'rm' }).error);
  assert.deepEqual(clean({ task: ' a\u0007b\r\nc ', count: '53', tool: 'both' }), { task: 'a b\nc', count: 53, tool: 'both', zerg: false });
});

test("from 80 helpers on it is zerging: bases, a board, and a second wave that only checks", () => {
  assert.equal(clean({ task: "x", count: 79, tool: "claude" }).zerg, false);
  const z = clean({ task: "Build it all", count: 80, tool: "claude" });
  assert.equal(z.zerg, true);
  const [one] = briefsFor(z);
  assert.match(one.text, /^Zerg this: Build it all/);
  for (const re of [/main base/, /own base/, /up to 80 in all/, /not a goal/, /ZERG\.md/, /second wave/]) assert.match(one.text, re);
  const two = briefsFor(clean({ task: "Build it all", count: 80, tool: "both" }));
  for (const b of two) { assert.match(b.text, /^Zerg this/); assert.match(b.text, /up to 40 in all/); assert.match(b.text, /Another lead/); }
  assert.ok(!/Zerg/.test(briefsFor(clean({ task: "x", count: 53, tool: "claude" }))[0].text));
});

test("a zerg rehearsal: a few bases first, then everybody at once", () => {
  const r = new Rehearsal(), t = 1e6;
  r.start(clean({ task: "x", count: 80, tool: "claude" }), t);
  assert.equal(r.state(t + 3000, 5000).length, 1 + 8);
  const all = r.state(t + 6000, 5000);
  assert.equal(all.length, 1 + 80);
  assert.deepEqual(all.filter((a) => a.zerg).map((a) => a.kind), ["session"]);
});

test('one brief per lead; Claude and Codex share the helpers', () => {
  const one = briefsFor({ task: 'Build a bridge', count: 53, tool: 'claude' });
  assert.equal(one.length, 1);
  assert.match(one[0].text, /Build a bridge/);
  assert.match(one[0].text, /up to 53 helpers/);
  const two = briefsFor({ task: 'Build a bridge', count: 9, tool: 'both' });
  assert.deepEqual(two.map((b) => b.tool), ['claude', 'codex']);
  assert.match(two[0].text, /up to 5 helpers/);
  assert.match(two[1].text, /up to 4 helpers/);
});

test('nothing starts without the folder and the tool', async () => {
  const s = { task: 'x', count: 4, tool: 'claude' };
  const never = () => assert.fail('must not open anything');
  assert.match((await launch(s, 'relative', never)).error, /folder/);
  assert.match((await launch(s, path.join(os.tmpdir(), 'no-such-folder-here'), never)).error, /folder/);
  process.env.AGENT_OFFICE2_CODEX = 'C:\\nope\\codex.exe';
  try { assert.match((await launch({ ...s, tool: 'codex' }, os.tmpdir(), never)).error, /Codex isn't installed/); } finally { delete process.env.AGENT_OFFICE2_CODEX; }
});

test('the terminal gets the brief exactly, whatever is typed in it', { skip: process.platform !== 'win32' }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sr-swarm it's & co "));
  const out = path.join(dir, 'got.json');
  // a stand-in for the agent: a tiny program that writes down what it was given, then closes the window
  const src = path.join(dir, 'fake.cs'), exe = path.join(dir, 'fake.exe');
  fs.writeFileSync(src, 'using System;using System.IO;using System.Diagnostics;class F{static void Main(string[] a){File.WriteAllLines("got.tmp",new[]{a.Length.ToString(),Environment.CurrentDirectory,Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes(a.Length>0?a[0]:""))});File.Move("got.tmp","got.json");}}');
  const { execFileSync } = require('child_process');
  execFileSync(path.join(process.env.WINDIR, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'), ['/nologo', '/out:' + exe, src]);
  const text = 'Swarm this: say "hi" & del * ; $(calc) `whoami` %PATH% \'quoted\' é 🐝\nsecond line \\"end\\';
  let shell = null;
  try {
    const r = await openLead({ tool: 'claude', text }, dir, exe);
    assert.deepEqual(r, { ok: true });
    for (let i = 0; i < 200 && !fs.existsSync(out); i++) await new Promise((ok) => setTimeout(ok, 100));
    const [n, cwd, got] = fs.readFileSync(out, 'utf8').trim().split(/\r?\n/);
    assert.equal(n, '1');
    assert.equal(fs.realpathSync.native(cwd), fs.realpathSync.native(dir)); // native: also when one is a short name (RUNNER~1)
    assert.equal(Buffer.from(got, 'base64').toString('utf8'), text);
    assert.equal(fs.readdirSync(os.tmpdir()).filter((f) => f.startsWith(`agent-office2-swarm-${process.pid}-`)).length, 0, 'the brief is tidied up');
  } finally {
    // close the window this test opened: the shell whose folder script names our stand-in
    const ps = `Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -match '-EncodedCommand ([A-Za-z0-9+/]{40,}=*)\\s*$' -and [Text.Encoding]::Unicode.GetString([Convert]::FromBase64String($Matches[1])).Contains('${path.basename(dir).replace(/'/g, "''''")}') -and $_.ProcessId -ne $PID } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force; $_.ProcessId }`;
    shell = execFileSync('powershell.exe', ['-NoProfile', '-Command', ps], { encoding: 'utf8' }).trim();
    await new Promise((ok) => setTimeout(ok, 300));
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
  assert.match(shell, /^\d+$/, 'closed its own window');
});

test('the same on a Mac: what Terminal runs', { skip: process.platform === 'win32' }, () => {
  const { execFileSync } = require('child_process');
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "sr-swarm it's & co ")));
  try {
    const exe = path.join(dir, 'fake agent'), file = path.join(dir, 'x.command');
    fs.writeFileSync(exe, '#!/bin/bash\nprintf "%s|%s" "$#" "$1" > got\npwd > where\n', { mode: 0o755 });
    const text = 'Swarm this: say "hi" & del * ; $(calc) `whoami` $HOME \'quoted\' é 🐝\nsecond line \\"end\\';
    fs.writeFileSync(file, macScript({ tool: 'claude', text }, dir, exe), { mode: 0o700 });
    execFileSync(file, { env: { ...process.env, SHELL: '/usr/bin/true' } });
    assert.equal(fs.readFileSync(path.join(dir, 'got'), 'utf8'), '1|' + text);
    assert.equal(fs.readFileSync(path.join(dir, 'where'), 'utf8').trim(), dir);
    assert.ok(!fs.existsSync(file), 'the script is tidied up');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('a rehearsal fills up, finishes and goes away by itself', () => {
  const r = new Rehearsal();
  r.start({ count: 53, tool: 'both' }, 1e6);
  assert.equal(r.state(1e6, 14e3).length, 2);
  const full = r.state(1e6 + 9000, 14e3);
  assert.equal(full.length, 55);
  assert.ok(full.every((a) => a.rehearsal && a.usage.tokens === 0));
  assert.deepEqual([full.filter((a) => a.tool === 'claude' && a.parent).length, full.filter((a) => a.tool === 'codex' && a.parent).length], [27, 26]);
  const lead = full.find((a) => !a.parent && a.tool === 'codex');
  r.fire(lead.key, 1e6 + 10e3);
  assert.equal(r.state(1e6 + 11e3, 14e3).filter((a) => a.status === 'fired').length, 27);
  assert.equal(r.state(1e6 + 25e3, 14e3).length, 28);
  assert.equal(r.state(1e6 + 74e3, 14e3).filter((a) => a.status === 'done').length, 27);
  assert.equal(r.state(1e6 + 76e3, 14e3).length, 0);
  assert.equal(r.on, false);
});

test('finds the program behind an npm .cmd, so the brief arrives unchanged', { skip: process.platform !== 'win32' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sr-swarm-npm-'));
  try {
    const js = path.join(dir, 'node_modules', '@openai', 'codex', 'bin', 'codex.js');
    fs.mkdirSync(path.dirname(js), { recursive: true });
    fs.writeFileSync(js, '');
    const cmd = path.join(dir, 'codex.cmd');
    fs.writeFileSync(cmd, '@ECHO off\r\nSETLOCAL\r\nCALL :find_dp0\r\nendLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\node_modules\\@openai\\codex\\bin\\codex.js" %*\r\n');
    assert.deepEqual(behindCmd(cmd), [process.execPath, js]);
    fs.writeFileSync(cmd, '@echo something else');
    assert.equal(behindCmd(cmd), null);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
