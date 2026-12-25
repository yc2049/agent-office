'use strict';
// Finds and follows the logs of every agent, and says what each one is doing.

const fs = require('fs');
const path = require('path');
const { CodexFiles, readMeta, readNames, CodexLog } = require('./logs/codex');
const { ROOT, CODEX_HOME } = require('./config');
const { safeDir, safeStat, readJsonCached, readJson } = require('./files');
const { Tracked } = require('./logs/tracked');

const TRACK_MS = 3 * 60 * 60e3; // follow logs touched in the last 3 hours
const WORKING_MS = 90e3;
const STALE_TOOL_MS = 15 * 60e3;

const tracked = new Map(); // file -> Tracked

function track(file, st, kind, sessionId, agentId, tick, Log) {
  let t = tracked.get(file);
  if (!t) { t = new Tracked(file, kind, sessionId, agentId, Log); t.tool = Log ? 'codex' : 'claude'; tracked.set(file, t); }
  t.seen = tick;
  t.pump(st);
  return t;
}

let tickNo = 0;
function scan() {
  const now = Date.now();
  const tick = ++tickNo;
  for (const dir of safeDir(ROOT)) {
    if (!dir.isDirectory() || dir.name.includes('claude-spares')) continue;
    const projDir = path.join(ROOT, dir.name);
    for (const f of safeDir(projDir)) {
      if (!f.isFile() || !f.name.endsWith('.jsonl')) continue;
      const file = path.join(projDir, f.name);
      const st = safeStat(file);
      if (!st) continue;
      const sessionId = f.name.slice(0, -6);
      const sessDir = path.join(projDir, sessionId);
      const subDir = path.join(sessDir, 'subagents');
      // A session stays in the office while its log or any helper's log is fresh.
      let newest = st.mtimeMs;
      const subs = [];
      for (const s of safeDir(subDir)) {
        if (!s.isFile() || !s.name.endsWith('.jsonl')) continue;
        const sf = path.join(subDir, s.name);
        const sst = safeStat(sf);
        if (!sst) continue;
        if (now - sst.mtimeMs > TRACK_MS) continue;
        subs.push([sf, sst, s.name.slice(6, -6)]);
        newest = Math.max(newest, sst.mtimeMs);
      }
      if (now - newest > TRACK_MS) continue;
      const t = track(file, st, 'session', sessionId, null, tick);
      const ct = readJsonCached(path.join(sessDir, 'custom-title.json'));
      t.hostTitle = (ct && ct.customTitle) || '';
      for (const [sf, sst, agentId] of subs) {
        const sub = track(sf, sst, 'sub', sessionId, agentId, tick);
        const mp = sf.slice(0, -6) + '.meta.json';
        const mst = safeStat(mp);
        if (mst && mst.mtimeMs !== sub.metaMtime) { sub.meta = readJson(mp); sub.metaMtime = mst.mtimeMs; }
      }
    }
  }
  scanCodex(now, tick);
  for (const [file, t] of tracked) if (t.seen !== tick) tracked.delete(file);
}

// ---- Codex: one file per chat or helper; a helper's first line names who hired it -------
const codexFiles = new CodexFiles(CODEX_HOME);
const codexMeta = new Map(); // file -> { id, parent, … }
let codexNames = { m: 0, names: new Map() };

function scanCodex(now, tick) {
  const found = codexFiles.find(now, TRACK_MS);
  if (!found.length) { codexMeta.clear(); return; }
  const files = new Set(found.map((f) => f.file));
  for (const file of codexMeta.keys()) if (!files.has(file)) codexMeta.delete(file);
  const byId = new Map();
  for (const { file } of found) {
    if (!codexMeta.has(file)) { const m = readMeta(file); if (m) codexMeta.set(file, m); }
    const m = codexMeta.get(file);
    if (m) byId.set(m.id, m);
  }
  const index = path.join(CODEX_HOME, 'session_index.jsonl');
  const ist = safeStat(index);
  if (ist && ist.mtimeMs !== codexNames.m) { try { codexNames = { m: ist.mtimeMs, names: readNames(fs.readFileSync(index, 'utf8')) }; } catch {} }
  for (const { file, st } of found) {
    const m = codexMeta.get(file);
    if (!m || m.side) continue;
    // set before the first read, also when only the end of a long log is read
    const Log = class extends CodexLog { constructor() { super(); this.from = m.from; } };
    // a helper's helper sits with the chat it all started from
    let root = m.parent;
    for (let i = 0; root && i < 20 && byId.get(root) && byId.get(root).parent; i++) root = byId.get(root).parent;
    const t = root ? track(file, st, 'sub', 'codex-' + root, 'codex-' + m.id, tick, Log) : track(file, st, 'session', 'codex-' + m.id, null, tick, Log);
    t.codexId = m.id;
    t.codexPath = m.path;
    t.hiredBy = m.parent;
    if (root) t.meta = { agentType: m.role || 'helper', description: m.task ? m.task + (m.nickname ? ` (${m.nickname})` : '') : '', nickname: m.nickname };
    else t.hostTitle = codexNames.names.get(m.id) || '';
    if (!t.log.cwd) t.log.cwd = m.cwd;
  }
}

function statusOf(t, now) {
  const L = t.log;
  const last = Math.max(t.mtime, L.lastTs);
  const age = now - last;
  // meta.finished stays true if a finished helper is sent more work; trust fresh activity over it
  if (t.kind === 'sub' && t.meta && t.meta.finished && (L.turnEnded || age > WORKING_MS)) return 'done';
  if (L.pending.size) return age < STALE_TOOL_MS ? 'working' : 'idle';
  if (L.turnEnded) return t.kind === 'sub' ? 'done' : 'waiting';
  return age < WORKING_MS ? 'working' : 'idle';
}
// Finished for sure: one that was sent more work can look done while a long command runs.
const isOver = (t, now) => statusOf(t, now) === 'done' && !(t.log.pending.size && !t.log.turnEnded && now - Math.max(t.mtime, t.log.lastTs) < STALE_TOOL_MS);

const crewWorking = (sessionId) => [...tracked.values()].some((o) => o.sessionId === sessionId && statusOf(o, Date.now()) === 'working');

function findByKey(key) {
  for (const t of tracked.values()) if (t.key === key) return t;
  return null;
}

// The folders your chats work in, the latest first.
const folders = () => [...new Set([...tracked.values()].filter((t) => t.kind === 'session' && t.log.cwd).sort((a, b) => b.log.lastTs - a.log.lastTs).map((t) => t.log.cwd))].slice(0, 12);

module.exports = { folders, tracked, isOver, crewWorking, statusOf, findByKey, scan };
