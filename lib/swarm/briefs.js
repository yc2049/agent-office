'use strict';
// What a swarm is told. A real swarm is a single lead (Claude Code or Codex) with a brief that tells
// it to hire helpers.

const MAX = 128;
const ZERG = 80; // from here on it is zerging: ten times a swarm of 8
const TOOLS = { claude: 'Claude Code', codex: 'Codex' };

function clean({ task, count, tool }) {
  const t = String(task || '').replace(/\r/g, '').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim().slice(0, 4000);
  const n = Math.round(Number(count));
  if (!t) return { error: 'Write down what the swarm should do first.' };
  if (!(n >= 2 && n <= MAX)) return { error: `A swarm has 2 to ${MAX} helpers.` };
  if (!['claude', 'codex', 'both'].includes(tool)) return { error: 'Pick Claude Code, Codex or both.' };
  return { task: t, count: n, tool, zerg: n >= ZERG };
}

// The brief for one lead. half: this lead's part when Claude and Codex share the work.
function brief({ task, count, zerg }, half) {
  const depts = Math.max(1, Math.min(8, Math.round(count / 6)));
  const other = half ? [`Another lead (${half.other}) works in this folder at the same time. You take ${half.part}. Write your plan to ${half.file} before you start, read theirs (${half.theirs}) and stay out of their files.`] : [];
  if (zerg) return [
    `Zerg this: ${task}`,
    '',
    'Zerging is swarming times ten. You are the main base: you hand out the work and put it together, you do not build.',
    `1. Split the job into about ${depts} departments that don't touch the same files. Say who owns what.`,
    `2. Give each department its own base (a subagent). If your bases can hire helpers of their own, let them. If not, hire for them. Run as many at the same time as you are allowed to, up to ${count} in all. ${count} is a limit, not a goal: nobody gets hired without separate work.`,
    '3. Give everyone a short name, their files, and what "done" means.',
    '4. Keep a board in ZERG.md: who works on what, who is done, who is stuck. Update it after every report, and replace whoever is stuck.',
    '5. When the first wave is done, send a second wave: fresh helpers who built none of it. They only check, each something else, and report what is broken with proof.',
    '6. Fix what they found, test the whole, then report in plain words: what works, what you tested, what is left.',
    ...other,
  ].join('\n');
  return [
    `Swarm this: ${task}`,
    '',
    'You are the lead. Work like this:',
    `1. Split the job into ${depts === 1 ? 'clear parts' : `about ${depts} departments`} that don't touch the same files. Say who owns what.`,
    `2. Hire up to ${count} helpers (subagents) and run them at the same time. ${count} is a limit, not a goal: hire only as many as there is separate work for. If fewer can run at once, work in waves.`,
    '3. Give each helper a short name, its files, and what "done" means.',
    '4. Each helper checks its own work and says what it tested and what it did not.',
    '5. Put the parts together, test the whole, fix what broke, then report in plain words.',
    ...other,
  ].join('\n');
}

function briefsFor(s) {
  if (s.tool !== 'both') return [{ tool: s.tool, text: brief(s) }];
  const a = Math.ceil(s.count / 2), b = Math.max(1, s.count - a);
  const [fa, fb] = ['swarm-plan-claude.md', 'swarm-plan-codex.md'];
  return [
    { tool: 'claude', text: brief({ ...s, count: a }, { other: 'Codex', part: 'the first half of the job: structure, logic and tests', file: fa, theirs: fb }) },
    { tool: 'codex', text: brief({ ...s, count: b }, { other: 'Claude Code', part: 'the second half of the job: looks, content and polish', file: fb, theirs: fa }) },
  ];
}

module.exports = { TOOLS, clean, briefsFor };
