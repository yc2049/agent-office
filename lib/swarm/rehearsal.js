'use strict';
// A rehearsal is a swarm only for show: made-up agents, no tokens.

const { TOOLS } = require('./briefs');

const DEPTS = ['Cars', 'Island', 'Graphics', 'Gameplay', 'Sound', 'Menus', 'Testing', 'Weather'];
const JOBS = ['Round the corners', 'Paint the wheels', 'Count the trees', 'Tune the jump', 'Shine the water', 'Move the sun', 'Name the shops', 'Fix the bridge', 'Sort the crates', 'Test the brakes'];
const MODELS = { claude: ['Opus 5.6', 'Sonnet 5.6', 'Haiku 5.5'], codex: ['GPT-6.3 Astra'] };
const STEPS = [
  ['editing', 'Edit', 'src/world/road.js', 'Saved.'],
  ['testing', 'Bash', 'npm test', '# pass 24\n# fail 0'],
  ['reading', 'Read', 'docs/map.md', 'The island has two bridges and one volcano.'],
  ['terminal', 'Bash', 'node build.js', 'Built in 1.2 s'],
  ['thinking', 'Plan', 'one part at a time', 'Next: the corner by the harbour.'],
];
const LASTS_MS = 75e3;

class Rehearsal {
  constructor() { this.agents = []; this.until = 0; }

  start({ count, tool, zerg }, now) {
    this.stop();
    this.until = now + LASTS_MS;
    this.seed = now;
    const leads = tool === 'both' ? ['claude', 'codex'] : [tool];
    const share = [Math.ceil(count / leads.length), Math.floor(count / leads.length)];
    let n = 0;
    leads.forEach((kind, li) => {
      const key = `r_${now}_${li}`;
      this.agents.push({ key, kind: 'session', tool: kind, parent: null, n: n++, bornAt: now, title: `Rehearsal: ${TOOLS[kind]} ${zerg ? 'zerg' : 'swarm'}`, model: MODELS[kind][0], zerg });
      for (let i = 0; i < share[li]; i++) {
        this.agents.push({ key: `${key}_${i}`, kind: 'sub', tool: kind, parent: key, n: n++, bornAt: zerg ? now + (i < 8 / leads.length ? 1200 : 4200) + i * 12 : now + 600 + i * Math.min(140, 7000 / count), title: `${DEPTS[i % DEPTS.length]}: ${JOBS[(i * 7 + li) % JOBS.length].toLowerCase()}`, model: MODELS[kind][i % MODELS[kind].length] });
      }
    });
  }

  stop() { this.agents = []; this.until = 0; }
  get on() { return this.agents.length > 0; }
  find(key) { return this.agents.find((a) => a.key === key); }

  fire(key, now) {
    const a = this.find(key);
    if (!a) return false;
    for (const o of this.agents) if (o === a || o.parent === key) o.firedAt = o.firedAt || now;
    return true;
  }

  // The agents as the page wants them, at this moment.
  state(now, leaveMs) {
    if (now > this.until) this.stop();
    return this.agents.filter((a) => now >= a.bornAt && !(a.firedAt && now - a.firedAt > leaveMs)).map((a) => {
      const age = now - a.bornAt;
      const step = Math.floor((age + a.n * 977) / 4000);
      const over = a.kind === 'sub' && now > this.until - 9000 - (a.n % 10) * 1500;
      const status = a.firedAt ? 'fired' : over ? 'done' : 'working';
      const at = (k) => STEPS[(k * 3 + a.n) % STEPS.length];
      const [act, name, summary] = a.kind === 'session' ? ['delegating', 'Agent', 'handing out the work'] : at(step);
      const lines = [];
      for (let k = Math.max(0, step - 5); k <= step; k++) { const [ac, nm, sm, out] = at(k); lines.push({ i: k * 2, k: 'tool', name: nm, act: ac, t: sm, ts: now }); if (k < step) lines.push({ i: k * 2 + 1, k: 'out', t: out, ts: now }); }
      return {
        key: a.key, kind: a.kind, tool: a.tool, parent: a.parent, title: a.title, project: 'just for show', rehearsal: true, zerg: !!a.zerg,
        agentType: a.kind === 'sub' ? 'rehearsal' : 'lead', model: a.model, status, firing: false,
        activity: status === 'working' ? act : status, current: status === 'working' ? { name, summary, activity: act } : null,
        task: 'A rehearsal: this agent is made up and uses no tokens.', firstTs: a.bornAt, lastActive: now - (now % 1000), tools: step, today: 0, tests: null,
        usage: { tokens: 0, cost: 0, unpriced: false, tokens5: 0, cost5: 0 }, rev: step, shot: 0, shotTs: 0, lines,
      };
    });
  }
}

module.exports = { Rehearsal };
