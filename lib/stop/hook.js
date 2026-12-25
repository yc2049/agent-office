'use strict';
// Stopping one helper. Helpers run inside their lead's process, so the only outside way to stop
// just one is a Claude Code hook: before every step an agent takes, Claude Code asks our server,
// and we answer "stop" for the fired helper and nothing for everyone else
// (https://code.claude.com/docs/en/hooks.md: "continue": false in a subagent stops only it).
//
// The hook sits in the Claude Code settings only while a fired helper hasn't stopped yet.

const fs = require('fs');

const HOOK_PATH = '/hook/agent-office-v2-fire';

class TemporaryHook {
  constructor(settingsFile, port) {
    this.file = settingsFile;
    this.url = `http://127.0.0.1:${port}${HOOK_PATH}`;
    this.before = undefined; // the file's text before we touched it (null: there was no file)
    this.wrote = null;
    this.dirty = false; // our entry is, or may still be, in the file
  }

  read() {
    try { return fs.readFileSync(this.file, 'utf8'); } catch (e) { if (e.code === 'ENOENT') return null; throw e; }
  }

  // `was` is the text this change was made from: never overwrite someone else's newer version.
  write(text, was) {
    let real = this.file, mode = 0o600;
    try { real = fs.realpathSync(this.file); mode = fs.statSync(real).mode; } catch (e) { if (e.code !== 'ENOENT') throw e; }
    const tmp = `${real}.agent-office-v2-${process.pid}.tmp`;
    fs.writeFileSync(tmp, text, { mode });
    try {
      if (this.read() !== was) throw new Error('settings changed at the same moment');
      fs.renameSync(tmp, real);
    } catch (e) { try { fs.unlinkSync(tmp); } catch {} throw e; }
  }

  // Throws when the settings can't be read or written; nothing is changed then.
  install() {
    const text = this.read();
    const s = text === null || !text.trim() ? {} : JSON.parse(text.replace(/^\uFEFF/, ''));
    if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error('settings are not an object');
    const isOurs = (h) => !!h && h.url === this.url;
    if (s.hooks && Array.isArray(s.hooks.PreToolUse) && s.hooks.PreToolUse.some((m) => m && Array.isArray(m.hooks) && m.hooks.some(isOurs))) { this.dirty = true; return; }
    if (s.hooks === undefined) s.hooks = {};
    if (typeof s.hooks !== 'object' || (s.hooks.PreToolUse !== undefined && !Array.isArray(s.hooks.PreToolUse))) throw new Error('unexpected hooks in settings');
    s.hooks.PreToolUse = [...(s.hooks.PreToolUse || []), { hooks: [{ type: 'http', url: this.url, timeout: 5 }] }];
    const next = JSON.stringify(s, null, 2) + '\n';
    this.write(next, text);
    this.dirty = true;
    this.before = text;
    this.wrote = next;
  }

  // Puts the file back exactly as it was. If something else changed it meanwhile, or it is a
  // leftover from a crash, only our own entry is taken out.
  // Throws and stays `dirty` when it can't be done now: try again later.
  remove() {
    this.dirty = true;
    const text = this.read();
    if (text === null) { this.dirty = false; this.wrote = null; return; }
    if (this.wrote !== null && text === this.wrote) {
      if (this.before === null) fs.unlinkSync(this.file); else this.write(this.before, text);
    } else if (text.includes(this.url)) {
      const isOurs = (h) => !!h && h.url === this.url; // another office on another port keeps its own
      const s = JSON.parse(text.replace(/^\uFEFF/, ''));
      const pre = s.hooks.PreToolUse
        .map((m) => (m.hooks && m.hooks.some(isOurs) ? { ...m, hooks: m.hooks.filter((h) => !isOurs(h)) } : m))
        .filter((m) => !m.hooks || m.hooks.length);
      if (pre.length) s.hooks.PreToolUse = pre; else delete s.hooks.PreToolUse;
      if (!Object.keys(s.hooks).length) delete s.hooks;
      this.write(JSON.stringify(s, null, 2) + '\n', text);
    }
    this.before = undefined;
    this.wrote = null;
    this.dirty = false;
  }
}

// We told it to stop at `stoppedAt`. It has when its log says so, or has stayed quiet since.
// Until then the hook stays, so a helper that carries on anyway is refused every step.
const QUIET_MS = 20e3;
const hasStopped = ({ stoppedAt, lastActive, ended, now }) => ended || (now - stoppedAt > QUIET_MS && lastActive < stoppedAt + 3000) || (lastActive >= stoppedAt + 3000 && now - lastActive > 90e3);

const REASON = 'The user fired this helper from Agent Office v2: stop now. Lead: the user stopped it on purpose, so do not restart it or redo its work unless they ask.';
const STOP = {
  continue: false,
  stopReason: REASON,
  hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: REASON },
};

module.exports = { TemporaryHook, HOOK_PATH, STOP, hasStopped };
