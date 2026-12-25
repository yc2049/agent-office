// Petting the cat, pizza for everyone, and "Back to work!". Nothing reaches the real agents.

import * as THREE from 'three';
import { PARTY, BACK_TO_WORK } from '../logic/lines.js';
import { floaters, sounds, confetti } from '../scene/effects.js';
import { lounge } from '../scene/lounge.js';
import { kick } from '../scene/stage.js';
import { cubicles, office } from '../state.js';
import { $ } from './page.js';
import { showOffice, closePanel } from './panel.js';

export function petCat() {
  const n = (Number(localStorage.getItem('agentOffice2.pets')) || 0) + 1;
  localStorage.setItem('agentOffice2.pets', String(n));
  lounge.cat.pet();
  const p = lounge.cat.root.getWorldPosition(new THREE.Vector3());
  p.y += 0.5;
  floaters.send('heart', p, 3);
  sounds.play(n % 5 === 0 ? 'meow' : 'purr', 0.6);
}

// Pizza for everyone: nothing reaches the real agents, they keep working.
const PARTY_S = 8;
const partyBtn = $('#party');
export function party() {
  if (partyBtn.disabled) return;
  partyBtn.disabled = true;
  showOffice();
  lounge.pizzaUntil = performance.now() + 60e3;
  setTimeout(kick, 60.1e3);
  sounds.play('party');
  const all = [...cubicles.values()].filter((c) => !c.leaving && c.dest !== 'out');
  const now = performance.now() / 1000;
  for (const c of all) c.cheerUntil = now + PARTY_S * (0.7 + Math.random() * 0.3);
  const talkers = all.slice().sort(() => Math.random() - 0.5).slice(0, 5);
  talkers.forEach((c, i) => setTimeout(() => { if (cubicles.get(c.key) === c && c.dest !== 'out') c.say(PARTY[i % PARTY.length], null, true); }, 300 + i * 900));
  const rain = () => {
    const c = all[Math.floor(Math.random() * all.length)];
    const p = c ? c.carrier.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(lounge.target.x, 0, lounge.target.z);
    p.y = 1.6;
    confetti.burst(p, 34, 1.25);
  };
  rain();
  const timer = setInterval(rain, 420);
  setTimeout(() => { clearInterval(timer); partyBtn.disabled = false; kick(); }, PARTY_S * 1000);
  kick();
}
partyBtn.addEventListener('click', party);

// "Back to work!": everyone on a break jumps up. Nothing reaches the real agents.
const hornBtn = $('#horn');
hornBtn.addEventListener('click', () => {
  hornBtn.disabled = true;
  setTimeout(() => { hornBtn.disabled = false; }, 4000);
  if (office.selected) closePanel();
  sounds.play('horn');
  const now = performance.now() / 1000;
  const lazy = [...cubicles.values()].filter((c) => !c.leaving && c.dest !== 'out' && c.agent.status !== 'working');
  for (const c of lazy) c.rushUntil = now + 4 + Math.random() * 1.5;
  lazy.sort(() => Math.random() - 0.5).slice(0, 4).forEach((c, i) => setTimeout(() => { if (cubicles.get(c.key) === c && c.dest !== 'out') c.say(BACK_TO_WORK[i % BACK_TO_WORK.length], null, true); }, 150 + i * 500));
  if (!lazy.length) for (const c of [...cubicles.values()].slice(0, 1)) c.say('We ARE working, boss!', null, true);
  setTimeout(kick, 5600);
  kick();
});
