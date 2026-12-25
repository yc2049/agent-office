// What the agents cost, per minute and per chat. Plain functions.

export const money = (v) => (v >= 100 ? '$' + Math.round(v).toLocaleString('en-US') : '$' + v.toFixed(2));
export const tokensText = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n));

// What the last five minutes cost, in total and per chat (a helper counts for its lead).
export function burn(agents) {
  const chats = new Map();
  let cost = 0, tokens = 0, unpriced = 0;
  const byKey = new Map(agents.map((a) => [a.key, a]));
  for (const a of agents) {
    const u = a.usage;
    if (!u || !u.tokens5) continue;
    cost += u.cost5; tokens += u.tokens5;
    if (a.tool === 'codex') unpriced += u.tokens5;
    const lead = byKey.get(a.parent) || a;
    const c = chats.get(lead.key) || { key: lead.key, title: lead.title, tool: lead.tool, cost: 0, tokens: 0 };
    c.cost += u.cost5; c.tokens += u.tokens5;
    chats.set(lead.key, c);
  }
  return { perMin: cost / 5, cost, tokens, unpriced, chats: [...chats.values()].sort((a, b) => b.cost - a.cost || b.tokens - a.tokens) };
}
