'use strict';
// Puts the office where programs live and makes something to click. Needs nothing but Node, asks for
// no administrator rights, and writes only to the folders it names.
//   node install/setup.js [--dir FOLDER] [--shortcuts FOLDER] [--no-desktop] [--own-node]
// --dir, --shortcuts: other places than the usual ones. --own-node: also copy this very Node along.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const NAME = 'Agent Office v2', MARK = '.agent-office-v2';
const PARTS = ['server.js', 'launch.js', 'package.json', 'LICENSE', 'lib', 'public', 'install'];
const SRC = path.join(__dirname, '..');
const win = process.platform === 'win32', mac = process.platform === 'darwin', home = os.homedir();
const has = (n) => process.argv.includes(n);
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? path.resolve(process.argv[i + 1]) : null; };

process.on('uncaughtException', (e) => { console.error(`\n${e.message}`); process.exit(1); }); // plain words, no stack
if (Number(process.versions.node.split('.')[0]) < 20) throw new Error(`This needs Node.js 20 or newer. This is ${process.version}.`);
const missing = PARTS.filter((p) => !fs.existsSync(path.join(SRC, p)));
if (missing.length) throw new Error(`This download is not complete: ${missing.join(', ')} is missing.`);

const usual = win ? path.join(process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local'), 'Programs', NAME)
  : mac ? path.join(home, 'Applications', `${NAME}.app`)
    : path.join(home, '.local', 'share', 'agent-office-v2', 'app');
const dir = arg('--dir') || usual;
const app = mac ? path.join(dir, 'Contents', 'Resources', 'app') : dir; // on a Mac everything sits inside the .app

// never on top of something else
if (fs.existsSync(dir) && fs.readdirSync(dir).length && !fs.existsSync(path.join(app, MARK))) throw new Error(`There is already something else in ${dir}. Nothing was changed.`);
if (path.resolve(app) === path.resolve(SRC)) throw new Error('This is the installed copy itself. Run the installer from a fresh download.');

fs.mkdirSync(app, { recursive: true });
fs.writeFileSync(path.join(app, MARK), 'The installer made this folder; an update or uninstall may replace or remove it.\n');
for (const p of PARTS) {
  fs.rmSync(path.join(app, p), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  fs.cpSync(path.join(SRC, p), path.join(app, p), { recursive: true });
}

const ownNode = path.join(app, 'node', win ? 'node.exe' : 'node');
if (has('--own-node')) {
  const same = fs.existsSync(ownNode) && String(spawnSync(ownNode, ['--version']).stdout).trim() === process.version;
  if (!same) { fs.mkdirSync(path.dirname(ownNode), { recursive: true }); copyNode(); fs.chmodSync(ownNode, 0o755); }
}
function copyNode() {
  try { fs.copyFileSync(process.execPath, ownNode); } catch (e) { throw new Error(`The office is still open. Close its window, wait half a minute and try again. (${e.code})`); }
}
const node = fs.existsSync(ownNode) ? ownNode : process.execPath;

const made = win ? forWindows() : mac ? forMac() : forLinux();
console.log(`\n${NAME} is installed in ${dir}`);
for (const m of made) console.log(`  ${m}`);

// ---- something to click

function forWindows() {
  const system = path.join(process.env.WINDIR || 'C:\\Windows', 'System32');
  const env = { ...process.env, OFFICE_NAME: NAME, OFFICE_DIR: dir, OFFICE_AT: arg('--shortcuts') || '', OFFICE_DESKTOP: has('--no-desktop') ? '' : '1',
    OFFICE_TARGET: path.join(system, 'conhost.exe'), // runs node without a black window
    OFFICE_ARGS: `--headless "${node}" "${path.join(app, 'launch.js')}" --dialog`, OFFICE_ICON: path.join(app, 'install', 'icon.ico') };
  const script = `$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$at = if ($env:OFFICE_AT) { @($env:OFFICE_AT) } else { @([Environment]::GetFolderPath('Programs')) + $(if ($env:OFFICE_DESKTOP) { [Environment]::GetFolderPath('Desktop') }) }
$shell = New-Object -ComObject WScript.Shell
foreach ($d in $at) {
  if (-not $d) { continue }
  $null = New-Item -ItemType Directory -Force -Path $d
  $file = Join-Path $d ($env:OFFICE_NAME + '.lnk')
  if ((Test-Path -LiteralPath $file) -and -not $shell.CreateShortcut($file).Arguments.Contains($env:OFFICE_DIR)) { "Left alone: $file (a shortcut to another copy)"; continue }
  $s = $shell.CreateShortcut($file)
  $s.TargetPath = $env:OFFICE_TARGET; $s.Arguments = $env:OFFICE_ARGS; $s.WorkingDirectory = $env:OFFICE_DIR
  $s.IconLocation = $env:OFFICE_ICON + ',0'; $s.WindowStyle = 7; $s.Description = 'Watch your Claude Code and Codex agents at work'
  $s.Save()
  "Shortcut: $file"
}`;
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { env, encoding: 'utf8', windowsHide: true });
  if (r.status !== 0) throw new Error("It is installed, but the shortcut couldn't be made. " + String(r.stderr).slice(0, 300));
  return r.stdout.trim().split(/\r?\n/);
}

function forMac() {
  const sh = (v) => `'${v.replace(/'/g, "'\\''")}'`;
  const contents = path.join(dir, 'Contents');
  fs.mkdirSync(path.join(contents, 'MacOS'), { recursive: true });
  fs.copyFileSync(path.join(app, 'install', 'icon.icns'), path.join(contents, 'Resources', 'icon.icns'));
  const { version } = JSON.parse(fs.readFileSync(path.join(app, 'package.json'), 'utf8'));
  const plist = { CFBundleName: NAME, CFBundleDisplayName: NAME, CFBundleIdentifier: 'local.agent-office-v2', CFBundleExecutable: 'agent-office', CFBundleIconFile: 'icon', CFBundlePackageType: 'APPL', CFBundleShortVersionString: version, CFBundleVersion: version };
  fs.writeFileSync(path.join(contents, 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
${Object.entries(plist).map(([k, v]) => `  <key>${k}</key><string>${v}</string>`).join('\n')}
  <key>LSUIElement</key><true/>
  <key>LSArchitecturePriority</key><array><string>arm64</string><string>x86_64</string></array>
</dict></plist>
`); // LSUIElement: the office window belongs to the browser, so the starter itself needs no Dock icon.
  // LSArchitecturePriority: it is a script, and without this a Mac may ask for Rosetta to run it.
  // Node may move when it is updated: then the usual places are tried
  fs.writeFileSync(path.join(contents, 'MacOS', 'agent-office'), `#!/bin/bash
app="$(cd "$(dirname "$0")/../Resources/app" && pwd)"
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:$HOME/.volta/bin"
for node in "$app/node/node" ${sh(node)} "$(command -v node)" "$HOME"/.nvm/versions/node/*/bin/node; do
  [ -x "$node" ] && "$node" -e 'process.exit(parseInt(process.versions.node) < 20 ? 1 : 0)' && exec "$node" "$app/launch.js" --dialog "$@"
done
osascript -e 'display dialog "Agent Office v2 can’t find Node.js. Install it from nodejs.org, or run the installer again." with title "Agent Office v2" buttons {"OK"} default button 1'
exit 1
`, { mode: 0o755 });
  return ['Open it from Applications in your home folder, or with Spotlight: Agent Office v2'];
}

function forLinux() {
  const at = arg('--shortcuts') || path.join(home, '.local', 'share', 'applications'), file = path.join(at, 'agent-office-v2.desktop');
  fs.mkdirSync(at, { recursive: true });
  const q = (v) => `"${v.replace(/(["`$\\])/g, '\\$1')}"`;
  fs.writeFileSync(file, `[Desktop Entry]\nType=Application\nName=${NAME}\nExec=${q(node)} ${q(path.join(app, 'launch.js'))}\nIcon=${path.join(app, 'install', 'icon.png')}\nCategories=Development;\n`);
  return [`Menu entry: ${file}`];
}
