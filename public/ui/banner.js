// The siren when a swarm gets going.

import { Siren, SWARM_AT } from '../logic/swarm.js';
import { sounds } from '../scene/effects.js';
import { icon } from './icons.js';
import { $, el } from './page.js';

let off;
function shout({ level, count, told }) {
  const box = $('#banner');
  box.replaceChildren(icon(level === 3 ? 'zerg' : 'swarm', 24), el('b', { textContent: ['', 'Swarm', 'Mega swarm', 'Zerg rush'][level] }), `${count} helper${count === 1 ? '' : 's'} ${told && count < SWARM_AT ? 'and counting' : 'at work'}`);
  box.classList.toggle('mega', level >= 2);
  box.classList.toggle('zerg', level === 3);
  box.classList.add('open');
  sounds.play(level === 3 ? 'zerg' : 'swarm', 4);
  clearTimeout(off);
  off = setTimeout(() => box.classList.remove('open'), 3600);
}
export const banner = new Siren(shout);
