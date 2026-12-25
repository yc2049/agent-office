// Where the camera looks, and how it gets there.

import * as THREE from 'three';
import { fitCamera } from '../logic/fit.js';
import { easeInOut } from '../logic/maths.js';
import { office, cubicles } from '../state.js';
import { $ } from '../ui/page.js';
import { room } from './effects.js';
import { camera, controls, kick, scene } from './stage.js';

const tmpV = new THREE.Vector3();

export function flyTo(pos, target, ms = 750) {
  if (office.reduceMotion) {
    camera.position.copy(pos);
    controls.target.copy(target);
    controls.update();
    office.camTween = null;
    kick();
    return;
  }
  office.camTween = { p0: camera.position.clone(), t0: controls.target.clone(), p1: pos.clone(), t1: target.clone(), start: performance.now(), ms };
  kick();
}

// The part of the window nothing covers: under the top bar, above the legend (and the rehearsal bar) or beside the panel.
export const hudEl = $('.hud'), legendEl = $('.legend'), rehearsalEl = $('#rehearsal');
let legendH = 0;
export function freeRect(peeking) {
  const W = innerWidth, H = innerHeight, top = hudEl.offsetTop + hudEl.offsetHeight;
  if (!peeking) {
    if (!office.selected) legendH = legendEl.offsetHeight || legendH; // it slides away while you peek
    const end = rehearsalEl.classList.contains('open') ? rehearsalEl.offsetTop - 12 : H;
    return { left: 18, right: W - 18, top: top + 8, bottom: Math.min(H - legendH - 30, end) };
  }
  if (W > 760) return { left: 22, right: W - ($('#panel').offsetWidth || Math.min(520, Math.max(380, W * 0.34))) - 40, top: top + 16, bottom: H - 24 };
  return { left: 14, right: W - 14, top: top + 8, bottom: H * 0.42 - 18 };
}
function fitView(points, back, peeking) {
  const { pos, target } = fitCamera({ points, back, rect: freeRect(peeking), w: innerWidth, h: innerHeight, fov: camera.fov, floorY: peeking ? null : 0.6 });
  return [new THREE.Vector3(...pos), new THREE.Vector3(...target)];
}

function overviewPose() {
  const [p, t] = fitView(room.corners(), [0, 0.78, 0.62], false);
  // the haze starts behind the office, however big it is
  scene.fog.near = p.distanceTo(t) * 1.6 + 20;
  scene.fog.far = scene.fog.near + 90;
  return [p, t];
}

// Starts a camera move unless one to (nearly) the same place is already done or under way.
export function flyIfChanged(p, t, ms) {
  const endP = office.camTween ? office.camTween.p1 : camera.position;
  const endT = office.camTween ? office.camTween.t1 : controls.target;
  if (endP.distanceTo(p) < 0.01 && endT.distanceTo(t) < 0.01) return;
  flyTo(p, t, ms);
}

export function flyOverview(force) {
  if (force) office.userMoved = false;
  office.mode = 'overview';
  const [p, t] = overviewPose();
  flyIfChanged(p, t, force ? 750 : 600);
}

// Its whole screen, as big as the free space allows, with the worker at the desk in front of it.
export function peekPose(cub) {
  return fitView(cub.peekPoints(), cub.role === 'advisor' ? [-0.62, 1.4, -1.36] : [-0.3, 0.36, 0.95], true);
}

// Looking at the worker itself, wherever it is (while you bonk or fire it): room for what it says too.
function workerPose(cub) {
  const at = cub.carrier.getWorldPosition(new THREE.Vector3()), pts = [];
  for (const x of [-1.5, 1.5]) for (const y of [0, 1.95]) pts.push([at.x + x, cub.lift + y, at.z]);
  return fitView(pts, [-1.3, 1.5, 3.7], true);
}
let viewUntil = 0; // then back to its screen
const followed = new THREE.Vector3();
export const selectedPose = () => (office.peekView === 'worker' ? workerPose : peekPose)(cubicles.get(office.selected));

export function lookAtWorker(cub, seconds) {
  viewUntil = performance.now() + seconds * 1000;
  setTimeout(kick, seconds * 1000 + 40);
  if (office.peekView === 'worker' && !office.userMoved) return;
  office.peekView = 'worker';
  office.userMoved = false;
  cub.carrier.getWorldPosition(followed);
  const [p, t] = workerPose(cub);
  flyTo(p, t, 450);
}

// The camera walks along with the worker it is looking at, then returns to its screen.
export function followWorker(now) {
  const cub = office.selected && office.peekView === 'worker' ? cubicles.get(office.selected) : null;
  if (!cub) return false;
  if (cub.where !== 'gone') {
    const p = cub.carrier.getWorldPosition(tmpV);
    const dx = p.x - followed.x, dz = p.z - followed.z;
    if ((dx || dz) && !office.userMoved) {
      for (const v of office.camTween ? [office.camTween.p0, office.camTween.p1, office.camTween.t0, office.camTween.t1, camera.position, controls.target] : [camera.position, controls.target]) { v.x += dx; v.z += dz; }
      controls.update();
    }
    followed.copy(p);
  }
  if (now > viewUntil && !cub.agent.firing && cub.agent.status !== 'fired') {
    office.peekView = 'screen';
    if (!office.userMoved) { const [p, t] = peekPose(cub); flyTo(p, t, 700); }
    return true;
  }
  return false;
}

export function updateCamera(now) {
  if (!office.camTween) return false;
  const k = Math.min(1, (now - office.camTween.start) / office.camTween.ms);
  const e = easeInOut(k);
  camera.position.lerpVectors(office.camTween.p0, office.camTween.p1, e);
  controls.target.lerpVectors(office.camTween.t0, office.camTween.t1, e);
  controls.update();
  if (k >= 1) office.camTween = null;
  return true;
}

controls.addEventListener('start', () => { office.camTween = null; office.userMoved = true; kick(); });
controls.addEventListener('change', () => kick());

// After a resize the camera is simply in the right place, without easing.
export function snapView() {
  office.camTween = null;
  if (office.userMoved) return;
  const pose = office.selected && cubicles.get(office.selected) ? selectedPose() : office.mode === 'overview' ? overviewPose() : null;
  if (!pose) return;
  camera.position.copy(pose[0]);
  controls.target.copy(pose[1]);
  controls.update();
}
