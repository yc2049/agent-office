// The mouse: what is under it, its tooltip, and clicks.

import * as THREE from 'three';
import { activityOf } from '../logic/look.js';
import { lounge } from '../scene/lounge.js';
import { canvas, camera, kick } from '../scene/stage.js';
import { cubicles, office, on } from '../state.js';
import { roleLine, whereText, testText } from './about.js';
import { $ } from './page.js';
import { openPanel } from './panel.js';
import { petCat } from './party.js';

const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
let downAt = null;
const tip = $('#tip');

function pick(ev) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hits = [];
  for (const c of cubicles.values()) if (!c.leaving) { hits.push(c.hit); if (c.where !== 'gone') hits.push(c.carrierHit); }
  hits.push(lounge.cat.hit);
  const hit = ray.intersectObjects(hits, false)[0];
  return hit ? hit.object.userData.cubicle || hit.object.userData.cat : null;
}

export function setHover(c, ev) {
  if (office.hovered !== c) {
    if (office.hovered) office.hovered.hover = false;
    office.hovered = c;
    if (c) c.hover = true;
    canvas.classList.toggle('pointer', !!c);
    kick();
  }
  if (!c || !ev) { tip.hidden = true; return; }
  if (c === lounge.cat) {
    const n = Number(localStorage.getItem('agentOffice2.pets')) || 0;
    tip.innerHTML = `<b>Semicolon, the office cat</b><div class="s">${n ? `Petted ${n} time${n === 1 ? '' : 's'}` : 'Click to pet'}</div>`;
    placeTip(ev);
    return;
  }
  const a = c.agent;
  const label = activityOf(a)[1];
  tip.innerHTML = '';
  const b = document.createElement('b');
  b.textContent = a.title;
  const s1 = document.createElement('div');
  s1.className = 's';
  s1.textContent = roleLine(c.role, a);
  const s2 = document.createElement('div');
  s2.textContent = `${label}${a.current && a.current.summary ? ': ' + a.current.summary.slice(0, 90) : ''}`;
  tip.append(b, s1, s2);
  const where = whereText(c);
  if (where) {
    const s3 = document.createElement('div');
    s3.className = 's';
    s3.textContent = where;
    tip.append(s3);
  }
  if (a.tests) {
    const s4 = document.createElement('div');
    s4.className = 's';
    s4.textContent = testText(a.tests);
    tip.append(s4);
  }
  placeTip(ev);
}

function placeTip(ev) {
  tip.hidden = false;
  const tw = tip.offsetWidth, th = tip.offsetHeight;
  const x = Math.min(ev.clientX + 14, innerWidth - tw - 8);
  const y = Math.min(ev.clientY + 16, innerHeight - th - 8);
  tip.style.transform = `translate(${x}px, ${y}px)`;
}

canvas.addEventListener('pointermove', (ev) => {
  if (ev.buttons) { setHover(null); return; }
  setHover(pick(ev), ev);
});
canvas.addEventListener('pointerleave', () => setHover(null));
canvas.addEventListener('pointerdown', (ev) => { downAt = [ev.clientX, ev.clientY]; });
canvas.addEventListener('pointerup', (ev) => {
  if (!downAt) return;
  const moved = Math.hypot(ev.clientX - downAt[0], ev.clientY - downAt[1]);
  downAt = null;
  if (moved > 5) return;
  const c = pick(ev);
  if (c === lounge.cat) petCat();
  else if (c) openPanel(c.key);
});

on('peek', () => setHover(null));
