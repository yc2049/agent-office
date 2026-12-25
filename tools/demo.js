'use strict';
// Writes fake Claude Code logs so the office can be tried (and load-tested) without real agents.
//   node tools/demo.js [--root DIR] [--leads 10] [--helpers 3]
// Then:  node server.js --root DIR --port 4528
// Nothing here touches ~/.claude.

const fs = require('fs');
const os = require('os');
const path = require('path');
const { png } = require('./png');

const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const ROOT = arg('--root', path.join(os.tmpdir(), 'agent-office2-demo'));
const LEADS = Number(arg('--leads', 10));
const HELPERS = Number(arg('--helpers', 3));
const STEADY = process.argv.includes('--steady'); // nobody finishes: for checks that need a crew at work

// a made-up screenshot
const shot = (w, h, seed) => png(w, h, (x, y) => (y < 14 ? [40, 42, 48, 255] : ((x >> 4) + (y >> 4) + seed) % 5 === 0 ? [63, 111, 181, 255] : [238, 243, 242, 255])).toString('base64');

const TASKS = ['Fix the login page', 'Speed up the PDF viewer', 'Write the release notes', 'Add dark mode', 'Port tests to Playwright', 'Clean up the store module', 'Make the flashcards sync', 'Audit the settings page', 'Draw the onboarding flow', 'Profile the timeline scroll', 'Rename the API routes', 'Add CSV export'];
const HELPER_TASKS = ['Find all callers of save()', 'Run the e2e suite', 'Check the docs for the API', 'Review the diff', 'Take screenshots of every page', 'Measure frame times'];
const PROJECTS = ['notebook', 'website', 'pdf-viewer', 'notes-sync'];
const STEPS = [
  ['Bash', { command: 'npx playwright test e2e/notes.spec.ts' }, 'Running 24 tests using 4 workers\n  ✓ notes open (1.2s)\n  ✓ notes save (0.8s)\n  ✘ notes undo (2.1s)\n  23 passed, 1 failed'],
  ['Bash', { command: 'npm test' }, '# tests 132\n# pass 132\n# fail 0\nok'],
  ['Edit', { file_path: 'src/app/notes.ts' }, 'The file src/app/notes.ts has been updated.'],
  ['Read', { file_path: 'src/app/store.ts' }, '1\timport { create } from "./db";\n2\texport const store = create();'],
  ['Grep', { pattern: 'saveNote\\(' }, 'src/app/notes.ts:42\nsrc/app/sync.ts:17'],
  ['mcp__Claude_Browser__computer', { action: 'screenshot' }, 'SHOT'],
  ['WebFetch', { url: 'https://example.com/docs/api' }, 'The page says the endpoint takes a JSON body.'],
  ['Bash', { command: 'git status --short' }, ' M src/app/notes.ts\n M src/app/sync.ts'],
];

// this folder is emptied: never one outside temp
if (path.relative(os.tmpdir(), path.resolve(ROOT)).startsWith('..') || path.isAbsolute(path.relative(os.tmpdir(), path.resolve(ROOT))) || path.resolve(ROOT) === path.resolve(os.tmpdir())) throw new Error('--root must be a folder inside ' + os.tmpdir());
fs.rmSync(ROOT, { recursive: true, force: true });
// the office says whom you fired: they stop writing, or it would think you hired them back
const fired = new Set();
process.on('demo-fired', (file) => fired.add(path.resolve(file)));
const SUB_MODELS = ['claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5', 'claude-fable-5-2'];
const agents = [];
let n = 0;
for (let i = 0; i < LEADS; i++) {
  const proj = PROJECTS[i % PROJECTS.length];
  const dir = path.join(ROOT, 'X--demo-' + proj);
  fs.mkdirSync(dir, { recursive: true });
  const sid = `demo-${i}-${Date.now().toString(36)}`;
  const file = path.join(dir, sid + '.jsonl');
  const cwd = path.join('X:\\demo', proj);
  const lead = { file, cwd, kind: 'lead', i };
  agents.push(lead);
  write(lead, { type: 'custom-title', customTitle: TASKS[i % TASKS.length], sessionId: sid });
  write(lead, { type: 'user', cwd, timestamp: new Date().toISOString(), message: { role: 'user', content: TASKS[i % TASKS.length] + ', and test it.' } });
  const helpers = (i * 7) % (HELPERS + 1);
  for (let k = 0; k < helpers; k++) {
    const subDir = path.join(dir, sid, 'subagents');
    fs.mkdirSync(subDir, { recursive: true });
    const id = 'a' + (++n).toString(16).padStart(16, '0');
    // a mix of models; every fourth helper is a Fable advisor giving a second opinion
    const model = SUB_MODELS[(i + k) % SUB_MODELS.length];
    const advisor = model.includes('fable');
    const sub = { file: path.join(subDir, `agent-${id}.jsonl`), meta: path.join(subDir, `agent-${id}.meta.json`), cwd, kind: 'sub', i: n, steps: 0, model };
    const description = advisor ? 'Second opinion: ' + HELPER_TASKS[(i + k) % HELPER_TASKS.length].toLowerCase() : HELPER_TASKS[(i + k) % HELPER_TASKS.length];
    fs.writeFileSync(sub.meta, JSON.stringify({ agentType: advisor ? 'advisor' : k % 2 ? 'Explore' : 'general-purpose', description, model, finished: false }));
    write(sub, { type: 'user', cwd, isSidechain: true, timestamp: new Date().toISOString(), message: { role: 'user', content: HELPER_TASKS[(i + k) % HELPER_TASKS.length] } });
    agents.push(sub);
  }
}

function write(a, rec) { if (!fired.has(path.resolve(a.file))) fs.appendFileSync(a.file, JSON.stringify(rec) + '\n'); }

let id = 0;
function step() {
  const a = agents[Math.floor(Math.random() * agents.length)];
  const now = new Date().toISOString();
  if (a.done) return;
  if (!STEADY && a.kind === 'lead' && Math.random() < 0.04) {
    write(a, { type: 'assistant', cwd: a.cwd, timestamp: now, message: { model: 'claude-opus-5-5', content: [{ type: 'text', text: 'Done. Over to you.' }], stop_reason: 'end_turn' } });
    write(a, { type: 'system', subtype: 'stop_hook_summary', timestamp: now });
    setTimeout(() => write(a, { type: 'user', cwd: a.cwd, timestamp: new Date().toISOString(), message: { role: 'user', content: 'Thanks, next: the follow-up fix.' } }), 8000 + Math.random() * 8000);
    return;
  }
  if (!STEADY && a.kind === 'sub' && ++a.steps > 8 + (a.i % 6)) {
    write(a, { type: 'assistant', cwd: a.cwd, timestamp: now, message: { model: a.model, content: [{ type: 'text', text: 'Report: all found.' }], stop_reason: 'end_turn' } });
    const meta = JSON.parse(fs.readFileSync(a.meta, 'utf8'));
    meta.finished = true;
    fs.writeFileSync(a.meta, JSON.stringify(meta));
    a.done = true;
    return;
  }
  const [name, input, result] = STEPS[Math.floor(Math.random() * STEPS.length)];
  const tid = 'toolu_demo_' + ++id;
  const model = a.kind === 'lead' ? 'claude-opus-5-5' : a.model;
  write(a, { type: 'assistant', cwd: a.cwd, timestamp: now, message: { id: 'msg_' + id, usage: { input_tokens: 900, cache_read_input_tokens: 60000, cache_creation_input_tokens: 3000, output_tokens: 700 }, model, content: [{ type: 'tool_use', id: tid, name, input }], stop_reason: 'tool_use' } });
  setTimeout(() => {
    const content = result === 'SHOT'
      ? [{ type: 'text', text: 'Screenshot captured' }, { type: 'image', source: { type: 'base64', media_type: 'image/png', data: shot(320, 200, id) } }]
      : result;
    write(a, { type: 'user', cwd: a.cwd, timestamp: new Date().toISOString(), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: tid, content }] } });
  }, 600 + Math.random() * 2500);
}

// ---- Codex: --codex N chats, each with up to --codex-helpers helpers, in Codex's own log format
const CODEX_HOME = ROOT + '-codex';
const CODEX = Number(arg('--codex', 0)), CODEX_HELPERS = Number(arg('--codex-helpers', 3));
fs.rmSync(CODEX_HOME, { recursive: true, force: true });
const CODEX_TASKS = ['Build the harbour level', 'Rework the car physics', 'Paint the volcano'];
const CODEX_SUB = ['wheel_grip', 'boat_waves', 'crane_model', 'dock_lights', 'fog_shader', 'crate_stack'];
const CODEX_STEPS = [
  ['npm test', '# pass 41\n# fail 0', 0], ['npx vitest run', 'Tests  2 failed | 30 passed (32)', 1], ['rg "spawnBoat" src', 'src/boat.ts:14\nsrc/dock.ts:9', 0],
  ['node tools/build.js', 'built 214 files in 3.1s', 0], ['PATCH', '', 0], ['git diff --stat', ' src/car.ts | 12 ++++---', 0],
];
if (CODEX) {
  const d = new Date(), two = (v) => String(v).padStart(2, '0');
  const day = path.join(CODEX_HOME, 'sessions', String(d.getFullYear()), two(d.getMonth() + 1), two(d.getDate()));
  fs.mkdirSync(day, { recursive: true });
  const bots = [];
  let u = 0;
  const uid = () => '019b4a00-0000-7000-8000-' + (++u).toString(16).padStart(12, '0');
  const put = (b, type, payload) => { if (!fired.has(path.resolve(b.file))) fs.appendFileSync(b.file, JSON.stringify({ timestamp: new Date().toISOString(), ordinal: b.n++, type, payload }) + '\n'); };
  const hire = (cwd, parent, i) => {
    const id = uid(), b = { id, n: 0, parent, total: 0, file: path.join(day, `rollout-2026-12-23T10-00-00-${id}.jsonl`) };
    const sub = CODEX_SUB[i % CODEX_SUB.length];
    put(b, 'session_meta', { id, session_id: parent || id, cwd, originator: 'codex-tui', cli_version: '0.180.0', history_mode: 'paginated', ...(parent ? { parent_thread_id: parent, agent_path: '/root/' + sub, agent_nickname: ['Ada', 'Turing', 'Hopper'][i % 3], source: { subagent: { thread_spawn: { parent_thread_id: parent, depth: 1 } } } } : { source: 'cli' }) });
    put(b, 'turn_context', { cwd, model: 'gpt-6.3-astra', effort: 'high' });
    put(b, 'event_msg', { type: 'task_started', turn_id: 't1' });
    put(b, 'response_item', { type: 'message', role: 'user', content: [{ type: 'input_text', text: parent ? 'Do your part: ' + sub.replace('_', ' ') : CODEX_TASKS[i % CODEX_TASKS.length] + '. Use helpers.' }] });
    bots.push(b);
    return b;
  };
  for (let i = 0; i < CODEX; i++) {
    const cwd = 'X:\\demo\\harbour', lead = hire(cwd, null, i);
    fs.appendFileSync(path.join(CODEX_HOME, 'session_index.jsonl'), JSON.stringify({ id: lead.id, thread_name: CODEX_TASKS[i % CODEX_TASKS.length], updated_at: new Date().toISOString() }) + '\n');
    for (let k = 0; k < CODEX_HELPERS - (i % 2); k++) hire(cwd, lead.id, k + i);
  }
  let call = 0;
  setInterval(() => {
    const b = bots[Math.floor(Math.random() * bots.length)];
    const [cmd, out, code] = CODEX_STEPS[Math.floor(Math.random() * CODEX_STEPS.length)], id = 'call_' + ++call;
    if (cmd === 'PATCH') put(b, 'response_item', { type: 'custom_tool_call', call_id: id, name: 'apply_patch', input: '*** Begin Patch\n*** Update File: src/car.ts\n@@\n-grip = 1\n+grip = 2\n*** End Patch' });
    else put(b, 'response_item', { type: 'custom_tool_call', call_id: id, name: 'exec', input: `const r = await tools.exec_command({cmd:${JSON.stringify(cmd)}});\ntext(r.output);` });
    setTimeout(() => {
      if (cmd !== 'PATCH') put(b, 'event_msg', { type: 'item_completed', item: { type: 'CommandExecution', id: 'exec-' + id, command: ['powershell.exe', '-Command', cmd], status: code ? 'failed' : 'completed', aggregated_output: out, exit_code: code } });
      put(b, 'response_item', { type: 'custom_tool_call_output', call_id: id, output: [{ type: 'input_text', text: 'Script completed\nWall time 1.3 seconds\nOutput:\n' }, { type: 'input_text', text: out }] });
      b.total += 9000;
      put(b, 'event_msg', { type: 'token_count', info: { total_token_usage: { total_tokens: b.total }, last_token_usage: { total_tokens: 9000 } }, rate_limits: { primary: { used_percent: 62, window_minutes: 300, resets_at: Math.floor(Date.now() / 1000) + 7000 }, secondary: { used_percent: 85, window_minutes: 10080, resets_at: Math.floor(Date.now() / 1000) + 300000 } } });
    }, 500 + Math.random() * 2000);
  }, 400);
}

console.log(`Demo office: ${agents.length} desks in ${ROOT}`);
// --chill N: the last N leads finish at once and stay on their break
const chill = process.argv.indexOf('--chill');
if (chill > 0) {
  for (const a of agents.filter((x) => x.kind === 'lead').slice(-Number(process.argv[chill + 1]))) {
    write(a, { type: 'assistant', cwd: a.cwd, timestamp: new Date().toISOString(), message: { model: 'claude-opus-5-5', content: [{ type: 'text', text: 'Done. Over to you.' }], stop_reason: 'end_turn' } });
    write(a, { type: 'system', subtype: 'stop_hook_summary', timestamp: new Date().toISOString() });
    a.done = true;
  }
}
setInterval(step, 250);
