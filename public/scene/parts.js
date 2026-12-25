// Shared materials and shapes. Everything that repeats is made once.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function carpetTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#cfdcd8';
  g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(30,60,60,0.06)';
    g.fillRect(Math.random() * 128, Math.random() * 128, 1.5, 1.5);
  }
  g.strokeStyle = 'rgba(30,60,60,0.10)';
  g.lineWidth = 2;
  g.strokeRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export const std = (color, roughness = 0.85, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
export const MAT = {
  wall: std(0xdbe5e4, 0.95),
  trimLead: std(0xf2bd3b, 0.6),
  trimSub: std(0x7d8fa6, 0.6),
  advisor: std(0x8c6bb8, 0.6),
  gear: std(0x2b2a28, 0.5),
  accent: std(0xf2bd3b, 0.6),
  board: std(0xfbfaf7, 0.6),
  boardFrame: std(0x9a958d, 0.6),
  orgBlue: std(0x3f6fb5, 0.6),
  orgPurple: std(0x7a5bb5, 0.6),
  orgGreen: std(0x2e8b6e, 0.6),
  desk: std(0xe0c49b, 0.65),
  deskSide: std(0xc4a67c, 0.7),
  dark: std(0x2a2b30, 0.45),
  keys: std(0x3b3c42, 0.6),
  stool: std(0x56575d, 0.5),
  warmShell: std(0xe07f52, 0.6),
  warmTread: std(0x5a3426, 0.8),
  warmVisor: std(0x33201a, 0.35),
  warmTrim: std(0xffe9cf, 0.6),
  warmEye: new THREE.MeshBasicMaterial({ color: 0xfff0d6 }),
  trimCodex: std(0x1f9c8b, 0.6),
  shell: std(0x3a4753, 0.55),
  tread: std(0x20272d, 0.8),
  visor: std(0x12181d, 0.35),
  botEye: new THREE.MeshBasicMaterial({ color: 0x5ff0d5 }),
  eye: std(0x1d1916, 0.4),
  pot: std(0xf3f1ec, 0.7),
  leaf: std(0x5f9a58, 0.9, { flatShading: true }),
  box: std(0xc39a63, 0.9),
  tape: std(0xe4cfa4, 0.8),
  foamRed: std(0xd8402f, 0.7),
  foamYellow: std(0xf2c335, 0.7),
  sweat: std(0x6fc3f0, 0.3),
  paper: std(0xf7f3ea, 0.9),
  noteYellow: std(0xf6dc6b, 0.9),
  notePink: std(0xf0a3b5, 0.9),
  noteBlue: std(0x9cc7ea, 0.9),
  blob: new THREE.MeshBasicMaterial({ color: 0x14282c, transparent: true, opacity: 0.16, depthWrite: false }),
  hit: new THREE.MeshBasicMaterial({ visible: false }),
};
export const MUGS = [0xf2f0ea, 0x3d6fb0, 0xe0b440, 0x9b5fb5, 0x4f9d69].map((c) => std(c, 0.5));
// the pool of lamp light on each desk: one material, brighter as it gets dark
export const glowMat = (() => {
  const { g, t } = canvasTex(64, 64);
  const r = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  return new THREE.MeshBasicMaterial({ map: t, color: 0xffc773, transparent: true, opacity: 0, visible: false, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
})();
const geoCache = new Map();
export const boxGeo = (w, h, d) => {
  const k = `b${w},${h},${d}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.BoxGeometry(w, h, d));
  return geoCache.get(k);
};
export const cylGeo = (rt, rb, h, seg = 16) => {
  const k = `c${rt},${rb},${h},${seg}`;
  if (!geoCache.has(k)) geoCache.set(k, new THREE.CylinderGeometry(rt, rb, h, seg));
  return geoCache.get(k);
};
export const PLANE = new THREE.PlaneGeometry(1, 1);
export const LEAVES = new THREE.IcosahedronGeometry(0.17, 0);
export const LENS = new THREE.TorusGeometry(0.085, 0.016, 6, 18);
const capMats = new Map();
export const capMat = (hex) => { if (!capMats.has(hex)) capMats.set(hex, std(new THREE.Color(hex).getHex(), 0.7)); return capMats.get(hex); };
export const BLOB = new THREE.CircleGeometry(0.5, 24);
export const DROP = new THREE.IcosahedronGeometry(0.045, 0);
export function part(geo, mat, x, y, z, parent, shadow = true) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  if (shadow) { m.castShadow = true; m.receiveShadow = true; }
  parent.add(m);
  return m;
}

// Merges every mesh under `root` into one vertex-coloured mesh (one draw call).
export const BAKED = std(0xffffff, 0.8, { vertexColors: true });
export function bake(root) {
  root.updateMatrixWorld(true);
  const parts = [];
  root.traverse((m) => {
    if (!m.isMesh) return;
    let geo = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    geo.applyMatrix4(m.matrixWorld);
    const n = geo.attributes.position.count;
    const col = new Float32Array(n * 3);
    const c = m.material.color;
    for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    for (const k of Object.keys(geo.attributes)) if (!['position', 'normal', 'color'].includes(k)) geo.deleteAttribute(k);
    parts.push(geo);
  });
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  const mesh = new THREE.Mesh(merged, BAKED);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.ownGeometry = true;
  return mesh;
}

// k: draw at a fraction of the size; w and h stay the units you draw in
export function canvasTex(w, h, k = 1) {
  const c = document.createElement('canvas');
  c.width = Math.round(w * k);
  c.height = Math.round(h * k);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  const g = c.getContext('2d');
  if (k !== 1) g.scale(k, k);
  return { c: { width: w, height: h }, g, t, k };
}
export function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}
export function fitText(g, text, maxW) {
  if (g.measureText(text).width <= maxW) return text;
  let lo = 0, hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (g.measureText(text.slice(0, mid) + '…').width <= maxW) lo = mid; else hi = mid - 1;
  }
  return text.slice(0, lo) + '…';
}
export const inkColor = new THREE.Color(0x24404a); // chat names on the floor: dark by day, light at night
