'use strict';
// Stopping a Codex chat. Codex doesn't write down which process runs which chat, but the process
// keeps the chat's files open, and the system can say exactly who that is: on Windows the Restart
// Manager, the same thing installers use to name the program that is "using this file" (it is only
// asked, nothing is stopped through it), on a Mac lsof.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { processes, holdersOf, stopTree } = require('./posix');

const run = (script) => new Promise((resolve) => {
  execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
    { windowsHide: true, timeout: 60000 }, (err, stdout) => resolve(String(stdout || '')));
});

const quote = (s) => `'${String(s).replace(/['\u2018-\u201b]/g, '$&$&')}'`;
// the file names travel in a file: a command line holds only 32,767 characters
let lists = 0;
function list(files) {
  const f = path.join(os.tmpdir(), `agent-office2-${process.pid}-${++lists}.txt`);
  fs.writeFileSync(f, files.join('\r\n'), 'utf8');
  return f;
}
const array = (f) => `[IO.File]::ReadAllLines(${quote(f)})`;

const WHO = `
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Runtime.InteropServices;
public static class Holders {
  [StructLayout(LayoutKind.Sequential)] struct Proc { public int Id; public uint Low; public uint High; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Info {
    public Proc P;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string App;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)] public string Service;
    public int Type; public uint Status; public uint Session; [MarshalAs(UnmanagedType.Bool)] public bool Restartable;
  }
  [DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)] static extern int RmStartSession(out uint h, int flags, System.Text.StringBuilder key);
  [DllImport("rstrtmgr.dll")] static extern int RmEndSession(uint h);
  [DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)] static extern int RmRegisterResources(uint h, uint n, string[] files, uint a, IntPtr b, uint c, IntPtr d);
  [DllImport("rstrtmgr.dll")] static extern int RmGetList(uint h, out uint need, ref uint n, [In, Out] Info[] list, ref uint reasons);
  // "pid:start time" of every process that has one of the files open
  public static string[] Of(string[] files) {
    var found = new List<string>();
    if (files.Length == 0) return found.ToArray();
    uint h; int r = RmStartSession(out h, 0, new System.Text.StringBuilder(64));
    if (r != 0) throw new Exception("start " + r);
    try {
      r = RmRegisterResources(h, (uint)files.Length, files, 0, IntPtr.Zero, 0, IntPtr.Zero);
      if (r != 0) throw new Exception("register " + r);
      uint n = 16, need, why = 0;
      for (int i = 0; i < 5; i++) {
        var list = new Info[n];
        r = RmGetList(h, out need, ref n, list, ref why);
        if (r == 234) { n = need + 4; continue; }
        if (r != 0) throw new Exception("list " + r);
        for (int k = 0; k < n; k++) found.Add(list[k].P.Id + ":" + (((long)list[k].P.High << 32) | list[k].P.Low));
        break;
      }
    } finally { RmEndSession(h); }
    return found.ToArray();
  }
}
'@
`;

// files: the chat's own files. others: the files of other chats that must keep running.
// Resolves to 'stopped', 'gone' (nobody has it open), 'shared' (the same process also runs one of
// the others), 'mismatch' (something else has it open), 'unsupported' (no way to tell) or 'failed'.
async function stopCodex(files, others = [], exeName = 'codex') {
  return process.platform === 'win32' ? stopWindows(files, others, exeName) : stopPosix(files, others, exeName);
}

async function stopPosix(files, others, exeName) {
  const mine = await holdersOf(files), theirs = mine && mine.size ? await holdersOf(others) : new Set();
  if (!mine || !theirs) return 'unsupported';
  const all = await processes(), name = new RegExp(`^${exeName}([-_].*)?$`, 'i');
  const running = [...mine].filter((pid) => pid !== process.pid && all.has(pid)).map((pid) => all.get(pid));
  const hits = running.filter((p) => name.test(p.name.split('/').pop()));
  if (hits.some((p) => theirs.has(p.pid))) return 'shared';
  if (!hits.length) return running.length ? 'mismatch' : 'gone';
  const results = [];
  for (const p of hits) results.push(await stopTree(p));
  return results.includes('failed') ? 'failed' : 'stopped';
}

async function stopWindows(files, others, exeName) {
  const mine = list(files), theirs = list(others);
  const out = await run(`${WHO}
try {
  $mine = @([Holders]::Of(${array(mine)}))
  $theirs = @([Holders]::Of(${array(theirs)}))
} catch { 'failed'; exit }
$me = ${process.pid}
$hits = @(); $odd = $false
foreach ($m in $mine) {
  $id, $start = $m -split ':'
  if ([int]$id -eq $me) { continue }
  $p = Get-Process -Id $id -ErrorAction SilentlyContinue
  if (-not $p) { continue }
  $null = $p.Handle # keeps this id from passing to another program
  $began = $null; try { $began = $p.StartTime.ToFileTimeUtc() } catch {}
  if ($p.ProcessName -notmatch '^${exeName}([-_].*)?$' -or "$began" -ne $start) { $odd = $true; continue }
  if ($theirs -contains $m) { 'shared'; exit }
  $hits += $p
}
if (-not $hits.Count) { if ($odd) { 'mismatch' } else { 'gone' }; exit }
$ok = $true
foreach ($p in $hits) {
  # the commands it is running go with it, unless this office is one of them
  $inside = $false; $up = $me
  for ($i = 0; $up -and $i -lt 12; $i++) { if ($up -eq $p.Id) { $inside = $true; break }; $up = (Get-CimInstance Win32_Process -Filter "ProcessId=$up").ParentProcessId }
  if ($inside) { Stop-Process -Id $p.Id -Force } else { taskkill.exe /PID $p.Id /T /F | Out-Null }
  if (-not $p.WaitForExit(5000)) { $ok = $false }
}
if ($ok) { 'stopped' } else { 'failed' }`);
  for (const f of [mine, theirs]) fs.rmSync(f, { force: true });
  return out.trim().split(/\s+/).pop() || 'failed';
}

module.exports = { stopCodex };
