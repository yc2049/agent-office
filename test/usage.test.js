const test = require('node:test');
const assert = require('node:assert');
const { Usage, costOf, partsOf } = require('../lib/logs/usage');
const { AgentLog } = require('../lib/logs/transcript');

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test('prices the worked example of the price page', () => {
  // 10,000 fresh input + 40,000 cache reads + 15,000 output on Opus 5.6
  near(costOf('claude-opus-5-6', partsOf({ input_tokens: 10000, cache_read_input_tokens: 40000, output_tokens: 15000 })), 0.348);
});

test('each model finds its own price', () => {
  const inp = (m) => costOf(m, [1e6, 0, 0, 0, 0]);
  assert.deepEqual(['claude-opus-5-5', 'claude-opus-5', 'claude-opus-5-20260601', 'claude-opus-4-8', 'claude-sonnet-5-6', 'claude-sonnet-5', 'claude-sonnet-4-6', 'claude-fable-5-2', 'claude-fable-5-1', 'claude-fable-5', 'claude-haiku-4-5-20251001'].map(inp), [4, 5, 5, 5, 2, 2, 3, 8, 10, 10, 1]);
  assert.equal(inp('gpt-something'), null);
  assert.equal(inp('claude-opus-4-1'), null); // 4 and 4.1 had another price: better none than a wrong one
});

test('a long prompt costs more on Haiku 5.5, and hour-long cache writes cost more', () => {
  near(costOf('claude-haiku-5-5', [100e3, 0, 0, 0, 0]), 0.01);
  near(costOf('claude-haiku-5-5', [0, 0, 0, 200e3, 0]), 0.01);
  assert.deepEqual(partsOf({ input_tokens: 1, cache_creation_input_tokens: 10, cache_creation: { ephemeral_1h_input_tokens: 4 }, output_tokens: 2 }), [1, 6, 4, 0, 2]);
});

test('a message logged in several blocks counts once', () => {
  const log = new AgentLog();
  const rec = (id, out) => log.feed({ type: 'assistant', timestamp: '2026-12-23T10:00:00Z', message: { id, model: 'claude-opus-5-6', usage: { input_tokens: 100, output_tokens: out }, content: [{ type: 'text', text: 'hi' }] } });
  rec('m1', 10); rec('m1', 10); rec('m1', 50); rec('m2', 5);
  assert.equal(log.usage.tokens, 150 + 105);
  near(log.usage.cost, (200 * 4 + 55 * 20) / 1e6);
});

test('the meter only looks at the last minutes', () => {
  const u = new Usage();
  const now = Date.parse('2026-12-23T10:30:00Z');
  for (let i = 0; i < 60; i++) u.add(100, 0.01, now - i * 60e3);
  assert.equal(u.recent(now).tokens, 500);
  near(u.recent(now).cost, 0.05);
  assert.equal(u.tokens, 6000);
});
