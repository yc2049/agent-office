'use strict';
// Finding and stopping programs on a Mac (and Linux), with the tools every Mac has: ps and lsof.

const fs = require('fs');
const { execFile } = require('child_process');

const run = (file, args) => new Promise((resolve) => {
  // LC_ALL=C: dates in English, whatever language the Mac speaks
  execFile(file, args, { timeout: 20000, maxBuffer: 32e6, env: { ...process.env, LC_ALL: 'C' } }, (err, stdout) => resolve({ err, out: String(stdout || '') }));
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// pid -> { pid, parent, began, name } from the output of ps
function parsePs(out) {
  const all = new Map();
  for (const line of out.split('\n')) {
    const m = /^\s*(\d+)\s+(\d+)\s+(\w{3}\s+\w{3}\s+\d+\s+[\d:]{8}\s+\d{4})\s+(.+)$/.exec(line);
    if (m) all.set(Number(m[1]), { pid: Number(m[1]), parent: Number(m[2]), began: Date.parse(m[3].replace(/\s+/g, ' ')), name: m[4].trim() });
  }
  return all;
}
async function processes() {
  const all = parsePs((await run('ps', ['-axo', 'pid=,ppid=,lstart=,comm='])).out);
  // on Linux ps shows a name the program can change, so its real file is asked for
  if (process.platform === 'linux') for (const p of all.values()) try { p.name = fs.readlinkSync(`/proc/${p.pid}/exe`).replace(/ \(deleted\)$/, ''); } catch {} // someone else's
  return all;
}
// A program that runs inside another (node running claude) only says so in its full command.
const commandOf = async (pid) => (await run('ps', ['-ww', '-o', 'args=', '-p', String(pid)])).out.trim();

// Everything a process started, and everything that started, and so on.
function familyOf(pid, all) {
  const found = [pid];
  for (const id of found) for (const p of all.values()) if (p.parent === id && !found.includes(p.pid)) found.push(p.pid);
  return found.slice(1);
}
function isInside(pid, root, all) {
  for (let i = 0, up = pid; up && i < 30; i++) { if (up === root) return true; up = (all.get(up) || {}).parent; }
  return false;
}
const signal = (pid, sig) => { try { process.kill(pid, sig); } catch {} };

// Stops a process from the list above with the commands it is running, unless this office is one of
// them. The start time is checked again: ids get reused. Resolves to 'stopped', 'gone' or 'failed'.
async function stopTree({ pid, began }) {
  const all = await processes();
  if (!all.has(pid) || all.get(pid).began !== began) return 'gone';
  const targets = [pid, ...(isInside(process.pid, pid, all) ? [] : familyOf(pid, all))].map((id) => all.get(id));
  for (const t of targets) signal(t.pid, 'SIGTERM');
  const left = async () => { const now = await processes(); return targets.filter((t) => now.has(t.pid) && now.get(t.pid).began === t.began); };
  for (let i = 0; i < 15; i++) {
    await wait(300);
    if (!(await left()).length) return 'stopped';
  }
  for (const t of await left()) signal(t.pid, 'SIGKILL'); // it had almost five seconds to tidy up
  await wait(500);
  return (await left()).some((t) => t.pid === pid) ? 'failed' : 'stopped';
}

// Who has any of these files open: a Set of pids, or null when this computer can't tell.
const parseLsof = (out) => new Set([...out.matchAll(/^p(\d+)$/gm)].map((m) => Number(m[1])));
async function holdersOf(files) {
  const found = new Set();
  for (let i = 0; i < files.length; i += 100) {
    const { err, out } = await run('lsof', ['-w', '-F', 'p', '--', ...files.slice(i, i + 100)]);
    if (err && (err.killed || typeof err.code !== 'number')) return null; // no lsof, or no answer
    for (const pid of parseLsof(out)) found.add(pid); // (it also exits with 1 when nobody has them open)
  }
  return found;
}

module.exports = { parsePs, parseLsof, familyOf, isInside, processes, commandOf, stopTree, holdersOf };
