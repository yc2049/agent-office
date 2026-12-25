'use strict';
// Opens the office in a window of its own, on Windows, Mac and Linux. Starts the server out of sight
// if it isn't running yet; the server stops by itself once no office window is open.
//   node launch.js [--dialog] [--no-window] [--window-position=X,Y]
// --dialog: say what went wrong in a window, not only in the terminal. --no-window: only the server.

const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { PORT } = require('./lib/config');

const NAME = 'Agent Office v2', URL = `http://localhost:${PORT}`;
const win = process.platform === 'win32', mac = process.platform === 'darwin';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Is it our server that answers there? 'yes', 'no' (nobody does) or 'other'
const running = () => new Promise((resolve) => {
  const req = http.get({ host: '127.0.0.1', port: PORT, path: '/api/state', headers: { Host: `localhost:${PORT}` }, timeout: 1500 }, (res) => {
    let s = '';
    res.on('data', (c) => { s += c; });
    res.on('end', () => { let ours = false; try { ours = Array.isArray(JSON.parse(s).agents); } catch {} resolve(ours ? 'yes' : 'other'); });
  });
  req.on('timeout', () => { req.destroy(); resolve('other'); });
  req.on('error', () => resolve('no'));
});

async function startServer() {
  const log = path.join(os.tmpdir(), 'agent-office-v2.log'), out = fs.openSync(log, 'w');
  const child = spawn(process.execPath, [path.join(__dirname, 'server.js'), '--exit-when-closed'], { cwd: os.homedir(), detached: true, windowsHide: true, stdio: ['ignore', out, out] });
  let ended = false;
  child.once('exit', () => { ended = true; });
  child.once('error', () => { ended = true; });
  child.unref();
  for (let i = 0; i < 100; i++) {
    if (await running() === 'yes') return;
    if (ended) throw new Error(`The server stopped while starting. It wrote down why in ${log}`);
    await wait(150);
  }
  throw new Error(`The server didn't start within 15 seconds. It writes down what it does in ${log}`);
}

// A browser that can open a page as an app: a window without tabs or an address bar.
function findBrowser(env = process.env) {
  const is = (f) => { try { return fs.statSync(f).isFile(); } catch { return false; } };
  if (win) {
    const roots = [env['ProgramFiles(x86)'], env.ProgramFiles, env.LOCALAPPDATA].filter(Boolean);
    for (const exe of [['Microsoft', 'Edge', 'Application', 'msedge.exe'], ['Google', 'Chrome', 'Application', 'chrome.exe'], ['BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe']]) {
      for (const r of roots) if (is(path.join(r, ...exe))) return path.join(r, ...exe);
    }
  } else if (mac) {
    for (const app of ['Google Chrome', 'Microsoft Edge', 'Brave Browser', 'Chromium']) {
      for (const r of ['/Applications', path.join(os.homedir(), 'Applications')]) { const f = path.join(r, `${app}.app`, 'Contents', 'MacOS', app); if (is(f)) return f; }
    }
  } else {
    for (const n of ['google-chrome', 'chromium', 'chromium-browser', 'microsoft-edge', 'brave-browser']) for (const d of (env.PATH || '').split(':')) if (d && is(path.join(d, n))) return path.join(d, n);
  }
  return null;
}
// Its own profile, so it remembers its own window size and has none of your tabs.
const profile = () => (win ? path.join(process.env.LOCALAPPDATA || os.homedir(), 'AgentOffice2', 'window')
  : mac ? path.join(os.homedir(), 'Library', 'Application Support', 'AgentOffice2', 'window')
    : path.join(os.homedir(), '.local', 'share', 'agent-office-v2', 'window'));

// The office needs no account, but Edge signs a new profile in to your Windows account by itself and
// starts copying your bookmarks and passwords into it. So a new profile starts with signing in turned off.
function newProfile(dir) {
  const prefs = path.join(dir, 'Default', 'Preferences');
  if (fs.existsSync(prefs)) return;
  try {
    fs.mkdirSync(path.dirname(prefs), { recursive: true });
    fs.writeFileSync(prefs, JSON.stringify({ signin: { allowed: false, allowed_on_next_startup: false } }));
  } catch {} // the browser makes its own
}
const NO_ACCOUNT = ['--disable-sync', '--disable-features=msImplicitSignin'];

function openWindow() {
  const browser = findBrowser();
  if (browser) newProfile(profile());
  const [file, args] = browser ? [browser, [`--app=${URL}`, `--user-data-dir=${profile()}`, '--no-first-run', '--no-default-browser-check', ...NO_ACCOUNT, '--window-size=1400,900', ...process.argv.filter((a) => a.startsWith('--window-'))]]
    : win ? ['explorer.exe', [URL]] : [mac ? '/usr/bin/open' : 'xdg-open', [URL]];
  return new Promise((resolve, reject) => {
    const p = spawn(file, args, { cwd: os.homedir(), detached: true, stdio: 'ignore' });
    p.once('error', () => reject(new Error(`Couldn't open a browser. Open this address yourself: ${URL}`)));
    p.once('spawn', () => { p.unref(); resolve(); });
  });
}

function complain(text) {
  console.error(text);
  if (!process.argv.includes('--dialog')) return;
  const env = { ...process.env, OFFICE_TEXT: text, OFFICE_NAME: NAME };
  if (win) spawnSync('powershell.exe', ['-NoProfile', '-Command', 'Add-Type -AssemblyName System.Windows.Forms; [void][Windows.Forms.MessageBox]::Show($env:OFFICE_TEXT, $env:OFFICE_NAME)'], { env, windowsHide: true });
  else if (mac) spawnSync('/usr/bin/osascript', ['-e', 'display dialog (system attribute "OFFICE_TEXT") with title (system attribute "OFFICE_NAME") buttons {"OK"} default button 1'], { env });
}

async function main() {
  const now = await running();
  if (now === 'other') throw new Error(`Another program is using port ${PORT}. Set AGENT_OFFICE2_PORT to a free port, for example 4600.`);
  if (now === 'no') await startServer();
  if (!process.argv.includes('--no-window')) await openWindow();
}
if (require.main === module) main().catch((e) => { complain(e.message); process.exitCode = 1; });

module.exports = { findBrowser };
