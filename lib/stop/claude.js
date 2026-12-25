'use strict';
// Really stops an agent when you click Fire.
//
// A lead is one Claude Code process. Claude Code records each one in ~/.claude/sessions/<pid>.json
// with the chat it runs and the moment it started. Process ids get reused, so a process
// is only stopped when its name and start time match that record too.

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { processes, commandOf, stopTree } = require('./posix');

const run = (file, args) => new Promise((resolve) => {
  execFile(file, args, { windowsHide: true, timeout: 15000 }, (err, stdout, stderr) => resolve({ err, out: String(stdout || ''), stderr: String(stderr || '') }));
});

// The processes of a chat, from Claude Code's own records, newest first: [{ pid, procStart, startedAt }].
// Usually one; two when the same chat is open in two places.
function findSessions(sessionsDir, sessionId) {
  let names;
  try { names = fs.readdirSync(sessionsDir); } catch { return []; }
  const found = [];
  for (const n of names) {
    if (!/^\d+\.json$/.test(n)) continue;
    let r;
    try { r = JSON.parse(fs.readFileSync(path.join(sessionsDir, n), 'utf8')); } catch { continue; }
    if (r.sessionId !== sessionId || r.pid !== Number(n.slice(0, -5)) || !(r.pid > 4)) continue;
    found.push({ pid: r.pid, procStart: String(r.procStart || ''), startedAt: Number(r.startedAt) || 0 });
  }
  return found.sort((a, b) => b.startedAt - a.startedAt);
}

// Checks and stops in one go, so the id can't pass to another program in between.
async function stopWindows({ pid, procStart }, exeName) {
  if (!/^\d+$/.test(procStart)) return 'mismatch';
  const script = `$p = Get-Process -Id ${Number(pid)} -ErrorAction SilentlyContinue
if (-not $p) { 'gone'; exit }
$began = $null
try { $began = $p.StartTime.ToFileTimeUtc() } catch {}
if (-not $began) { 'failed'; exit }
# installed with npm it is node.exe, and only its command says it is Claude Code
$fits = $p.ProcessName -eq '${exeName}' -or ($p.ProcessName -in 'node', 'bun' -and (Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}").CommandLine -like '*${exeName}*')
if (-not $fits -or $began -ne ${procStart}) { 'mismatch'; exit }
# the commands it is running go with it, unless this office is one of them
$inside = $false; $up = ${process.pid}
for ($i = 0; $up -and $i -lt 12; $i++) { if ($up -eq ${Number(pid)}) { $inside = $true; break }; $up = (Get-CimInstance Win32_Process -Filter "ProcessId=$up").ParentProcessId }
if ($inside) { Stop-Process -Id ${Number(pid)} -Force } else { taskkill.exe /PID ${Number(pid)} /T /F | Out-Null }
if ($p.WaitForExit(5000)) { 'stopped' } else { 'failed' }`;
  const { out } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script]);
  return out.trim().split(/\s+/).pop() || 'failed';
}

// On a Mac the record's own time is compared: the process began at most a few seconds before it.
async function stopPosix({ pid, startedAt }, exeName) {
  const p = (await processes()).get(pid);
  if (!p) return 'gone';
  if (!(Math.abs(p.began - startedAt) < 60e3)) return 'mismatch';
  if (!p.name.includes(exeName) && !(await commandOf(pid)).includes(exeName)) return 'mismatch';
  return stopTree(p);
}

// Resolves to 'stopped', 'gone' (it wasn't running any more), 'mismatch' or 'failed'.
async function stopLead(sessionsDir, sessionId, exeName = 'claude') {
  const results = [];
  for (const s of findSessions(sessionsDir, sessionId)) results.push(await (process.platform === 'win32' ? stopWindows(s, exeName) : stopPosix(s, exeName)));
  // a leftover record of an older process doesn't matter once the real one stopped
  return ['failed', 'stopped', 'mismatch'].find((r) => results.includes(r)) || 'gone';
}

module.exports = { findSessions, stopLead };
