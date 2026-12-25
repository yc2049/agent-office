'use strict';
// Fire: stops an agent for real, and notices when a chat stopped one itself.

const fs = require('fs');
const path = require('path');
const { CODEX_HOME, DEMO, SETTINGS, PORT, SESSIONS } = require('./config');
const { stopLead } = require('./stop/claude');
const { stopCodex } = require('./stop/codex');
const { TemporaryHook, hasStopped, STOP } = require('./stop/hook');
const { tracked, isOver, crewWorking, statusOf, findByKey } = require('./watch');

// Everything any other chat keeps open, also quiet ones: the same program may be running several.
function otherCodexFiles(crew) {
  const mine = new Set(crew.map((o) => o.codexId));
  let locks = [];
  const dir = path.join(CODEX_HOME, 'thread-writer-locks');
  try { locks = fs.readdirSync(dir).filter((n) => n.endsWith('.lock') && !mine.has(n.slice(0, -5))).map((n) => path.join(dir, n)); } catch {}
  return [...new Set([...locks, ...[...tracked.values()].filter((o) => o.tool === 'codex' && !mine.has(o.codexId)).map((o) => o.file)])];
}
const codexOpenFiles = (t) => [t.file, path.join(CODEX_HOME, 'thread-writer-locks', t.codexId + '.lock')];

async function fireCodex(t) {
  if (t.kind === 'sub') {
    if (isOver(t, Date.now()) || DEMO) { firedOut(t.key); return { ok: true, phase: 'out' }; }
    return { ok: false, error: "Codex has no way to stop one helper from outside. Copy the order below into its lead's chat, or fire the lead." };
  }
  const crew = [...tracked.values()].filter((o) => o.sessionId === t.sessionId);
  const result = DEMO ? 'stopped' : await stopCodex(codexOpenFiles(t), otherCodexFiles(crew));
  if (result === 'gone' && crewWorking(t.sessionId)) return { ok: false, error: "Couldn't find its process, though it was active a moment ago. If it just ended, it goes quiet here within two minutes. Otherwise stop it in Codex." };
  if (result === 'gone') return { ok: false, error: 'No Codex program has this chat open right now, so there is nothing to stop.' };
  if (result === 'shared') return { ok: false, error: 'The same Codex program also has another of your chats open, so stopping it would stop both. Stop this one in Codex instead (Esc).' };
  if (result === 'unsupported') return { ok: false, error: "This computer has no lsof, the tool that says which program runs this chat. Stop it in Codex instead (Esc)." };
  if (result !== 'stopped') return { ok: false, error: "Couldn't stop it: its process couldn't be identified for sure or wouldn't close. Stop it in Codex instead (Esc)." };
  for (const o of crew) firedOut(o.key);
  return { ok: true, phase: 'out', was: result };
}

// ---- firing ------------------------------------------------------------------
// key -> { phase: 'pending' (a helper that hasn't stopped yet) | 'out', at, stoppedAt (told to stop) }
const fires = new Map();
const hook = new TemporaryHook(SETTINGS, PORT);
const LEAVE_MS = 14e3; // how long a fired desk stays, so its worker can walk out
const GIVE_UP_MS = 15 * 60e3;

const pendingFires = () => [...fires.values()].some((f) => f.phase === 'pending');
let complained = false;
function removeHook() {
  try { hook.remove(); complained = false; } catch (e) {
    if (!complained) console.error('[agent-office-v2] could not clean the hook out of', SETTINGS, '(trying again)', e.message);
    complained = true;
  }
}
function firedOut(key, at = Date.now()) {
  fires.set(key, { phase: 'out', at });
  if (DEMO && findByKey(key)) process.emit('demo-fired', findByKey(key).file);
  if (!pendingFires()) removeHook();
}

async function fire(t) {
  const f = fires.get(t.key);
  if (f) return { ok: true, phase: f.phase };
  if (t.tool === 'codex') return fireCodex(t);
  if (t.kind === 'session') {
    let result = DEMO ? 'stopped' : await stopLead(SESSIONS, t.sessionId);
    if (result === 'gone' && crewWorking(t.sessionId)) {
      await new Promise((r) => setTimeout(r, 1000)); // its record may have been mid-write
      result = await stopLead(SESSIONS, t.sessionId);
      if (result === 'gone') return { ok: false, error: "Couldn't find its process, though it was active a moment ago. If it just ended, it goes quiet here within two minutes. Otherwise stop it in the Claude app." };
    }
    if (result !== 'stopped' && result !== 'gone') return { ok: false, error: "Couldn't stop it: its process didn't match Claude Code's records or wouldn't close. Stop it in the Claude app instead." };
    // its helpers ran inside the same process
    for (const o of tracked.values()) if (o.sessionId === t.sessionId) firedOut(o.key);
    return { ok: true, phase: 'out', was: result };
  }
  if (isOver(t, Date.now()) || DEMO) { firedOut(t.key); return { ok: true, phase: 'out' }; }
  try { hook.install(); } catch (e) {
    console.error('[agent-office-v2] hook:', e.message);
    return { ok: false, error: "Couldn't reach it: the Claude Code settings file can't be changed right now. Stop it in the Claude app instead." };
  }
  fires.set(t.key, { phase: 'pending', at: Date.now() });
  return { ok: true, phase: 'pending' };
}

// Everyone a lead hired, but not the lead itself. Claude helpers only: see fireCodex.
async function fireCrew(t) {
  if (t.tool === 'codex') return { ok: false, error: "Codex has no way to stop only the helpers from outside. Copy the order below into the lead's chat, or fire the lead with them." };
  const crew = [...tracked.values()].filter((o) => o.kind === 'sub' && o.sessionId === t.sessionId && statusOf(o, Date.now()) === 'working');
  if (!crew.length) return { ok: false, error: 'None of its helpers is working right now.' };
  for (const o of crew) { const r = await fire(o); if (!r.ok) return r; }
  return { ok: true, phase: 'pending', count: crew.length };
}

// You told a lead in its chat to fire a helper, and it did: same box, same walk to the door.
const seenStops = new Set();
function helpersIn(t, s) {
  const crew = [...tracked.values()].filter((o) => o.kind === 'sub' && o.sessionId === t.sessionId && o !== t);
  if (t.tool !== 'codex') {
    const by = (f) => crew.filter(f).sort((a, b) => b.log.firstTs - a.log.firstTs).slice(0, 1); // a name can be used again: the newest
    const hit = by((o) => o.agentId === s.target);
    return hit.length || !s.name ? hit : by((o) => o.meta && (o.meta.name === s.name || o.meta.agentName === s.name));
  }
  const one = crew.find((o) => o.codexId === s.target) || crew.find((o) => o.codexPath && (o.codexPath === s.target || o.codexPath.endsWith('/' + s.target.replace(/^\.?\//, ''))));
  if (!one) return [];
  const out = [one];
  if (s.all) for (const o of out) out.push(...crew.filter((c) => c.hiredBy === o.codexId && !out.includes(c))); // closing one closes everyone it hired
  return out;
}
function noticeStops(now) {
  for (const t of tracked.values()) for (const s of t.log.stops) {
    const id = t.key + s.id;
    if (seenStops.has(id)) continue;
    const who = helpersIn(t, s);
    if (!who.length && now - s.ts < 60e3) continue; // its log may turn up a moment later
    seenStops.add(id);
    for (const o of who) {
      const f = fires.get(o.key);
      if ((f && f.phase === 'out') || o.log.lastTs > s.ts + 5000) continue; // gone already, or hired back since
      firedOut(o.key, now - s.ts < LEAVE_MS ? now : s.ts); // long ago: no farewell, just gone
    }
  }
}

function checkFires(now) {
  for (const [key, f] of fires) {
    const t = findByKey(key);
    if (!t) fires.delete(key);
    else if (f.phase === 'pending') {
      const ended = isOver(t, now); // by itself, or because we said so
      if (f.stoppedAt ? hasStopped({ stoppedAt: f.stoppedAt, lastActive: Math.max(t.mtime, t.log.lastTs), ended, now }) : ended) firedOut(key);
      else if (now - f.at > GIVE_UP_MS) fires.delete(key);
    } else if (t.log.lastTs > f.at + 5000) fires.delete(key); // hired back: it was given more work
  }
  if (hook.dirty && !pendingFires()) removeHook();
}

// Claude Code asks before each step of any agent, while a fired helper is still at work.
function answerHook(body) {
  const f = body && body.agent_id && fires.get('a_' + body.agent_id);
  if (!f || f.phase !== 'pending') return {};
  f.stoppedAt = Date.now();
  return STOP;
}

module.exports = { LEAVE_MS, fireCrew, fire, answerHook, noticeStops, checkFires, fires, pendingFires, removeHook };
