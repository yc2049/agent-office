'use strict';
// Turns Claude Code transcript records into what the office shows: a title, a status,
// what the agent is doing right now and a short "screen" feed. Only tool calls, tool
// results, visible text and titles are kept. Thinking, request blobs, credentials and
// other bookkeeping records are never read past their type.

const { testResult } = require('./results');
const { Usage } = require('./usage');
const { orderIn } = require('./words');

const MAX_LINES = 160;
const WANTED = /"type":"(assistant|user|system|custom-title|agent-name|last-prompt)"/;

const clip = (s, n) => {
  s = String(s ?? '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
};
const tailText = (s, n) => {
  s = String(s ?? '');
  return s.length > n ? '…' + s.slice(-n) : s;
};

// Commands that run a test suite or checker (not merely ones that touch a tests/ folder).
const TEST_RE = /\b(?:(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:test|e2e|check|lint)\S*|npx\s+(?:playwright|vitest|jest|mocha|cypress|tsc|eslint)|node\s+--test|playwright\s+test|cypress\s+run|cargo\s+test|go\s+test|dotnet\s+test|tsc\s+--noEmit)\b/i;
// a runner's bare name only counts where a command starts: not in "grep jest package.json"
const RUNNER_RE = /(?:^|[;&|(\n]|\b(?:run|exec|time)\s|\s-m\s)\s*(?:\w+=\S*\s+)*(?:\S*[\\/])?(?:jest|vitest|pytest|mocha|rspec|phpunit)(?=$|[\s;&|)])/i;
const isTestRun = (cmd) => TEST_RE.test(cmd) || RUNNER_RE.test(cmd);
const WRAPPED_TAG = /^<([a-z][\w-]*)[\s>][\s\S]*<\/\1>\s*$/i;
const dayOf = (ts) => new Date(ts).toDateString();
let testSeq = 0;
let shotSeq = 0; // global, so an image version never repeats after a log is re-read

function summarizeInput(input) {
  if (!input || typeof input !== 'object') return '';
  for (const k of ['command', 'file_path', 'path', 'pattern', 'url', 'query', 'description', 'prompt', 'action', 'skill', 'text', 'title']) {
    if (typeof input[k] === 'string' && input[k].trim()) return input[k];
  }
  if (Array.isArray(input.actions)) {
    return input.actions.map((a) => (a && (a.input?.action || a.name)) || '').filter(Boolean).join(', ');
  }
  for (const v of Object.values(input)) if (typeof v === 'string' && v.trim()) return v;
  return '';
}

function shortToolName(name) {
  const n = String(name || 'tool');
  if (!n.startsWith('mcp__')) return n;
  const last = n.split('__').pop();
  return last.replace(/^browser_/, '');
}

function classify(name, input) {
  const n = String(name || '').toLowerCase();
  const action = input && typeof input.action === 'string' ? input.action : '';
  const batch = input && Array.isArray(input.actions) ? input.actions.map((a) => a && a.input && a.input.action) : [];
  if (n.endsWith('screenshot') || action === 'screenshot' || action === 'zoom' || batch.includes('screenshot')) return 'screenshot';
  if (n === 'bash' || n === 'powershell') return isTestRun(summarizeInput(input)) ? 'testing' : 'terminal';
  if (n === 'edit' || n === 'write' || n === 'notebookedit' || n.includes('edit_version') || n.includes('publish')) return 'editing';
  if (n === 'read' || n === 'grep' || n === 'glob' || n.includes('read_')) return 'reading';
  if (n === 'agent' || n === 'task' || n === 'workflow' || n.includes('start_session') || n === 'sendmessage') return 'delegating';
  if (n.includes('browser') || n.includes('chrome') || n === 'webfetch' || n === 'websearch' || n.includes('navigate') || n.includes('preview')) return 'browsing';
  if (n.includes('update_plan') || n.includes('wrap_up') || n.includes('todo')) return 'planning';
  if (n.includes('handback')) return 'reporting';
  return 'tools';
}

function prettyModel(m) {
  if (!m) return '';
  const s = String(m);
  const hit = s.match(/claude-([a-z]+)-(\d+)(?:-(\d+))?/i);
  if (hit) return hit[1][0].toUpperCase() + hit[1].slice(1) + ' ' + hit[2] + (hit[3] && hit[3].length < 3 ? '.' + hit[3] : '');
  return s[0].toUpperCase() + s.slice(1);
}

function resultParts(content) {
  const texts = [];
  const images = [];
  if (typeof content === 'string') texts.push(content);
  else if (Array.isArray(content)) {
    for (const c of content) {
      if (!c) continue;
      if (c.type === 'text' && c.text) texts.push(c.text);
      else if (c.type === 'image' && c.source && c.source.type === 'base64' && c.source.data) images.push(c.source);
    }
  }
  return { text: texts.join('\n'), images };
}

class AgentLog {
  constructor() {
    this.lines = [];
    this.seq = 0;
    this.rev = 0;
    this.pending = new Map();
    this.title = '';
    this.name = '';
    this.lastPrompt = '';
    this.firstPrompt = '';
    this.cwd = '';
    this.model = '';
    this.turnEnded = false;
    this.firstTs = 0;
    this.lastTs = 0;
    this.activity = 'thinking';
    this.current = null; // { name, summary, activity }
    this.shot = null; // { mime, data, ver, ts }
    this.toolCount = 0;
    this.tests = null; // last test run: { ok, pass, fail, ver, ts }
    this.usage = new Usage();
    this.told = null; // your last call for a swarm: { word, at, until: your next message without the word }
    this.heardLast = '';
    this.stops = []; // helpers it stopped because it was told to: { id, target, ts }
    this.day = ''; // the newest day it used a tool, and how often that day
    this.dayTools = 0;
  }

  toolsOn(ts) { return this.day === dayOf(ts) ? this.dayTools : 0; }

  // Something you wrote in this chat.
  heard(text, ts) {
    const s = String(text || '').replace(/\s+/g, ' ').trim();
    if (!s || s === this.heardLast) return;
    // the log keeps your last message twice, once cut short
    const short = (a, b) => /…$/.test(a) && b.startsWith(a.slice(0, -1).trim());
    const again = short(s, this.heardLast) || short(this.heardLast, s);
    this.heardLast = s;
    if (again) return;
    const word = orderIn(s);
    if (word === 'stop') this.told = null;
    else if (word) this.told = { word, at: ts, until: 0 };
    else if (this.told && !this.told.until) this.told = { ...this.told, until: ts };
  }

  push(entry) {
    entry.i = ++this.seq;
    this.lines.push(entry);
    if (this.lines.length > MAX_LINES) this.lines.splice(0, this.lines.length - MAX_LINES);
  }

  // Feeds one raw JSONL line. Returns true when something visible changed.
  feedLine(line) {
    // Cheap skip for the many bookkeeping records; the type key can sit anywhere in the line.
    if (!line || !WANTED.test(line)) return false;
    let rec;
    try { rec = JSON.parse(line); } catch { return false; }
    return this.feed(rec);
  }

  feed(rec) {
    if (!rec || typeof rec !== 'object') return false;
    const ts = rec.timestamp ? Date.parse(rec.timestamp) || 0 : 0;
    if (ts) {
      if (!this.firstTs || ts < this.firstTs) this.firstTs = ts;
      if (ts > this.lastTs) this.lastTs = ts;
    }
    if (typeof rec.cwd === 'string' && rec.cwd) this.cwd = rec.cwd;
    let changed = false;
    switch (rec.type) {
      case 'custom-title':
        if (rec.customTitle && rec.customTitle !== this.title) { this.title = rec.customTitle; changed = true; }
        break;
      case 'agent-name':
        if (rec.agentName && rec.agentName !== this.name) { this.name = rec.agentName; changed = true; }
        break;
      case 'last-prompt':
        if (rec.lastPrompt && rec.lastPrompt !== this.lastPrompt) { this.lastPrompt = rec.lastPrompt; this.heard(rec.lastPrompt, ts || this.lastTs); changed = true; }
        break;
      case 'system':
        if (rec.subtype === 'stop_hook_summary' || rec.subtype === 'turn_duration') {
          this.turnEnded = true;
          this.pending.clear();
          this.current = null;
          changed = true;
        }
        break;
      case 'assistant':
        changed = this.feedAssistant(rec, ts);
        break;
      case 'user':
        changed = this.feedUser(rec, ts);
        break;
      default:
        return false;
    }
    if (changed) this.rev++;
    return changed;
  }

  feedAssistant(rec, ts) {
    const m = rec.message || {};
    if (m.model && m.model !== '<synthetic>') this.model = m.model;
    if (m.usage) this.usage.message(m.id, m.model, m.usage, ts);
    const content = Array.isArray(m.content) ? m.content : [];
    let changed = false;
    let sawTool = false;
    let handback = false;
    for (const c of content) {
      if (!c) continue;
      if (c.type === 'text' && c.text && c.text.trim()) {
        this.push({ k: 'say', t: tailText(c.text.trim(), 4000), ts });
        changed = true;
      } else if (c.type === 'tool_use') {
        const activity = classify(c.name, c.input);
        const summary = summarizeInput(c.input);
        // A helper's hand-back ends its work; its result may never be written.
        if (activity !== 'reporting') this.pending.set(c.id, { name: c.name, activity, ts, ...(c.name === 'TaskStop' && { stop: String((c.input && (c.input.task_id || c.input.shell_id)) || '') }) });
        else handback = true;
        this.current = { name: shortToolName(c.name), summary: clip(summary, 300), activity };
        this.activity = activity;
        this.toolCount++;
        if (ts) {
          const day = dayOf(ts);
          if (day !== this.day) { this.day = day; this.dayTools = 0; }
          this.dayTools++;
        }
        this.push({ k: 'tool', name: shortToolName(c.name), t: clip(summary, 1200), act: activity, ts });
        sawTool = true;
        changed = true;
      }
    }
    if (handback || m.stop_reason === 'end_turn' || m.stop_reason === 'stop_sequence') {
      if (!this.turnEnded) changed = true;
      this.turnEnded = true;
      if (!this.pending.size) this.current = null;
    } else if (this.turnEnded) {
      // any other assistant record (thinking, a tool call) means it is working again,
      // e.g. after a stop hook sent it back to work
      this.turnEnded = false;
      changed = true;
    }
    return changed;
  }

  feedUser(rec, ts) {
    const content = rec.message && rec.message.content;
    let changed = false;
    const userText = (t) => {
      const s = String(t || '').trim();
      if (!s) return;
      if (s.startsWith('<task-notification')) {
        const id = /<task-id>(a[0-9a-f]{8,})<\/task-id>/.exec(s);
        const byYou = id && /<status>(killed|stopped)<\/status>/.test(s) && !/previous session/.test(s); // stopped in the app itself
        if (byYou) this.stops.push({ id: 'note-' + id[1] + '-' + ts, target: id[1], ts });
        this.push({ k: 'note', t: byYou ? 'A helper was stopped' : 'A helper reported back', ts });
      } else if (s.startsWith('[Request interrupted')) {
        this.push({ k: 'note', t: 'Stopped by you', ts });
        this.pending.clear();
        this.turnEnded = true;
        this.activity = 'thinking';
        this.current = null;
        changed = true;
        return;
      } else if (rec.isMeta || WRAPPED_TAG.test(s)) {
        return; // system reminders, command echoes
      } else {
        if (!this.firstPrompt) this.firstPrompt = s;
        if (!rec.isCompactSummary) this.heard(s, ts);
        this.push({ k: 'user', t: tailText(s, 2000), ts });
      }
      this.turnEnded = false;
      this.activity = 'thinking';
      this.current = null;
      changed = true;
    };
    if (typeof content === 'string') userText(content);
    else if (Array.isArray(content)) {
      for (const c of content) {
        if (!c) continue;
        if (c.type === 'tool_result') {
          const p = this.pending.get(c.tool_use_id);
          this.pending.delete(c.tool_use_id);
          const { text, images } = resultParts(c.content);
          if (images.length) {
            const img = images[images.length - 1];
            this.shot = { mime: img.media_type || 'image/png', data: img.data, ver: ++shotSeq, ts };
            this.push({ k: 'shot', t: 'Screenshot', ver: this.shot.ver, ts });
          }
          const body = text.trim();
          if (p && p.stop && !c.is_error) { // a stopped command is no agent
            const type = /"task_type"\s*:\s*"(\w+)"/.exec(body), id = /"task_id"\s*:\s*"([^"]+)"/.exec(body);
            if (type ? /agent|teammate/.test(type[1]) : /^a[0-9a-f]{8,}$/.test(p.stop)) this.stops.push({ id: c.tool_use_id, target: id ? id[1] : p.stop, name: p.stop, ts });
          }
          const run = p && p.activity === 'testing' && testResult(body, c.is_error);
          if (run) this.tests = { ...run, ver: ++testSeq, ts };
          if (body) this.push({ k: c.is_error ? 'err' : 'out', t: tailText(body, 4000), act: p && p.activity, ts });
          this.activity = this.pending.size ? [...this.pending.values()].pop().activity : 'thinking';
          if (!this.pending.size) this.current = null;
          changed = true;
        } else if (c.type === 'text') userText(c.text);
      }
    }
    return changed;
  }
}

module.exports = { AgentLog, classify, isTestRun, summarizeInput, prettyModel, clip, tailText, dayOf, shortToolName, nextShot: () => ++shotSeq, nextTest: () => ++testSeq, MAX_LINES };
