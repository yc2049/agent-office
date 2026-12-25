'use strict';
// Reads the logs of Codex (OpenAI's coding agent), so its agents get desks next to Claude's.
// Codex writes one file per chat or helper: ~/.codex/sessions/2026/12/23/rollout-<time>-<id>.jsonl,
// one record a line: { timestamp, ordinal?, type, payload }. Checked against the openai/codex source
// (0.180.0, 2026-12-23), not against a live Codex. Its reasoning and instructions are never shown.

const fs = require('fs');
const path = require('path');
const { AgentLog, isTestRun, clip, tailText, dayOf, nextShot, nextTest } = require('./transcript');
const { testResult } = require('./results');
const { saysFire } = require('./words');

// The ways a Codex lead stops a helper. 'interrupt' only breaks off what it is doing: it stays available.
const STOPPER = /(?:^|[._])(close|stop|interrupt)_agent$/;
const IN_SCRIPT = /\b(?:\w+__)?(close|stop|interrupt)_agent\s*\(\s*\{[^}]*?["']?target["']?\s*:\s*["'`]([^"'`]+)["'`]/g;

const WANTED = /"type":"(session_meta|turn_context|response_item|event_msg)"/;
// what Codex adds to a chat by itself, written as if the user had said it
const NOT_THE_USER = /^\s*(<[a-z][\w-]*[\s>]|# AGENTS\.md instructions)/i;

const FILE_RE = /^rollout-.*-([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:_[0-9a-f-]+)?\.jsonl$/i;

function parseArgs(s) {
  if (s && typeof s === 'object') return s;
  try { const v = JSON.parse(s); return v && typeof v === 'object' ? v : { text: String(s) }; } catch { return { text: String(s || '') }; }
}

const commandText = (c) => {
  if (Array.isArray(c)) return c.length > 2 && /^-l?c$|^\/c$|^-command$/i.test(c[c.length - 2]) ? String(c[c.length - 1]) : c.join(' '); // ["bash", "-lc", "npm test"]
  return typeof c === 'string' ? c : '';
};

const editedFiles = (patch) => [...String(patch).matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$/gm)].map((m) => m[1].trim());

// A tool call as the office shows it: { name, summary, activity }.
function readCall(name, rawArgs) {
  const n = String(name || 'tool').toLowerCase();
  const args = parseArgs(rawArgs);
  const cmd = commandText(args.cmd ?? args.command);
  if (n === 'apply_patch' || editedFiles(args.input || args.text || cmd).length) {
    const files = editedFiles(args.input || args.text || cmd);
    return { name: 'Edit', summary: files.join(', ') || 'files', activity: 'editing' };
  }
  if (n === 'exec' && args.text) { // a small script that calls the other tools (how newer models work)
    const plan = args.text.match(/update_plan[\s\S]*?step\s*:\s*(["'`])([^"'`]+)\1[^}]*in_progress/);
    if (plan) return { name: 'Plan', summary: plan[2], activity: 'planning' };
    if (/tools\.view_image/.test(args.text)) return { name: 'Look', summary: 'a picture', activity: 'screenshot' };
    const inner = args.text.match(/\bcmd\s*:\s*(["'`])((?:\\.|(?!\1)[\s\S])*)\1/);
    const s = inner ? inner[2].replace(/\\(["'`\\])/g, '$1') : args.text;
    return { name: 'Shell', summary: s, activity: isTestRun(s) ? 'testing' : 'terminal' };
  }
  if (cmd) return { name: 'Shell', summary: cmd, activity: isTestRun(cmd) ? 'testing' : /^\s*(cat|head|tail|sed -n|rg|grep|ls|type|get-content|select-string)\b/i.test(cmd) ? 'reading' : 'terminal' };
  if (n === 'write_stdin') return { name: 'Shell', summary: args.chars ? 'typing: ' + args.chars : 'waiting for the command', activity: 'terminal' };
  if (n === 'update_plan') {
    const now = Array.isArray(args.plan) ? args.plan.find((p) => p && p.status === 'in_progress') || args.plan[0] : null;
    return { name: 'Plan', summary: (now && now.step) || args.explanation || '', activity: 'planning' };
  }
  if (n === 'view_image') return { name: 'Look', summary: args.path || 'a picture', activity: 'screenshot' };
  if (/agent|followup_task|^send_(message|input)$/.test(n)) {
    return { name: n === 'spawn_agent' ? 'Hire' : n.startsWith('wait') ? 'Wait' : 'Agents', summary: args.task_name || args.message || args.prompt || args.target || args.id || (n.startsWith('wait') ? 'for its helpers' : n.replace(/_/g, ' ')), activity: 'delegating' };
  }
  if (/screenshot/.test(n)) return { name, summary: '', activity: 'screenshot' };
  if (/browser|navigate|web|search/.test(n)) return { name, summary: args.query || args.url || '', activity: 'browsing' };
  const first = Object.values(args).find((v) => typeof v === 'string' && v.trim());
  return { name: String(name || 'tool').split('__').pop(), summary: first || '', activity: 'tools' };
}

// The text, pictures and exit code of a tool's output, without the header Codex puts on top.
function readOutput(output) {
  const texts = [], images = [];
  let v = output;
  if (v && typeof v === 'object' && !Array.isArray(v)) v = v.content ?? v.body ?? v.output ?? '';
  if (Array.isArray(v)) {
    for (const c of v) {
      if (!c) continue;
      if (typeof c.text === 'string') texts.push(c.text);
      const url = typeof c.image_url === 'string' ? c.image_url : c.image_url && c.image_url.url;
      const m = typeof url === 'string' && url.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/s);
      if (m) images.push({ mime: m[1], data: m[2] });
    }
  } else texts.push(String(v ?? ''));
  let text = texts.join('\n'), code = null;
  if (/^\s*\{"output"/.test(text)) {
    try { const j = JSON.parse(text); text = String(j.output ?? ''); if (j.metadata && Number.isInteger(j.metadata.exit_code)) code = j.metadata.exit_code; } catch {}
  }
  const top = text.slice(0, 600);
  const hit = top.match(/^(?:Process exited with code|Exit code:?)\s+(-?\d+)/mi);
  if (hit && code === null) code = Number(hit[1]);
  const running = /^Process running with session ID/m.test(top);
  if (/^Script failed\b/.test(top) && code === null) code = 1;
  if (hit || running || /^(Chunk ID|Wall time):|^Script (completed|failed|running|terminated)\b/m.test(top)) {
    const at = text.search(/^Output:\r?\n?/m);
    if (at >= 0 && at < 600) text = text.slice(at).replace(/^Output:\r?\n?/, '');
  }
  return { text: text.trim(), images, code, running };
}

function prettyCodexModel(m) {
  const s = String(m || '');
  if (!/^gpt-/i.test(s)) return s;
  const [ver, ...rest] = s.slice(4).split('-');
  return ['GPT-' + ver, ...rest.filter((p) => !/^\d{4,}$/.test(p)).map((p) => p[0].toUpperCase() + p.slice(1))].join(' ');
}

const parentOf = (meta) => {
  const spawn = meta.source && meta.source.subagent && meta.source.subagent.thread_spawn;
  return meta.parent_thread_id || (spawn && spawn.parent_thread_id) || null;
};

class CodexLog extends AgentLog {
  constructor() {
    super();
    this.limits = null; // how much of the plan's usage is gone: [{ used, minutes, resetsAt }]
    this.total = null;
    this.stopping = new Map(); // call id -> [{ kind, target }], until Codex answers
    this.from = 0; // a helper's file begins with a copy of its lead's history, up to this record
  }

  feedLine(line) {
    if (!line || !WANTED.test(line)) return false;
    let rec;
    try { rec = JSON.parse(line); } catch { return false; }
    return this.feed(rec);
  }

  feed(rec) {
    const p = rec && rec.payload;
    if (!p || typeof p !== 'object') return false;
    if (rec.type === 'session_meta' && Number.isInteger(p.subagent_history_start_ordinal) && !this.from) this.from = p.subagent_history_start_ordinal;
    if (Number.isInteger(rec.ordinal) && rec.ordinal < this.from) return false;
    const ts = Date.parse(rec.timestamp) || 0;
    if (ts) {
      if (!this.firstTs || ts < this.firstTs) this.firstTs = ts;
      if (ts > this.lastTs) this.lastTs = ts;
    }
    let changed = false;
    if (rec.type === 'session_meta') { if (p.cwd && !this.cwd) this.cwd = String(p.cwd); }
    else if (rec.type === 'turn_context') {
      if (p.cwd) this.cwd = String(p.cwd);
      if (p.model && p.model !== this.model) { this.model = String(p.model); changed = true; }
    } else if (rec.type === 'event_msg') changed = this.feedEvent(p, ts);
    else if (rec.type === 'response_item') changed = this.feedItem(p, ts);
    if (changed) this.rev++;
    return changed;
  }

  feedEvent(p, ts) {
    switch (p.type) {
      case 'task_started':
      case 'turn_started':
        this.begin();
        return true;
      case 'task_complete':
      case 'turn_complete':
        this.end();
        if (p.error) this.push({ k: 'err', t: tailText(p.error.message || 'It stopped with an error', 2000), ts });
        return true;
      case 'turn_aborted':
        this.push({ k: 'note', t: { interrupted: 'Stopped by you', budget_limited: 'Stopped: out of budget' }[p.reason] || 'Stopped', ts });
        this.end();
        return true;
      case 'token_count':
        this.countTokens(p, ts);
        return false;
      case 'item_completed':
        return this.feedDone(p.item, ts);
      default:
        return false;
    }
  }

  // What a script really did: the commands it ran, with their exit codes, and the files it changed.
  feedDone(it, ts) {
    if (!it) return false;
    if (it.type === 'CommandExecution') {
      const cmd = commandText(it.command);
      const text = tailText(String(it.aggregated_output || '').trim(), 4000);
      const bad = Number.isInteger(it.exit_code) && it.exit_code !== 0;
      const run = isTestRun(cmd) && testResult(text, bad);
      if (run) this.tests = { ...run, ver: nextTest(), ts };
      if (!text) return !!run;
      this.push({ k: bad ? 'err' : 'out', t: text, act: 'terminal', ts });
      this.shown = text; // the script often prints the same again
      return true;
    }
    if (it.type === 'FileChange' && it.changes && String(it.id).startsWith('exec-')) {
      const files = Object.keys(it.changes).join(', ');
      if (!files) return false;
      this.activity = 'editing';
      this.push({ k: 'tool', name: 'Edit', t: clip(files, 1200), act: 'editing', ts });
      return true;
    }
    return false;
  }

  begin() { this.turnEnded = false; this.activity = 'thinking'; this.current = null; }

  end() { this.turnEnded = true; this.pending.clear(); this.activity = 'thinking'; this.current = null; }

  countTokens(p, ts) {
    const total = p.info && p.info.total_token_usage && Number(p.info.total_token_usage.total_tokens);
    if (total > 0) {
      const last = Number(p.info.last_token_usage && p.info.last_token_usage.total_tokens) || 0;
      const fresh = this.total === null || total < this.total ? last : total - this.total;
      if (fresh > 0) this.usage.add(fresh, null, ts);
      this.total = total;
    }
    const r = p.rate_limits;
    if (r) {
      const rows = [r.primary, r.secondary].filter((w) => w && Number.isFinite(w.used_percent)).map((w) => ({ used: w.used_percent, minutes: w.window_minutes || null, resetsAt: w.resets_at ? w.resets_at * 1000 : null }));
      if (rows.length) this.limits = { at: ts, rows };
    }
  }

  feedItem(p, ts) {
    switch (p.type) {
      case 'message': return this.feedMessage(p, ts);
      case 'agent_message':
        this.push({ k: 'note', t: 'A message between agents', ts });
        return true;
      case 'function_call':
        { const m = STOPPER.exec(p.name || ''); if (m) this.stopping.set(p.call_id, [{ kind: m[1], target: String(parseArgs(p.arguments).target || '') }]); }
        return this.call(p.call_id, readCall(p.name, p.arguments), ts);
      case 'custom_tool_call':
        { const all = [...String(p.input || '').matchAll(IN_SCRIPT)].map((m) => ({ kind: m[1], target: m[2] })); if (all.length) this.stopping.set(p.call_id, all); }
        return this.call(p.call_id, readCall(p.name, { text: p.input }), ts);
      case 'local_shell_call':
        return this.call(p.call_id || p.id, readCall('shell', { command: p.action && p.action.command }), ts);
      case 'web_search_call': {
        const a = p.action || {};
        this.call(null, { name: 'Web', summary: a.query || a.url || (a.queries || []).join(', '), activity: 'browsing' }, ts); // has no separate output
        return true;
      }
      case 'function_call_output':
      case 'custom_tool_call_output':
        return this.result(p, ts);
      default:
        return false;
    }
  }

  feedMessage(p, ts) {
    const text = (Array.isArray(p.content) ? p.content : []).map((c) => (c && (c.type === 'input_text' || c.type === 'output_text' || c.type === 'text') ? c.text : '')).filter(Boolean).join('\n').trim();
    if (!text) return false;
    if (p.role === 'assistant') this.push({ k: 'say', t: tailText(text, 4000), ts });
    else if (p.role === 'user' && !NOT_THE_USER.test(text)) {
      if (!this.firstPrompt) this.firstPrompt = text;
      this.lastPrompt = text;
      this.heard(text, ts);
      this.push({ k: 'user', t: tailText(text, 2000), ts });
      this.begin();
    } else return false;
    return true;
  }

  // It stopped a helper. Closing one that had finished is only tidying up, unless you said to fire it.
  stopped(id, text, code, ts) {
    const all = this.stopping.get(id);
    if (!all) return;
    this.stopping.delete(id);
    const was = /"previous_status"\s*:\s*\{?\s*"(\w+)"/.exec(text), told = saysFire(this.lastPrompt);
    if (code || was && was[1] === 'not_found' || (!was && /not found|error|fail|cannot|can't|missing|unknown|invalid/i.test(text))) return;
    all.forEach((s, i) => {
      if (s.target && (told || (s.kind !== 'interrupt' && !(was && /^(completed|errored|shutdown)$/.test(was[1]))))) this.stops.push({ id: id + '-' + i, target: s.target, ts, all: s.kind === 'close' });
    });
  }

  call(id, c, ts) {
    if (id) this.pending.set(id, { ...c, ts });
    this.current = { name: c.name, summary: clip(c.summary, 300), activity: c.activity };
    this.activity = c.activity;
    this.turnEnded = false;
    this.toolCount++;
    if (ts) {
      const day = dayOf(ts);
      if (day !== this.day) { this.day = day; this.dayTools = 0; }
      this.dayTools++;
    }
    this.push({ k: 'tool', name: c.name, t: clip(c.summary, 1200), act: c.activity, ts });
    return true;
  }

  result(p, ts) {
    const call = this.pending.get(p.call_id);
    this.pending.delete(p.call_id);
    const { text, images, code, running } = readOutput(p.output);
    this.stopped(p.call_id, text, code, ts);
    if (images.length) {
      const img = images[images.length - 1];
      this.shot = { ...img, ver: nextShot(), ts };
      this.push({ k: 'shot', t: 'Screenshot', ver: this.shot.ver, ts });
    }
    const bad = code !== null && code !== 0;
    const run = call && call.activity === 'testing' && !running && testResult(text, bad);
    if (run) this.tests = { ...run, ver: nextTest(), ts };
    if (text && !(this.shown && this.shown.includes(text))) this.push({ k: bad ? 'err' : 'out', t: tailText(text, 4000), act: call && call.activity, ts });
    this.shown = '';
    this.activity = this.pending.size ? [...this.pending.values()].pop().activity : 'thinking';
    if (!this.pending.size) this.current = null;
    return true;
  }
}

// ---- finding the files ------------------------------------------------------------

const HEAD_BYTES = 1024 * 1024; // the first record holds the whole system prompt

// The first record of a log: who it is and who hired it.
function readMeta(file) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const b = Buffer.alloc(HEAD_BYTES);
    const s = b.toString('utf8', 0, fs.readSync(fd, b, 0, HEAD_BYTES, 0));
    const nl = s.indexOf('\n');
    if (nl < 0) return null; // still being written, or not a log we know
    const rec = JSON.parse(s.slice(0, nl));
    const p = rec.type === 'session_meta' && rec.payload;
    if (!p) return null;
    const spawn = (p.source && p.source.subagent && p.source.subagent.thread_spawn) || {};
    const at = p.agent_path || spawn.agent_path;
    return {
      id: String(p.id || ''),
      parent: parentOf(p),
      side: !!(p.source && (p.source.internal || (p.source.subagent && !p.source.subagent.thread_spawn))),
      from: p.subagent_history_start_ordinal || 0, // Codex's own chores: a review, tidying its memory
      nickname: p.agent_nickname || spawn.agent_nickname || '',
      role: p.agent_role || spawn.agent_role || '',
      path: typeof at === 'string' ? at : '',
      task: typeof at === 'string' ? (at.split('/').pop() || '').replace(/[_-]+/g, ' ') : '',
      cwd: String(p.cwd || ''),
      app: String(p.originator || ''),
    };
  } catch { return null; } finally { if (fd !== undefined) try { fs.closeSync(fd); } catch {} }
}

const list = (dir) => { try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; } };
const FULL_EVERY_MS = 60e3;

// Fresh log files. A chat continued today can live in the folder of the day it began, so every
// folder is looked at now and then; in between only the last two days and the files known already.
class CodexFiles {
  constructor(home) {
    this.dir = path.join(home, 'sessions');
    this.known = new Map(); // file -> thread id
    this.fullAt = -Infinity;
  }

  find(now, maxAge) {
    const full = now - this.fullAt > FULL_EVERY_MS;
    if (full) this.fullAt = now;
    const recent = (y, m, d) => full || now - new Date(+y, +m - 1, +d).getTime() < 2.5 * 864e5;
    const names = new Map(this.known);
    for (const y of list(this.dir)) if (y.isDirectory()) for (const m of list(path.join(this.dir, y.name))) if (m.isDirectory()) for (const d of list(path.join(this.dir, y.name, m.name))) {
      if (!d.isDirectory() || !recent(y.name, m.name, d.name)) continue;
      const dir = path.join(this.dir, y.name, m.name, d.name);
      for (const f of list(dir)) { const hit = f.isFile() && f.name.match(FILE_RE); if (hit) names.set(path.join(dir, f.name), hit[1]); }
    }
    this.known.clear();
    const newest = new Map(); // going back in a chat starts a second file for it: only the newest counts
    for (const [file, id] of names) {
      let st;
      try { st = fs.statSync(file); } catch { continue; }
      if (now - st.mtimeMs > maxAge) continue;
      this.known.set(file, id);
      const was = newest.get(id);
      if (!was || st.mtimeMs > was.st.mtimeMs) newest.set(id, { file, id, st });
    }
    return [...newest.values()];
  }
}

// Names you gave to chats: the last line for an id wins.
function readNames(text) {
  const names = new Map();
  for (const line of String(text || '').split('\n')) {
    if (!line.trim()) continue;
    try { const r = JSON.parse(line); if (r.id && typeof r.thread_name === 'string') names.set(r.id, r.thread_name); } catch {}
  }
  return names;
}

module.exports = { CodexLog, CodexFiles, readMeta, readNames, readCall, readOutput, prettyCodexModel };
