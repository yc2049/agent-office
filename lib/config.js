'use strict';
// Where to look and which port, from the command line or the environment.

const os = require('os');
const path = require('path');

const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const PORT = Number(arg('--port') || process.env.AGENT_OFFICE2_PORT || 4527);
const ROOT = arg('--root') || process.env.AGENT_OFFICE2_ROOT || path.join(os.homedir(), '.claude', 'projects');
const CODEX_HOME = process.env.AGENT_OFFICE2_CODEX_HOME || process.env.CODEX_HOME || path.join(os.homedir(), '.codex');
const TICK_MS = 1000;
const CLAUDE_DIR = path.join(os.homedir(), '.claude');
const SESSIONS = process.env.AGENT_OFFICE2_SESSIONS || path.join(CLAUDE_DIR, 'sessions');
const SETTINGS = process.env.AGENT_OFFICE2_SETTINGS || path.join(CLAUDE_DIR, 'settings.json');
const DEMO = !!process.env.AGENT_OFFICE2_DEMO; // the fake office: firing only pretends

module.exports = { ROOT, CODEX_HOME, DEMO, SETTINGS, PORT, SESSIONS, TICK_MS };
