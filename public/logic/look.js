// Names, icons and colours for what an agent is and does.

export const STATUS = {
  working: { label: 'Working', css: '#B97508', floor: 0xf8e6b4 },
  waiting: { label: 'Your turn', css: '#2B62B8', floor: 0xd5e2f4 },
  idle: { label: 'Idle', css: '#77868B', floor: 0xdde4e4 },
  done: { label: 'Done', css: '#24735B', floor: 0xd6ebdf },
  firing: { label: 'Packing up', css: '#A33B2E', floor: 0xefcfc8 }, // fired, but not stopped yet
  fired: { label: 'Fired', css: '#A33B2E', floor: 0xefcfc8 },
};
export const statusOf = (a) => STATUS[a.firing ? 'firing' : a.status] || STATUS.idle;
export const ACTIVITY = {
  testing: ['flask', 'Running tests'],
  terminal: ['terminal', 'In the terminal'],
  editing: ['pencil', 'Writing code'],
  reading: ['book', 'Reading'],
  browsing: ['globe', 'Browsing'],
  screenshot: ['camera', 'Screenshot'],
  delegating: ['people', 'Briefing helpers'],
  planning: ['list', 'Planning'],
  reporting: ['mail', 'Reporting back'],
  thinking: ['thought', 'Thinking'],
  tools: ['wrench', 'Using tools'],
  waiting: ['check', 'Your turn'],
  idle: ['cup', 'On a break'],
  done: ['check', 'Done'],
  firing: ['box', 'Packing up'],
  fired: ['box', 'Fired'],
};
export const activityOf = (a) => ACTIVITY[a.firing ? 'firing' : a.activity] || ACTIVITY.tools;
export const UI_FONT = '"Segoe UI", system-ui, -apple-system, sans-serif';
export const MONO = '"Cascadia Mono", Consolas, ui-monospace, Menlo, monospace';
