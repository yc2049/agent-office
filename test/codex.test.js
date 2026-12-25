const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { CodexLog, CodexFiles, readMeta, readNames, readCall, readOutput, prettyCodexModel } = require('../lib/logs/codex');

const T = '2026-12-23T10:00:00.000Z';
const ev = (payload, timestamp = T) => JSON.stringify({ timestamp, type: 'event_msg', payload });
const item = (payload, timestamp = T) => JSON.stringify({ timestamp, type: 'response_item', payload });
const feed = (log, ...lines) => lines.forEach((l) => log.feedLine(l));
const ID = '0199aaaa-bbbb-7ccc-8ddd-eeeeffff0001', KID = '0199aaaa-bbbb-7ccc-8ddd-eeeeffff0002';

test('follows a turn: prompt, command, test result, answer, done', () => {
  const log = new CodexLog();
  feed(log,
    JSON.stringify({ timestamp: T, type: 'turn_context', payload: { cwd: 'C:\\work\\game', model: 'gpt-6.3-astra' } }),
    item({ type: 'message', role: 'user', content: [{ type: 'input_text', text: '<environment_context>\n<cwd>C:\\work</cwd>\n</environment_context>' }] }),
    item({ type: 'message', role: 'developer', content: [{ type: 'input_text', text: 'secret rules' }] }),
    ev({ type: 'task_started', turn_id: '1' }),
    item({ type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Fix the car physics' }] }),
    item({ type: 'reasoning', summary: [{ type: 'summary_text', text: 'private thoughts' }], encrypted_content: 'xx' }),
    item({ type: 'function_call', name: 'exec_command', arguments: '{"cmd":"npm test"}', call_id: 'c1' }));
  assert.equal(log.firstPrompt, 'Fix the car physics');
  assert.equal(log.cwd, 'C:\\work\\game');
  assert.equal(log.activity, 'testing');
  assert.equal(log.pending.size, 1);
  assert.equal(log.turnEnded, false);
  feed(log, item({ type: 'function_call_output', call_id: 'c1', output: 'Chunk ID: a1\nWall time: 2.1 seconds\nProcess exited with code 1\nOriginal token count: 20\nOutput:\n# pass 7\n# fail 2\n' }));
  assert.deepEqual([log.tests.ok, log.tests.pass, log.tests.fail], [false, 7, 2]);
  assert.equal(log.pending.size, 0);
  assert.equal(log.lines.at(-1).k, 'err');
  assert.equal(log.lines.at(-1).t, '# pass 7\n# fail 2');
  feed(log, item({ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Two tests fail.' }] }), ev({ type: 'task_complete', turn_id: '1' }));
  assert.equal(log.turnEnded, true);
  const all = JSON.stringify(log.lines);
  for (const hidden of ['secret rules', 'private thoughts', 'environment_context']) assert.ok(!all.includes(hidden), hidden);
});

test('reads every kind of tool call', () => {
  const act = (n, a) => { const c = readCall(n, a); return [c.name, c.summary, c.activity]; };
  assert.deepEqual(act('shell', '{"command":["bash","-lc","cat a.txt"]}'), ['Shell', 'cat a.txt', 'reading']);
  assert.deepEqual(act('apply_patch', { text: '*** Begin Patch\n*** Update File: src/a.js\n@@\n*** Add File: b.js\n*** End Patch' }), ['Edit', 'src/a.js, b.js', 'editing']);
  assert.deepEqual(act('exec', { text: 'const r = await tools.exec_command({ cmd: "npx vitest run" });' }), ['Shell', 'npx vitest run', 'testing']);
  assert.deepEqual(act('spawn_agent', '{"task_name":"car_wheels","message":"Do the wheels"}'), ['Hire', 'car_wheels', 'delegating']);
  assert.deepEqual(act('update_plan', '{"plan":[{"step":"One","status":"completed"},{"step":"Two","status":"in_progress"}]}'), ['Plan', 'Two', 'planning']);
  assert.deepEqual(act('odd_tool', 'not json'), ['odd_tool', 'not json', 'tools']);
});

test('outputs: older JSON form, pictures, and text that only looks like a header', () => {
  assert.deepEqual(readOutput('{"output":"hi\\n","metadata":{"exit_code":3,"duration_seconds":0.1}}'), { text: 'hi', images: [], code: 3, running: false });
  const pic = readOutput([{ type: 'input_image', image_url: 'data:image/png;base64,AAAA' }]);
  assert.deepEqual(pic.images, [{ mime: 'image/png', data: 'AAAA' }]);
  assert.equal(readOutput([{ type: 'input_image', image_url: 'https://example.com/x.png' }]).images.length, 0);
  assert.equal(readOutput('My notes\nOutput: none').text, 'My notes\nOutput: none');
});

test('an interrupted turn is over, and new work starts it again', () => {
  const log = new CodexLog();
  feed(log, ev({ type: 'task_started' }), item({ type: 'function_call', name: 'shell', arguments: '{}', call_id: 'x' }), ev({ type: 'turn_aborted', reason: 'interrupted' }));
  assert.equal(log.turnEnded, true);
  assert.equal(log.pending.size, 0);
  assert.equal(log.lines.at(-1).t, 'Stopped by you');
  feed(log, ev({ type: 'task_started' }));
  assert.equal(log.turnEnded, false);
});

test('counts tokens from the running total, and keeps the plan limits', () => {
  const log = new CodexLog();
  const count = (total, last) => ev({ type: 'token_count', info: { total_token_usage: { total_tokens: total }, last_token_usage: { total_tokens: last } }, rate_limits: { primary: { used_percent: 62.5, window_minutes: 300, resets_at: 1798000000 }, secondary: null } });
  feed(log, count(90000, 5000), count(90000, 5000), count(97000, 7000));
  assert.equal(log.usage.tokens, 12000);
  assert.equal(log.usage.cost, 0);
  assert.equal(log.usage.unpriced, 12000);
  assert.deepEqual(log.limits.rows, [{ used: 62.5, minutes: 300, resetsAt: 1798000000000 }]);
});

test('finds chats and helpers, also in the folder of an older day', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'sr-codex-test-'));
  try {
    const put = (day, id, meta) => {
      const dir = path.join(home, 'sessions', ...day);
      fs.mkdirSync(dir, { recursive: true });
      const f = path.join(dir, `rollout-2026-12-23T10-00-00-${id}.jsonl`);
      fs.writeFileSync(f, JSON.stringify({ timestamp: T, type: 'session_meta', payload: { id, cwd: 'C:\\w', originator: 'codex_cli_rs', base_instructions: { text: 'x'.repeat(300000) }, ...meta } }) + '\n');
      return f;
    };
    const lead = put(['2026', '01', '05'], ID, { source: 'cli' });
    const kid = put(['2026', '12', '23'], KID, { source: { subagent: { thread_spawn: { parent_thread_id: ID, depth: 1, agent_nickname: 'Ada', agent_role: 'worker', agent_path: '/root/car_wheels' } } } });
    fs.writeFileSync(path.join(home, 'sessions', '2026', '12', '23', 'notes.txt'), 'x');
    const files = new CodexFiles(home);
    const now = Date.now();
    assert.deepEqual(files.find(now, 3600e3).map((f) => f.id).sort(), [ID, KID]);
    assert.deepEqual(files.find(now + 1000, 3600e3).map((f) => f.id).sort(), [ID, KID]); // the old folder isn't read again, the file is remembered
    assert.equal(files.find(now + 7200e3, 3600e3).length, 0);
    assert.equal(readMeta(lead).parent, null);
    const k = readMeta(kid);
    assert.deepEqual([k.parent, k.nickname, k.role, k.task], [ID, 'Ada', 'worker', 'car wheels']);
    fs.writeFileSync(kid, 'not a log\n');
    assert.equal(readMeta(kid), null);
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});

test('names: the last one wins, broken lines are skipped; model names read well', () => {
  assert.equal(readNames(`{"id":"${ID}","thread_name":"Old"}\nbroken\n{"id":"${ID}","thread_name":"Car game"}\n`).get(ID), 'Car game');
  assert.deepEqual(['gpt-6.3-astra', 'gpt-5.1-codex-max', 'gpt-6-20261101', 'o9'].map(prettyCodexModel), ['GPT-6.3 Astra', 'GPT-5.1 Codex Max', 'GPT-6', 'o9']);
});

test('newer models: a script, what it really ran, and its report', () => {
  const log = new CodexLog();
  feed(log,
    item({ type: 'custom_tool_call', call_id: 'A', name: 'exec', input: 'const r = await tools.exec_command({cmd:"npm test"});\ntext(r.output);' }),
    ev({ type: 'item_completed', item: { type: 'CommandExecution', id: 'exec-1', command: ['powershell.exe', '-Command', 'npm test'], status: 'completed', aggregated_output: '# pass 12\r\n# fail 0\r\n', exit_code: 0 } }),
    item({ type: 'custom_tool_call_output', call_id: 'A', output: [{ type: 'input_text', text: 'Script completed\nWall time 1.3 seconds\nOutput:\n' }, { type: 'input_text', text: '# fail 0' }] }));
  assert.deepEqual([log.tests.ok, log.tests.pass], [true, 12]);
  assert.deepEqual(log.lines.map((l) => l.k), ['tool', 'out']); // the repeated output isn't shown twice
  assert.equal(log.lines[0].t, 'npm test');
  feed(log, ev({ type: 'item_completed', item: { type: 'FileChange', id: 'exec-2', changes: { 'src/a.js': { type: 'update' } }, status: 'completed' } }));
  assert.deepEqual([log.lines.at(-1).name, log.lines.at(-1).t], ['Edit', 'src/a.js']);
});

test("a helper doesn't replay the history copied from its lead", () => {
  const log = new CodexLog();
  const at = (ordinal, o) => JSON.stringify({ ordinal, ...JSON.parse(o) });
  feed(log,
    at(0, JSON.stringify({ timestamp: T, type: 'session_meta', payload: { id: KID, cwd: 'C:\\w', subagent_history_start_ordinal: 3 } })),
    at(1, item({ type: 'message', role: 'user', content: [{ type: 'input_text', text: 'Old question for the lead' }] })),
    at(2, item({ type: 'function_call', name: 'exec_command', arguments: '{"cmd":"npm test"}', call_id: 'old' })),
    at(3, ev({ type: 'task_started' })),
    at(4, item({ type: 'function_call', name: 'exec_command', arguments: '{"cmd":"ls src"}', call_id: 'new' })));
  assert.equal(log.firstPrompt, '');
  assert.deepEqual([...log.pending.keys()], ['new']);
  assert.equal(log.toolCount, 1);
});

test('a chat with two files counts once, with the newest', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'sr-codex-test-'));
  try {
    const dir = path.join(home, 'sessions', '2026', '12', '23');
    fs.mkdirSync(dir, { recursive: true });
    const a = path.join(dir, `rollout-2026-12-23T10-00-00-${ID}.jsonl`), b = path.join(dir, `rollout-2026-12-23T11-00-00-${ID}_${KID}.jsonl`);
    for (const f of [a, b]) fs.writeFileSync(f, '{}\n');
    fs.utimesSync(a, new Date(Date.now() - 60e3), new Date(Date.now() - 60e3));
    assert.deepEqual(new CodexFiles(home).find(Date.now(), 3600e3).map((f) => f.file), [b]);
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});
