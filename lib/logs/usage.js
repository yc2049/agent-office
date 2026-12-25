'use strict';
// How many tokens an agent uses, and what they would cost at API list prices.
// Read from the numbers already in the logs: this asks nobody anything and uses no tokens.
// On a subscription you don't pay these amounts; they only show how fast a swarm eats.

// USD per million tokens: [input, 5-minute cache write, 1-hour cache write, cache read, output]
// from https://platform.claude.com/docs/en/about-claude/pricing on 2026-12-23
const PRICES_ON = '2026-12-23';
const PRICES = [
  [/fable-5-2/, [8, 10, 16, 0.2, 40]],
  [/fable-5-1/, [10, 12.5, 20, 0.25, 50]],
  [/fable-5(?!-\d(?!\d))/, [10, 12.5, 20, 1, 50]],
  [/opus-5-[56]/, [4, 5, 8, 0.2, 20]],
  [/opus-(5(?!-\d(?!\d))|4-[5-8])/, [5, 6.25, 10, 0.5, 25]],
  [/sonnet-5-[56]/, [2, 2.5, 4, 0.1, 10]],
  [/sonnet-5(?!-\d(?!\d))/, [2, 2.5, 4, 0.2, 10]],
  [/sonnet-4/, [3, 3.75, 6, 0.3, 15]],
  [/haiku-5-5/, [0.1, 0.125, 0.2, 0.01, 0.5], [0.5, 0.625, 1, 0.05, 2.5]], // the second row: prompts over 100,000 tokens
  [/haiku-4-5/, [1, 1.25, 2, 0.1, 5]],
];

// The parts of one message's `usage` record that are paid for.
function partsOf(u) {
  const write = Number(u.cache_creation_input_tokens) || 0;
  const hour = Math.min(write, Number(u.cache_creation && u.cache_creation.ephemeral_1h_input_tokens) || 0);
  return [Number(u.input_tokens) || 0, write - hour, hour, Number(u.cache_read_input_tokens) || 0, Number(u.output_tokens) || 0];
}

// Dollars for those parts, or null for a model whose price isn't known here.
function costOf(model, parts) {
  const row = PRICES.find(([re]) => re.test(String(model || '')));
  if (!row) return null;
  const prompt = parts[0] + parts[1] + parts[2] + parts[3];
  const p = row[2] && prompt > 100e3 ? row[2] : row[1];
  return parts.reduce((sum, n, i) => sum + n * p[i], 0) / 1e6;
}

const KEEP_MIN = 10;

class Usage {
  constructor() {
    this.tokens = 0;
    this.cost = 0; // dollars, of the messages with a known price
    this.unpriced = 0; // tokens without one
    this.lastId = null;
    this.last = null; // what the message being written has counted so far
    this.minutes = new Map(); // minute -> [tokens, dollars]
  }

  // A message is logged once per block, each time with its usage so far: count only what is new.
  message(id, model, u, ts) {
    const parts = partsOf(u);
    const now = { tokens: parts.reduce((a, b) => a + b, 0), cost: costOf(model, parts) };
    const was = id && id === this.lastId ? this.last : { tokens: 0, cost: 0 };
    this.lastId = id;
    this.last = now;
    this.add(now.tokens - was.tokens, now.cost === null ? null : now.cost - (was.cost || 0), ts);
  }

  add(tokens, cost, ts) {
    if (!tokens && !cost) return;
    this.tokens += tokens;
    if (cost === null) this.unpriced += tokens; else this.cost += cost;
    if (!ts) return;
    const m = Math.floor(ts / 60e3);
    const b = this.minutes.get(m) || [0, 0];
    b[0] += tokens;
    b[1] += cost || 0;
    this.minutes.set(m, b);
    if (this.minutes.size > KEEP_MIN * 3) for (const k of this.minutes.keys()) if (k < m - KEEP_MIN) this.minutes.delete(k);
  }

  // Tokens and dollars over the last few minutes.
  recent(now, minutes = 5) {
    const from = Math.floor(now / 60e3) - minutes;
    let tokens = 0, cost = 0;
    for (const [m, b] of this.minutes) if (m > from) { tokens += b[0]; cost += b[1]; }
    return { tokens, cost };
  }
}

module.exports = { Usage, costOf, partsOf, PRICES_ON };
