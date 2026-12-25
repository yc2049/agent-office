// Short descriptions of an agent, for the tooltip and the panel.

import { ROLE, capOf } from '../logic/roles.js';

export const testText = (r) => (r.ok ? `${r.pass} test${r.pass === 1 ? '' : 's'} passed` : r.fail ? `${r.fail} test${r.fail === 1 ? '' : 's'} failed${r.pass ? `, ${r.pass} passed` : ''}` : 'Tests failed');

export function roleLine(role, a) {
  if (role === 'lead') return ['Lead', a.model].filter(Boolean).join(' · ');
  const bits = [ROLE[role].name, a.agentType, a.model];
  if (role === 'helper' && a.model) bits.push(capOf(a.model).name + ' cap');
  return bits.filter(Boolean).join(' · ');
}

export function whereText(c) {
  if (c.dest === 'out') return c.where === 'gone' ? 'Left the office' : 'On its way out';
  if (c.dest === 'lounge') return c.onBreak ? 'On a break in the lounge' : 'Heading to the lounge';
  if (c.where === 'walk') return 'Walking back to its desk';
  return '';
}

export const ago = (ms) => {
  const m = Math.floor(ms / 60e3);
  if (m < 1) return 'less than a minute';
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return h < 24 ? `${h} h${m % 60 && h < 10 ? ` ${m % 60} min` : ''}` : `${Math.floor(h / 24)} day${h < 48 ? '' : 's'}`;
};
