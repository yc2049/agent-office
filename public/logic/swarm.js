// When is a crew a swarm, a mega swarm or a zerg? Plain functions.

export const TOOL = { claude: 'Claude Code', codex: 'Codex', both: 'Claude Code and Codex' };

// ---- plain functions (tested in Node) ------------------------------------------------

export const SWARM_AT = 8, MEGA_AT = 25, ZERG_AT = 80;
const WORDS = { swarm: 1, mega: 2, zerg: 3 };

// Every crew at work: lead -> { count, level, told }. The level is 0 (no swarm), 1 (swarm), 2 (mega swarm)
// or 3 (zerg): by its size, or because you said the word in that chat and two helpers were hired since.
// `was`: lead -> the level you called for before; it holds for as long as anyone in that crew works.
export function crews(agents, was = new Map()) {
  const by = new Map(), leads = new Map(agents.filter((a) => !a.parent).map((a) => [a.key, a]));
  for (const a of agents) {
    if (!a.parent) continue;
    if (!by.has(a.parent)) by.set(a.parent, { count: 0, level: 0, told: 0, hired: 0, busy: 0 });
    const c = by.get(a.parent), order = (leads.get(a.parent) || {}).told;
    if (a.status === 'working') c.count++;
    if (order && a.firstTs >= order.at - 2000 && (!order.until || a.firstTs < order.until)) { c.hired++; if (a.status === 'working') c.busy++; }
  }
  for (const [key, c] of by) {
    const lead = leads.get(key) || {};
    if (!c.count || lead.status === 'fired' || lead.firing) { if (!c.count) by.delete(key); continue; }
    c.told = lead.zerg ? 3 : Math.max(was.get(key) || 0, c.busy && c.hired >= 2 ? WORDS[lead.told.word] || 0 : 0);
    c.level = Math.max(c.told, c.count >= ZERG_AT ? 3 : c.count >= MEGA_AT ? 2 : c.count >= SWARM_AT ? 1 : 0);
  }
  return by;
}
export function swarmLevel(agents, was) {
  const all = crews(agents, was);
  let top = { level: 0, count: 0, told: 0 }, key = null;
  for (const [k, c] of all) if (c.level > top.level || (c.level === top.level && c.count > top.count)) { top = c; key = k; }
  const at = (n) => [...all].filter(([, c]) => c.level >= n).map(([k]) => k);
  // a made-up lead zergs from the start, before its helpers are in
  const zerging = agents.filter((a) => a.zerg && a.status !== 'fired' && !a.firing).map((a) => a.key);
  return { crews: all, level: top.level, count: top.count, told: top.told, key, cooking: new Set(at(1)), hives: new Set([...at(3), ...zerging]), was: new Map([...all].filter(([, c]) => c.told).map(([k, c]) => [k, c.told])) };
}

// One siren per chat. shout({ level, count, told }) is called when a swarm gets going.
export class Siren {
  constructor(shout) { this.shout = shout; }
  // Returns the leads whose crews are cooking, and those that are zerging.
  set(agents) {
    const s = swarmLevel(agents, this.was);
    this.was = s.was;
    // one siren for each chat's swarm: it counts as over only once it has clearly shrunk
    const levels = new Map();
    let news = null;
    for (const [key, c] of s.crews) {
      const before = (this.levels && this.levels.get(key)) || 0;
      let kept = 0;
      [SWARM_AT, MEGA_AT, ZERG_AT].forEach((at, i) => { if (before > i && c.count >= at * 0.6) kept = i + 1; });
      if (c.level > before && (!news || c.level > news.level)) news = c;
      if (Math.max(c.level, kept)) levels.set(key, Math.max(c.level, kept));
    }
    if (this.levels && news) this.shout(news); // not for what was going on when the page opened
    this.levels = levels;
    return s;
  }
}
