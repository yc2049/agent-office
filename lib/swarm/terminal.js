'use strict';
// Opens a real lead (Claude Code or Codex) in a terminal window of its own, with its brief. It asks
// for permission as always; the office changes no settings for it.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, execFile } = require('child_process');
const { TOOLS, briefsFor } = require('./briefs');

// An office started from the Finder or the Start menu knows fewer folders than your terminal does.
function toolDirs(env, home = os.homedir()) {
  if (process.platform === 'win32') return [path.join(home, '.local', 'bin'), ...(env.APPDATA ? [path.join(env.APPDATA, 'npm')] : [])];
  let nvm = [];
  try { const d = path.join(home, '.nvm', 'versions', 'node'); nvm = fs.readdirSync(d).sort((a, b) => b.localeCompare(a, 'en', { numeric: true })).map((v) => path.join(d, v, 'bin')); } catch {}
  return [...['.local/bin', '.claude/local', '.npm-global/bin', '.bun/bin', '.volta/bin'].map((d) => path.join(home, d)), '/opt/homebrew/bin', '/usr/local/bin', ...nvm];
}

// Where a command lives, or null.
function findTool(tool, env = process.env) {
  const forced = env['AGENT_OFFICE2_' + tool.toUpperCase()];
  if (forced) return fs.existsSync(forced) ? forced : null;
  const names = process.platform === 'win32' ? [tool + '.exe', tool + '.cmd'] : [tool];
  const dirs = (env.PATH || env.Path || '').split(path.delimiter).map((d) => d.trim().replace(/^"|"$/g, '')).filter(Boolean);
  dirs.push(...toolDirs(env));
  for (const n of names) for (const d of dirs) { const f = path.join(d, n); try { if (fs.statSync(f).isFile()) return f; } catch {} }
  return null;
}

const q = (s) => `'${String(s).replace(/['\u2018-\u201b]/g, '$&$&')}'`; // a PowerShell string that means exactly this

// An npm install starts through a .cmd, which can't take new lines or signs like < and ". Behind it
// is a script or program that can: [program, script] or null.
function behindCmd(cmd) {
  try {
    const m = /"%(?:~dp0|dp0%)\\?([^"%]+\.(?:[cm]?js|exe))"\s+%\*/i.exec(fs.readFileSync(cmd, 'utf8'));
    const target = m && path.join(path.dirname(cmd), m[1]);
    if (!target || !fs.statSync(target).isFile()) return null;
    return /\.exe$/i.test(target) ? [target] : [process.execPath, target];
  } catch { return null; }
}

// Opens a terminal window in `folder` with the tool at work on the brief.
function openLead(job, folder, exe) {
  if (process.platform === 'win32') return openWindows(job, folder, exe);
  if (process.platform === 'darwin') return openMac(job, folder, exe);
  return Promise.resolve({ ok: false, error: 'Starting a swarm from here works on Windows and Mac. Copy the prompt instead.' });
}

// What Terminal runs on a Mac. Inside single quotes a shell takes everything as it is.
function macScript({ tool, text }, folder, exe) {
  const sh = (v) => `'${String(v).replace(/'/g, "'\\''")}'`;
  return [
    '#!/bin/bash',
    'rm -f "$0"',
    `printf '\\033]0;%s\\007' ${sh(`Swarm lead: ${TOOLS[tool]}`)}`,
    `cd ${sh(folder)} || exit 1`,
    `export PATH="$PATH":${sh(path.dirname(exe))}`, // an npm install needs the node next to it
    `${sh(exe)} ${sh(text)}`,
    'exec "${SHELL:-/bin/bash}" -l', // the window stays open, like any terminal
    '',
  ].join('\n');
}
function openMac(job, folder, exe) {
  const file = path.join(os.tmpdir(), `agent-office2-swarm-${process.pid}-${Date.now()}-${job.tool}.command`);
  fs.writeFileSync(file, macScript(job, folder, exe), { mode: 0o700 });
  return new Promise((resolve) => {
    execFile('/usr/bin/open', [file], { timeout: 15000 }, (e) => {
      if (!e) { resolve({ ok: true }); return; }
      fs.rmSync(file, { force: true });
      resolve({ ok: false, error: "Couldn't open a terminal window." });
    });
  });
}

function openWindows({ tool, text }, folder, exe) {
  // the brief travels in a file: nothing you typed ever becomes part of a command
  const file = path.join(os.tmpdir(), `agent-office2-swarm-${process.pid}-${Date.now()}-${tool}.txt`);
  const isCmd = /\.(cmd|bat)$/i.test(exe), behind = isCmd && behindCmd(exe);
  const viaCmd = isCmd && !behind;
  fs.writeFileSync(file, viaCmd ? text.replace(/\n+/g, ' ').replace(/["%^&|<>!]/g, ' ') : text, 'utf8');
  const script = [
    `$host.UI.RawUI.WindowTitle = ${q(`Swarm lead: ${TOOLS[tool]}`)}`,
    `Set-Location -LiteralPath ${q(folder)}`,
    `$brief = [IO.File]::ReadAllText(${q(file)})`,
    `Remove-Item -LiteralPath ${q(file)}`,
    `$brief = $brief -replace '(\\\\*)"', '$1$1\\"' -replace '(\\\\+)$', '$1$1'`, // Windows PowerShell passes quotes on badly
    `& ${(behind || [exe]).map(q).join(' ')} $brief`,
  ].join('\n');
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  return new Promise((resolve) => {
    const p = spawn('cmd.exe', ['/d', '/c', 'start', '"Swarm lead"', 'powershell.exe', '-NoLogo', '-NoExit', '-EncodedCommand', encoded], { windowsHide: true, stdio: 'ignore', windowsVerbatimArguments: true, cwd: folder });
    p.once('error', (e) => resolve({ ok: false, error: `Couldn't open a terminal: ${e.message}` }));
    p.once('exit', (code) => resolve(code === 0 ? { ok: true } : { ok: false, error: "Couldn't open a terminal window." }));
  });
}

async function launch(s, folder, open = openLead) {
  let isDir = false;
  try { isDir = path.isAbsolute(folder) && fs.statSync(folder).isDirectory(); } catch {}
  if (!isDir) return { ok: false, error: "That folder doesn't exist. Give its full path." };
  const jobs = briefsFor(s).map((b) => ({ ...b, exe: findTool(b.tool) }));
  const missing = jobs.find((j) => !j.exe);
  if (missing) return { ok: false, error: `${TOOLS[missing.tool]} isn't installed on this computer, or not where this office can find it.` };
  let opened = 0;
  for (const j of jobs) {
    const r = await open(j, folder, j.exe);
    if (!r.ok) return { ...r, error: opened ? `${r.error} The first lead did start.` : r.error };
    opened++;
  }
  return { ok: true, opened };
}

module.exports = { findTool, behindCmd, launch, openLead, macScript };
