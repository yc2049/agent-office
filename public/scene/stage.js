// The 3D stage: renderer, camera, lights, floor, and the loop that draws only while something moves.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { office } from '../state.js';
import { $ } from '../ui/page.js';

const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
motionQuery.addEventListener('change', (e) => { office.reduceMotion = e.matches; kick(); });

export const canvas = $('#scene');
export const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'low-power' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false;

export const scene = new THREE.Scene();
scene.background = new THREE.Color(0xe2ebe9);
scene.fog = new THREE.Fog(0xe2ebe9, 60, 140);

export const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 400);
camera.position.set(6, 14, 18);
export const controls = new OrbitControls(camera, canvas);
controls.enableDamping = false; // damping is per-frame; keep motion refresh-rate independent
controls.maxPolarAngle = Math.PI * 0.46;
controls.minDistance = 0.6;
controls.maxDistance = 160; // far enough for a big office in a narrow window
controls.zoomToCursor = true;
// like a map: left-drag slides the office around, right-drag turns it, scroll zooms
controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
controls.screenSpacePanning = false; // slide along the floor, not up into the sky

export const hemi = new THREE.HemisphereLight(0xffffff, 0xbfcfca, 1.7);
scene.add(hemi);
export const sun = new THREE.DirectionalLight(0xfff7ec, 1.9);
sun.position.set(14, 26, 18);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: 0xbccbc7, roughness: 1 }));
floor.position.y = -0.01;
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);
office.reduceMotion = motionQuery.matches;

// ---- drawing: only while something moves

let running = false;
let lastT = 0;
let idleSince = 0;
let shadowsDirty = true;
let moveOn = () => false;
export const perf = { frames: 0, worst: 0, sum: 0, reset() { this.frames = 0; this.worst = 0; this.sum = 0; } };

export const shadowsChanged = () => { shadowsDirty = true; };
// What to move before each picture: fn(now, seconds since the last one), true while something still moves.
export const onFrame = (fn) => { moveOn = fn; };

export function kick() {
  idleSince = performance.now();
  if (running) return;
  running = true;
  lastT = performance.now();
  requestAnimationFrame(frame);
}

function frame(now) {
  const rawDt = (now - lastT) / 1000;
  const dt = Math.max(0, Math.min(0.1, rawDt));
  lastT = now;
  const busy = moveOn(now, dt);
  if (shadowsDirty) { renderer.shadowMap.needsUpdate = true; shadowsDirty = false; }
  renderer.render(scene, camera);
  if (perf.frames++ > 0) { perf.sum += rawDt * 1000; perf.worst = Math.max(perf.worst, rawDt * 1000); }
  if (busy) idleSince = now;
  if (now - idleSince > 400) { running = false; return; }
  requestAnimationFrame(frame);
}
