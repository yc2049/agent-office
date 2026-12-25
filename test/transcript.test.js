'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { AgentLog, classify, prettyModel } = require('../lib/logs/transcript');
const { Tracked } = require('../lib/logs/tracked');

const ts = (s) => `2026-12-18T05:00:${String(s).padStart(2, '0')}.000Z`;
const assistant = (content, extra = {}, s = 1) => ({ type: 'assistant', timestamp: ts(s), message: { model: 'claude-opus-5-5', content, stop_reason: null, ...extra } });
const toolUse = (id, name, input, s) => assistant([{ type: 'tool_use', id, name, input }], { stop_reason: 'tool_use' }, s);
const toolResult = (id, content, s = 2, isError = false) => ({ type: 'user', timestamp: ts(s), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content, is_error: isError }] } });

test('a test run shows as testing until its result arrives', () => {
  const L = new AgentLog();
  L.feed({ type: 'user', timestamp: ts(0), message: { role: 'user', content: 'run the tests please' } });
  assert.equal(L.firstPrompt, 'run the tests please');
  L.feed(toolUse('t1', 'Bash', { command: 'npm test', description: 'Run tests' }, 1));
  assert.equal(L.activity, 'testing');
  assert.equal(L.pending.size, 1);
  assert.equal(L.current.name, 'Bash');
  assert.equal(L.current.summary, 'npm test');
  L.feed(toolResult('t1', '# tests 12\n# pass 12\n# fail 0', 3));
  assert.equal(L.pending.size, 0);
  assert.equal(L.activity, 'thinking');
  const out = L.lines.at(-1);
  assert.equal(out.k, 'out');
  assert.match(out.t, /pass 12/);
});

test('turn end: end_turn text and stop hook summary both end the turn', () => {
  const L = new AgentLog();
  L.feed(toolUse('a', 'Read', { file_path: 'x.js' }, 1));
  assert.equal(L.turnEnded, false);
  L.feed(toolResult('a', 'file body', 2));
  L.feed(assistant([{ type: 'text', text: 'All done.' }], { stop_reason: 'end_turn' }, 3));
  assert.equal(L.turnEnded, true);
  L.feed({ type: 'user', timestamp: ts(4), message: { role: 'user', content: 'next thing' } });
  assert.equal(L.turnEnded, false);
  L.feed({ type: 'system', subtype: 'stop_hook_summary', timestamp: ts(5) });
  assert.equal(L.turnEnded, true);
});

test('split assistant records: thinking-only record does not end the turn', () => {
  const L = new AgentLog();
  L.feed({ type: 'user', timestamp: ts(0), message: { role: 'user', content: 'go' } });
  L.feed(assistant([{ type: 'thinking', thinking: '' }], { stop_reason: null }, 1));
  assert.equal(L.turnEnded, false);
  assert.equal(L.lines.filter((l) => l.k === 'say').length, 0, 'thinking is never shown');
});

test('screenshots in tool results become the screen image', () => {
  const L = new AgentLog();
  L.feed(toolUse('s1', 'mcp__Claude_Browser__computer', { action: 'screenshot' }, 1));
  assert.equal(L.activity, 'screenshot');
  L.feed(toolResult('s1', [{ type: 'text', text: 'Screenshot taken' }, { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'AAAA' } }], 2));
  assert.equal(L.shot.ver, 1);
  assert.equal(L.shot.mime, 'image/jpeg');
  assert.ok(L.lines.some((l) => l.k === 'shot'));
});

test('system reminders, meta records and credentials are not shown', () => {
  const L = new AgentLog();
  assert.equal(L.feedLine(JSON.stringify({ type: 'oauth', provider: 'x', credential: 'secret-token' })), false);
  assert.equal(L.feedLine(JSON.stringify({ type: 'api-request-blob', message: { content: [{ type: 'text', text: 'secret' }] } })), false);
  L.feed({ type: 'user', message: { role: 'user', content: '<system-reminder>hidden</system-reminder>' } });
  L.feed({ type: 'user', isMeta: true, message: { role: 'user', content: 'meta text' } });
  assert.equal(L.lines.length, 0);
  assert.ok(!JSON.stringify(L).includes('secret'));
});

test('errors are marked, titles and names are read', () => {
  const L = new AgentLog();
  L.feed({ type: 'custom-title', customTitle: 'Fix the login page' });
  L.feed({ type: 'agent-name', agentName: 'login' });
  L.feed(toolUse('e', 'Bash', { command: 'node build.js' }, 1));
  L.feed(toolResult('e', 'Error: boom', 2, true));
  assert.equal(L.title, 'Fix the login page');
  assert.equal(L.name, 'login');
  assert.equal(L.lines.at(-1).k, 'err');
});

test('classify and model names', () => {
  assert.equal(classify('Bash', { command: 'npx playwright test' }), 'testing');
  assert.equal(classify('Bash', { command: 'ls -la' }), 'terminal');
  assert.equal(classify('Edit', { file_path: 'a' }), 'editing');
  assert.equal(classify('Grep', { pattern: 'x' }), 'reading');
  assert.equal(classify('Agent', { prompt: 'x' }), 'delegating');
  assert.equal(classify('mcp__Claude_Browser__navigate', { url: 'x' }), 'browsing');
  assert.equal(prettyModel('claude-opus-5-5'), 'Opus 5.5');
  assert.equal(prettyModel('claude-haiku-5-5'), 'Haiku 5.5');
  assert.equal(prettyModel('claude-sonnet-4-5-20250929'), 'Sonnet 4.5');
});

test('the line feed keeps a bounded size', () => {
  const L = new AgentLog();
  for (let i = 0; i < 1000; i++) L.feed(toolUse('x' + i, 'Read', { file_path: 'f' + i }, 1));
  assert.ok(L.lines.length <= 160);
  assert.equal(L.toolCount, 1000);
});

test('file follower: reads appends, keeps partial lines and split UTF-8 until complete', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-office2-test-'));
  const file = path.join(dir, 's.jsonl');
  try {
    const t = new Tracked(file, 'session', 's', null);
    const rec1 = JSON.stringify(toolUse('u1', 'Bash', { command: 'echo héllo ✓' }, 1)) + '\n';
    fs.writeFileSync(file, rec1);
    t.pump(fs.statSync(file));
    assert.equal(t.log.lines.length, 1);
    assert.equal(t.log.lines[0].t, 'echo héllo ✓');

    // append a record in two pieces, splitting inside the 3-byte ✓
    const rec2 = Buffer.from(JSON.stringify(toolResult('u1', 'done ✓ ok', 2)) + '\n');
    const cut = rec2.indexOf(Buffer.from('✓')) + 1;
    fs.appendFileSync(file, rec2.subarray(0, cut));
    t.pump(fs.statSync(file));
    assert.equal(t.log.lines.length, 1, 'half a line is held back');
    fs.appendFileSync(file, rec2.subarray(cut));
    t.pump(fs.statSync(file));
    assert.equal(t.log.lines.length, 2);
    assert.equal(t.log.lines[1].t, 'done ✓ ok');

    // file rewritten shorter: start over from scratch
    fs.writeFileSync(file, JSON.stringify({ type: 'custom-title', customTitle: 'Fresh' }) + '\n');
    t.pump(fs.statSync(file));
    assert.equal(t.log.title, 'Fresh');
    assert.equal(t.log.lines.length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('file follower: a big log is read from its tail only', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-office2-test-'));
  const file = path.join(dir, 'big.jsonl');
  try {
    const filler = JSON.stringify({ type: 'data-flow-records', pad: 'x'.repeat(1000) }) + '\n';
    const fd = fs.openSync(file, 'w');
    for (let i = 0; i < 6000; i++) fs.writeSync(fd, filler); // ~6 MB
    fs.writeSync(fd, JSON.stringify(toolUse('z', 'Bash', { command: 'npm test' }, 9)) + '\n');
    fs.closeSync(fd);
    const t = new Tracked(file, 'session', 'big', null);
    const started = process.hrtime.bigint();
    t.pump(fs.statSync(file));
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    assert.equal(t.log.activity, 'testing');
    assert.ok(ms < 500, `first read took ${ms} ms`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('review fixes: interrupt, hand-back, hook continuation, prompts that start with a tag', () => {
  const L = new AgentLog();
  L.feed(toolUse('i1', 'Bash', { command: 'sleep 100' }, 1));
  L.feed({ type: 'user', timestamp: ts(2), message: { role: 'user', content: [{ type: 'text', text: '[Request interrupted by user for tool use]' }] } });
  assert.equal(L.turnEnded, true, 'a stopped turn waits for you');
  assert.equal(L.pending.size, 0);

  L.feed({ type: 'system', subtype: 'stop_hook_summary', timestamp: ts(3) });
  L.feed({ type: 'user', isMeta: true, timestamp: ts(4), message: { role: 'user', content: 'Stop hook feedback: keep going' } });
  L.feed(assistant([{ type: 'thinking', thinking: '' }], {}, 5));
  assert.equal(L.turnEnded, false, 'working again after a hook sends it back');

  const H = new AgentLog();
  H.feed(toolUse('h1', 'SubagentHandback', { message: 'report' }, 1));
  assert.equal(H.pending.size, 0);
  assert.equal(H.turnEnded, true, 'hand-back ends a helper even without a result');

  const P = new AgentLog();
  P.feed({ type: 'user', message: { role: 'user', content: '<div> is not centred, fix it' } });
  assert.equal(P.lines.length, 1, 'a real prompt that starts with HTML is shown');
  P.feed({ type: 'user', message: { role: 'user', content: '<command-name>/clear</command-name>' } });
  assert.equal(P.lines.length, 1, 'a wrapped command echo is not');
});

test('review fixes: test detection and screenshot detection are not fooled by paths or words', () => {
  assert.equal(classify('Bash', { command: 'tail -n1 test/out/check/self.log' }), 'terminal');
  assert.equal(classify('Bash', { command: 'npm run test:e2e' }), 'testing');
  assert.equal(classify('Bash', { command: 'node --test test/' }), 'testing');
  assert.equal(classify('Edit', { file_path: 'screenshot.js', old_string: 'screenshot' }), 'editing');
  assert.equal(classify('mcp__Claude_Browser__browser_batch', { actions: [{ name: 'computer', input: { action: 'screenshot' } }] }), 'screenshot');
});
