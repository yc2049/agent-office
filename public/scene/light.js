// Day and night.

import * as THREE from 'three';
import { damp } from '../logic/maths.js';
import { office, pods } from '../state.js';
import { setIcon } from '../ui/icons.js';
import { $ } from '../ui/page.js';
import { room } from './effects.js';
import { inkColor, glowMat } from './parts.js';
import { nightAt } from './room.js';
import { hemi, sun, scene, kick } from './stage.js';

const LIGHTS = { auto: ['half', 'Light: follows the time of day'], day: ['sun', 'Light: always day'], night: ['moon', 'Light: always night'] };
let lightMode = localStorage.getItem('agentOffice2.light');
if (!LIGHTS[lightMode]) lightMode = 'auto';
const nightGoal = () => { const d = new Date(); return lightMode === 'auto' ? nightAt(d.getHours() + d.getMinutes() / 60) : lightMode === 'night' ? 1 : 0; };
const DAY = { sky: new THREE.Color(0xe2ebe9), hemi: new THREE.Color(0xffffff), sun: new THREE.Color(0xfff7ec), ink: new THREE.Color(0x24404a) };
const NIGHT = { sky: new THREE.Color(0x2b3048), hemi: new THREE.Color(0xb8c2ee), sun: new THREE.Color(0xbcc6ee), ink: new THREE.Color(0xe4eef0) };
let skyDrawn = -1;
function setNight(n) {
  office.night = n;
  hemi.intensity = 1.7 - 0.75 * n;
  hemi.color.lerpColors(DAY.hemi, NIGHT.hemi, n);
  sun.intensity = 1.9 - 1.3 * n;
  sun.color.lerpColors(DAY.sun, NIGHT.sun, n);
  scene.background.lerpColors(DAY.sky, NIGHT.sky, n);
  scene.fog.color.copy(scene.background);
  inkColor.lerpColors(DAY.ink, NIGHT.ink, n);
  for (const p of pods.values()) p.labelMesh.material.color.copy(inkColor);
  glowMat.opacity = 0.55 * n;
  glowMat.visible = n > 0.02;
  if (Math.abs(n - skyDrawn) > 0.04 || ((n === 0 || n === 1) && n !== skyDrawn)) { skyDrawn = n; room.drawSky(n); }
}
export function tickLight(dt) {
  const goal = nightGoal();
  if (office.night === goal) return false;
  setNight(office.night < 0 || office.reduceMotion || Math.abs(office.night - goal) < 0.004 ? goal : damp(office.night, goal, 5, dt));
  return true;
}
const lightBtn = $('#light-mode');
function showLight() { setIcon(lightBtn, LIGHTS[lightMode][0]); lightBtn.title = LIGHTS[lightMode][1]; lightBtn.setAttribute('aria-label', LIGHTS[lightMode][1]); }
lightBtn.addEventListener('click', () => {
  // the first click always changes something: from auto to the opposite of what it looks like now
  lightMode = lightMode === 'auto' ? (nightGoal() > 0.5 ? 'day' : 'night') : 'auto';
  localStorage.setItem('agentOffice2.light', lightMode);
  showLight();
  kick();
});
showLight();
setInterval(() => { if (office.night !== nightGoal()) kick(); }, 60e3);

export function setLight(m) { lightMode = m; showLight(); kick(); }
