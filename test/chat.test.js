'use strict';
// What you say in a chat shows in the office: fire a helper, swarm it, zerg it.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { orderIn, saysFire } = require('../lib/logs/words');
const { AgentLog } = require('../lib/logs/transcript');
const { CodexLog } = require('../lib/logs/codex');

test('hears swarm, mega swarm and zerg, but not when you say don\'t', () => {
  for (const [text, word] of [['swarm that thing', 'swarm'], ['ok Swarm this: the menu', 'swarm'], ['MEGA SWARM it', 'mega'], ['mega-swarm this', 'mega'], ['oh, zerg it', 'zerg'], ['keep zerging', 'zerg'], ['fix the login page', ''],
    ["don't swarm this, do it yourself", ''], ['do not zerg it', ''], ['do it without a swarm', ''], ['what is zerging?', ''], ['stop swarming', 'stop'], ['Add zerging', ''], ['fix the swarm button', ''], ['fix the bugs and swarm it', 'swarm'],
    ['The office is nice, but I think the text beside the swarm looks a bit cramped, can you make it airier?', ''], ['Okay so the menu is slow and the login is broken and the tests fail, just swarm that thing until it is done', 'swarm'],
    ['Go through every page of the website, look at the texts and pictures, and use a mega swarm for it please', 'mega'], ['x'.repeat(2000) + ' zerg it', '']]) assert.equal(orderIn(text), word, text);
  for (const s of ['fire that agent', 'You can kill the reviewer', 'let him go', 'get rid of Ada']) assert.ok(saysFire(s), s);
  for (const s of ["don't fire anyone", 'fire up the server', 'add a campfire']) assert.ok(!saysFire(s), s);
});

const at = (s) => new Date(Date.UTC(2026, 11, 23, 10, 0, s)).toISOString();
const say = (text, s, more) => JSON.stringify({ type: 'user', timestamp: at(s), message: { role: 'user', content: text }, ...more });

test('the word holds for those hired after it, until your next message without it', () => {
  const log = new AgentLog();
  log.feedLine(say('zerg it', 1));
  log.feedLine(JSON.stringify({ type: 'last-prompt', lastPrompt: 'zerg it' }));
  assert.deepEqual(log.told, { word: 'zerg', at: Date.parse(at(1)), until: 0 });
  log.feedLine(say('<task-notification>\n<task-id>a1</task-id>', 2));
  assert.equal(log.told.until, 0, 'a helper reporting back is not you');
  log.feedLine(say('how is it going?', 9));
  assert.deepEqual(log.told, { word: 'zerg', at: Date.parse(at(1)), until: Date.parse(at(9)) });
  log.feedLine(say('stop zerging', 12));
  assert.equal(log.told, null);
  log.feedLine(say('This session continues an earlier one. The user said zerg it.', 13, { isCompactSummary: true }));
  assert.equal(log.told, null, 'a summary is not an order');
});

test('Claude Code: a stopped agent counts, a stopped command or a failed try does not', () => {
  const log = new AgentLog();
  const stop = (id, input, answer, bad) => {
    log.feedLine(JSON.stringify({ type: 'assistant', timestamp: at(1), message: { content: [{ type: 'tool_use', id, name: 'TaskStop', input }] } }));
    log.feedLine(JSON.stringify({ type: 'user', timestamp: at(2), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, is_error: bad, content: answer }] } }));
  };
  stop('t1', { task_id: 'b12345678' }, '{"message":"Successfully stopped task: b12345678","task_id":"b12345678","task_type":"local_bash"}');
  stop('t2', { task_id: 'a52dfe1cf40d09e02' }, 'No task found', true);
  assert.equal(log.stops.length, 0);
  stop('t3', { task_id: 'a52dfe1cf40d09e02' }, '{"message":"Successfully stopped task: a52dfe1cf40d09e02 (Title row)","task_id":"a52dfe1cf40d09e02","task_type":"local_agent"}');
  stop('t4', { task_id: 'reviewer' }, '{"message":"Successfully stopped task","task_id":"a9999999999999999","task_type":"local_agent"}');
  assert.deepEqual(log.stops.map((s) => s.target), ['a52dfe1cf40d09e02', 'a9999999999999999']);
});

const item = (payload, s = 1) => JSON.stringify({ timestamp: at(s), type: 'response_item', payload });
const ask = (text, s) => item({ type: 'message', role: 'user', content: [{ type: 'input_text', text }] }, s);

test('Codex: closing a helper that is done is tidying up, unless you said to fire it', () => {
  const run = (words, name, target, output) => {
    const log = new CodexLog();
    for (const l of [ask(words), item({ type: 'function_call', name, arguments: JSON.stringify({ target }), call_id: 'c' }), item({ type: 'function_call_output', call_id: 'c', output })]) log.feedLine(l);
    return log.stops.length;
  };
  assert.equal(run('build it', 'close_agent', 'id', '{"previous_status":{"completed":"All done"}}'), 0);
  assert.equal(run('fire that agent', 'close_agent', 'id', '{"previous_status":{"completed":"All done"}}'), 1);
  assert.equal(run('build it', 'close_agent', 'id', '{"previous_status":"running"}'), 1);
  assert.equal(run('build it', 'close_agent', 'id', '{"previous_status":"not_found"}'), 0);
  assert.equal(run('build it', 'stop_agent', 'wheels', ''), 1);
  assert.equal(run('build it', 'stop_agent', 'wheels', 'agent wheels not found'), 0);
  assert.equal(run('build it', 'interrupt_agent', 'wheels', '{"previous_status":"running"}'), 0, 'only told to change course');
  assert.equal(run('fire Ada', 'interrupt_agent', 'wheels', '{"previous_status":"running"}'), 1);
  const log = new CodexLog();
  for (const l of [ask('fire both'), item({ type: 'custom_tool_call', name: 'exec', input: 'await tools.stop_agent({ target: "wheels" }); await tools.stop_agent({"target": "boat"})', call_id: 's' }), item({ type: 'custom_tool_call_output', call_id: 's', output: 'Script completed\nWall time 0.1 seconds\nOutput:\n' })]) log.feedLine(l);
  assert.deepEqual(log.stops.map((s) => s.target), ['wheels', 'boat'], 'also from a script');
});

test('in the office: they pack up when the chat fires them, and the lead stays', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sr-office-chat-')), port = 4600 + (process.pid % 300);
  const now = (ago = 0) => new Date(Date.now() - ago).toISOString();
  const LEAD = '11111111-2222-4333-8444-555555555555', proj = path.join(dir, 'claude', 'p'), subs = path.join(proj, LEAD, 'subagents');
  const CL = '0199aaaa-bbbb-7ccc-8ddd-eeeeffff0001', K1 = '0199aaaa-bbbb-7ccc-8ddd-eeeeffff0002', K2 = '0199aaaa-bbbb-7ccc-8ddd-eeeeffff0003';
  const day = path.join(dir, 'codex', 'sessions', '2026', '12', '23');
  fs.mkdirSync(subs, { recursive: true }); fs.mkdirSync(day, { recursive: true });
  const add = (f, o) => fs.appendFileSync(f, JSON.stringify(o) + '\n');
  const lead = path.join(proj, LEAD + '.jsonl'), codex = (id) => path.join(day, `rollout-2026-12-23T10-00-00-${id}.jsonl`);
  const user = (text, ago) => ({ type: 'user', timestamp: now(ago), message: { role: 'user', content: text } });
  const tool = (id, name, input) => ({ type: 'assistant', timestamp: now(), message: { content: [{ type: 'tool_use', id, name, input }] } });
  add(lead, user('zerg it', 60e3));
  const helper = (id, ago) => { const f = path.join(subs, `agent-${id}.jsonl`); add(f, { ...user('Do your part', ago), isSidechain: true }); fs.writeFileSync(f.replace('.jsonl', '.meta.json'), JSON.stringify({ description: id, finished: false })); return f; };
  helper('aaaaaaaaaaaaaaaa1', 50e3); helper('aaaaaaaaaaaaaaaa2', 49e3);
  const meta = (id, more) => ({ timestamp: now(40e3), type: 'session_meta', payload: { id, cwd: 'C:\\w', ...more } });
  const prompt = (t, ago) => ({ timestamp: now(ago), type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: t }] } });
  add(codex(CL), meta(CL)); add(codex(CL), prompt('swarm that thing', 60e3));
  for (const [id, name] of [[K1, 'wheels'], [K2, 'boat']]) { add(codex(id), meta(id, { source: { subagent: { thread_spawn: { parent_thread_id: CL, depth: 1, agent_path: '/root/' + name } } } })); add(codex(id), prompt('Go', 30e3)); }

  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js'), '--port', String(port), '--root', path.join(dir, 'claude')], { stdio: 'ignore', env: { ...process.env, AGENT_OFFICE2_CODEX_HOME: path.join(dir, 'codex'), AGENT_OFFICE2_SETTINGS: path.join(dir, 'settings.json'), AGENT_OFFICE2_SESSIONS: path.join(dir, 'sessions') } });
  try {
    const state = async () => { try { return (await (await fetch(`http://127.0.0.1:${port}/api/state`)).json()).agents; } catch { return []; } };
    const until = async (ok, what) => { for (let i = 0; i < 60; i++) { const a = await state(); if (ok(a)) return a; await new Promise((r) => setTimeout(r, 150)); } assert.fail(what + ': ' + JSON.stringify((await state()).map((a) => [a.key, a.status, a.told]))); };
    const is = (a, end) => (a.find((x) => x.key.endsWith(end)) || {}).status;
    const all = await until((a) => a.length === 6 && a.every((x) => x.status === 'working'), 'six at work');

    const { swarmLevel } = await import('../public/logic/swarm.js');
    const s = swarmLevel(all);
    assert.deepEqual([...s.hives], ['s_' + LEAD], 'the chat told to zerg zergs');
    assert.deepEqual([...s.cooking].sort(), ['s_' + LEAD, 's_codex-' + CL].sort(), 'the one told to swarm swarms');
    assert.equal(s.level, 3);

    add(lead, user('fire that agent')); add(lead, tool('t1', 'TaskStop', { task_id: 'aaaaaaaaaaaaaaaa1' }));
    add(lead, { type: 'user', timestamp: now(), message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: '{"message":"Successfully stopped task: aaaaaaaaaaaaaaaa1 (x)","task_id":"aaaaaaaaaaaaaaaa1","task_type":"local_agent"}' }] } });
    add(codex(CL), prompt('fire the boat one')); add(codex(CL), { timestamp: now(), type: 'response_item', payload: { type: 'function_call', name: 'stop_agent', arguments: '{"target":"boat"}', call_id: 'c1' } });
    add(codex(CL), { timestamp: now(), type: 'response_item', payload: { type: 'function_call_output', call_id: 'c1', output: '' } });
    const after = await until((a) => is(a, 'a1') === 'fired' && is(a, K2) === 'fired', 'both fired');
    assert.deepEqual([is(after, 'a2'), is(after, K1), is(after, LEAD), is(after, 's_codex-' + CL)], ['working', 'working', 'working', 'working'], 'nobody else goes');
  } finally {
    srv.kill();
    await new Promise((r) => (srv.exitCode !== null || srv.signalCode ? r() : srv.once('exit', r)));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
