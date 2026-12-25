'use strict';
// What the page gets to see of each agent.

const os = require('os');
const path = require('path');
const { prettyCodexModel } = require('./logs/codex');
const { fires, LEAVE_MS } = require('./firing');
const { tidyPaths } = require('./logs/results');
const { Rehearsal } = require('./swarm/rehearsal');
const { clip, prettyModel } = require('./logs/transcript');
const { statusOf, tracked } = require('./watch');

function screenLines(L, n, max) {
  return L.lines.slice(-n).map((l) => ({ i: l.i, k: l.k, name: l.name, act: l.act, ver: l.ver, t: clipKeepLines(l.k === 'user' ? l.t : tidyPaths(l.t, L.cwd, os.homedir()), max || 4000), ts: l.ts }));
}
function clipKeepLines(s, max) {
  s = String(s || '');
  return s.length > max ? '…' + s.slice(-max) : s;
}

function summarize(t, now) {
  const L = t.log;
  const f = fires.get(t.key);
  const status = f && f.phase === 'out' ? 'fired' : statusOf(t, now);
  const meta = t.meta || {};
  const recent = L.usage.recent(now);
  const project = L.cwd ? path.basename(L.cwd.replace(/[\\/]+$/, '')) : '';
  let title;
  if (t.kind === 'session') title = t.hostTitle || L.title || L.name || clip(L.firstPrompt || L.lastPrompt, 70) || 'New session';
  else title = meta.description || clip(L.firstPrompt, 60) || meta.agentType || 'Helper';
  return {
    key: t.key,
    kind: t.kind,
    tool: t.tool,
    parent: t.kind === 'sub' ? 's_' + t.sessionId : null,
    title,
    project,
    agentType: t.kind === 'sub' ? meta.agentType || 'general-purpose' : 'lead',
    model: t.tool === 'codex' ? prettyCodexModel(L.model) : prettyModel(L.model || meta.pickedEffortModel || meta.model || ''),
    status,
    firing: !!f && f.phase === 'pending',
    activity: status === 'working' ? L.activity : status,
    current: status === 'working' && L.current ? { ...L.current, summary: tidyPaths(L.current.summary, L.cwd, os.homedir()) } : null,
    task: clip(t.kind === 'sub' ? L.firstPrompt : L.lastPrompt || L.firstPrompt, 400),
    told: t.kind === 'session' ? L.told : null,
    firstTs: L.firstTs || t.mtime,
    lastActive: Math.max(t.mtime, L.lastTs),
    tools: L.toolCount,
    today: L.toolsOn(now),
    tests: L.tests,
    usage: { tokens: L.usage.tokens, cost: round(L.usage.cost), unpriced: L.usage.unpriced > 0, partial: t.cut, tokens5: recent.tokens, cost5: round(recent.cost) },
    rev: L.rev,
    shot: L.shot ? L.shot.ver : 0,
    shotTs: L.shot ? L.shot.ts : 0,
    lines: screenLines(L, 16, 600),
  };
}

const rehearsal = new Rehearsal();
const round = (v) => Math.round(v * 1e4) / 1e4;

function buildState() {
  const now = Date.now();
  const agents = [];
  for (const t of tracked.values()) {
    if (!t.log.seq && t.kind === 'session' && !t.hostTitle && !t.log.title) continue; // empty spare sessions
    const f = fires.get(t.key);
    if (f && f.phase === 'out' && now - f.at > LEAVE_MS) continue; // gone home
    agents.push(summarize(t, now));
  }
  const keys = new Set(agents.map((a) => a.key));
  // A helper whose lead log is gone still needs a desk; promote it to its own pod.
  for (const a of agents) if (a.parent && !keys.has(a.parent)) a.parent = null;
  const show = rehearsal.state(now, LEAVE_MS);
  agents.push(...show);
  let limits = null; // Codex writes down how much of your plan is used; the newest note counts
  for (const t of tracked.values()) if (t.log.limits && (!limits || t.log.limits.at > limits.at)) limits = t.log.limits;
  return { now, agents, limits };
}

// The same for the panel: more of its screen, and its whole task.
function details(t, now) {
  return { ...summarize(t, now), lines: screenLines(t.log, 120, 4000), task: clip(t.kind === 'sub' ? t.log.firstPrompt : t.log.lastPrompt || t.log.firstPrompt, 3000) };
}

module.exports = { buildState, details, rehearsal };
