'use strict';
// Agent Office v2: a tiny local server. It watches the logs Claude Code (~/.claude/projects) and
// Codex (~/.codex/sessions) already write and pushes a small summary to the page.
// Listens on 127.0.0.1 only.

const { TICK_MS, PORT, DEMO, ROOT } = require('./lib/config');
const { pendingFires, removeHook } = require('./lib/firing');
const { tick, clients, server } = require('./lib/http');

process.on('uncaughtException', (e) => console.error('[agent-office-v2]', e && e.stack || e));
for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => process.exit(0));
setInterval(tick, TICK_MS);
setInterval(() => { for (const c of clients) c.write(': ping\n\n'); }, 15000);

// --exit-when-closed (used by launch.js): stop once no office page has been open for a
// while. Generous enough for a page reload, a slow first window, or waking from sleep.
if (process.argv.includes('--exit-when-closed')) {
  const FIRST_WAIT_MS = 90000, GONE_MS = 20000;
  let lastSeen = Date.now(), seenAny = false;
  setInterval(() => {
    if (clients.size || pendingFires()) { lastSeen = Date.now(); seenAny = true; return; }
    if (Date.now() - lastSeen > (seenAny ? GONE_MS : FIRST_WAIT_MS)) {
      console.log('[agent-office-v2] no window open, stopping');
      process.exit(0);
    }
  }, 2000).unref();
}
tick();

server.listen(PORT, '127.0.0.1', () => {
  const url = `http://localhost:${PORT}`;
  if (!DEMO) {
    removeHook(); // a leftover, if the office was killed while a helper was being fired
    process.on('exit', removeHook);
  }
  console.log(`Agent Office v2 is open at ${url}  (reading ${ROOT})`);
  if (process.argv.includes('--open')) {
    const { exec } = require('child_process');
    const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
    exec(cmd);
  }
});
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') console.error(`Port ${PORT} is busy. Is Agent Office v2 already running? Set AGENT_OFFICE2_PORT to use another port.`);
  else console.error(e);
  process.exit(1);
});
