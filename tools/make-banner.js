'use strict';
// Draws the pictures for the project's page on GitHub, with the office's own characters:
// docs/banner.png for the top of the README, docs/social.png for links that people share.
//   node tools/make-banner.js [folder]
// Opens a window for a few seconds. Needs Playwright, see browser.js.
const fs = require('fs');
const http = require('http');
const path = require('path');
const { chromium, X } = require('./browser');

const root = path.join(__dirname, '..'), out = path.resolve(process.argv[2] || path.join(root, 'docs'));
const TYPES = { '.js': 'text/javascript', '.html': 'text/html; charset=utf-8' };

const PAGE = `<!doctype html><meta charset="utf-8">
<script type="importmap">{ "imports": { "three": "/vendor/three/three.module.js", "three/addons/": "/vendor/three/addons/" } }</script>
<style>
  html, body { margin: 0; background: transparent; }
  body { font-family: "Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif; color: #1f2a30; }
  #card { position: relative; width: 1280px; overflow: hidden; background: #cfe2dd; }
  #card.banner { height: 420px; border-radius: 14px; }
  #card.social { height: 640px; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
  .text { position: absolute; left: 64px; }
  .banner .text { top: 118px; width: 420px; }
  .social .text { top: 46px; width: 1100px; }
  h1 { margin: 0; white-space: nowrap; font-size: 57px; line-height: 1.02; font-weight: 700; letter-spacing: -0.025em; }
  p { margin: 18px 0 0; font-size: 23px; line-height: 1.4; color: #3d4b52; }
  .social h1 { font-size: 80px; }
  .social p { font-size: 30px; }
</style>
<div id="card"><canvas></canvas><div class="text"><h1>Agent Office v2</h1><p>Your Claude Code and Codex agents, at work in a small 3D office.</p></div></div>
<script type="module">
import * as THREE from 'three';
import { makeRobot, makeBox, leadPennant } from '/scene/characters.js';
import { MAT, MUGS, PLANE, BLOB, LEAVES, part, boxGeo, cylGeo, canvasTex } from '/scene/parts.js';

const kind = new URLSearchParams(location.search).get('kind');
document.querySelector('#card').className = kind;
const canvas = document.querySelector('canvas'), W = 1280, H = kind === 'banner' ? 420 : 640;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(devicePixelRatio);
renderer.setSize(W, H, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
scene.add(new THREE.HemisphereLight(0xffffff, 0xbfcfca, 1.7));
const sun = new THREE.DirectionalLight(0xfff7ec, 1.9);
sun.position.set(-4, 9, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 7, bottom: -7 });
sun.shadow.normalBias = 0.02;
scene.add(sun);
const floor = part(PLANE, new THREE.ShadowMaterial({ color: 0x14282c, opacity: 0.2 }), 0, 0, 0, scene, false);
floor.rotation.x = -Math.PI / 2; floor.scale.set(80, 80, 1); floor.receiveShadow = true;

// a desk with a screen full of work, seen from the chair
const LINES = [
  ['#8fd694', '✓ 41 tests passed'], ['#e8c37a', '$ npm test'], ['#c9d1d9', 'Reading src/checkout.js'], ['#8fd694', '+ return total.toFixed(2)'], ['#f08a7e', '- return total'], ['#c9d1d9', 'Looks good. Next one.'],
];
function desk(x, z, w, trim, n, flag) {
  const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
  part(boxGeo(w, 1.25, 0.08), MAT.wall, 0, 0.625, -0.5, g);
  part(boxGeo(w + 0.04, 0.05, 0.12), trim, 0, 1.275, -0.5, g);
  for (const s of [-1, 1]) {
    part(boxGeo(0.08, 1.25, 1.5), MAT.wall, s * (w / 2 - 0.04), 0.625, 0.25, g);
    part(boxGeo(0.12, 0.05, 1.5), trim, s * (w / 2 - 0.04), 1.275, 0.25, g);
    part(boxGeo(0.05, 0.69, 0.75), MAT.deskSide, s * (w / 2 - 0.2), 0.345, 0, g);
  }
  part(boxGeo(w - 0.2, 0.06, 0.85), MAT.desk, 0, 0.72, 0, g);
  part(boxGeo(0.34, 0.02, 0.2), MAT.dark, 0.1, 0.76, -0.15, g);
  part(boxGeo(0.06, 0.3, 0.05), MAT.dark, 0.1, 0.9, -0.18, g);
  part(boxGeo(1.36, 0.86, 0.05), MAT.dark, 0.1, 1.42, -0.15, g);
  const s = canvasTex(640, 400, 2);
  s.g.fillStyle = '#16181d'; s.g.fillRect(0, 0, 640, 400);
  s.g.font = '600 33px "Cascadia Mono", Consolas, monospace'; s.g.textBaseline = 'middle';
  for (let i = 0; i < 6; i++) { const [c, t] = LINES[(i + n * 2) % 6]; s.g.fillStyle = c; s.g.fillText(t, 30, 50 + i * 60); }
  const scr = part(PLANE, new THREE.MeshBasicMaterial({ map: s.t, toneMapped: false }), 0.1, 1.42, -0.122, g, false);
  scr.scale.set(1.28, 0.8, 1);
  part(boxGeo(0.52, 0.025, 0.17), MAT.keys, 0.05, 0.765, 0.22, g);
  part(cylGeo(0.05, 0.045, 0.11), MUGS[n % 5], w / 2 - 0.4, 0.81, 0.15, g);
  part(cylGeo(0.09, 0.07, 0.16, 10), MAT.pot, -w / 2 + 0.36, 0.83, -0.2, g);
  part(LEAVES, MAT.leaf, -w / 2 + 0.36, 1.03, -0.2, g).rotation.set(n, n * 2, 0);
  if (flag) {
    part(boxGeo(0.05, 2.35, 0.05), MAT.dark, w / 2 - 0.04, 1.17, -0.5, g);
    const f = part(PLANE, leadPennant(false), w / 2 - 0.04 - 0.34, 2.14, -0.5, g, false);
    f.scale.set(0.62, 0.31, 1);
  }
}

// one of the office's people, standing on the floor and looking our way
function person(codex, role, model, x, z, yaw, size) {
  const p = makeRobot(role, model, codex);
  p.root.position.set(x, 0, z); p.root.rotation.y = yaw; p.root.scale.setScalar(size);
  p.root.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; } });
  scene.add(p.root);
  const b = part(BLOB, MAT.blob, x, 0.006, z, scene, false);
  b.rotation.x = -Math.PI / 2; b.scale.setScalar(size * 1.05);
  return p;
}
function word(text, x, y, z, w) {
  const t = canvasTex(512, 160, 2);
  t.g.font = '900 104px "Segoe UI", system-ui, sans-serif'; t.g.textAlign = 'center'; t.g.textBaseline = 'middle'; t.g.lineJoin = 'round';
  t.g.lineWidth = 20; t.g.strokeStyle = '#ffffff'; t.g.strokeText(text, 256, 82);
  t.g.fillStyle = '#D8402F'; t.g.fillText(text, 256, 82);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t.t, depthTest: false, toneMapped: false }));
  s.position.set(x, y, z); s.scale.set(w, w * 160 / 512, 1); s.renderOrder = 5; s.material.rotation = 0.1;
  scene.add(s);
}

desk(-1.75, -1.7, 2.3, MAT.trimSub, 1);
desk(0.65, -1.7, 2.3, MAT.trimLead, 0, true);
desk(3.05, -1.7, 2.3, MAT.trimCodex, 2);

// fired: out it goes, with its box
const out1 = person(false, 'helper', 'claude-haiku', -2.3, 0.75, -0.62, 1.05);
const box = makeBox(); out1.torso.add(box);
out1.armL.rotation.y = 0.5; out1.armR.rotation.y = -0.5; out1.torso.rotation.x = 0.06;
out1.legsA.position.z = 0.09; out1.legsB.position.z = -0.09;

// the one with the hammer over its head
const hit = person(false, 'helper', 'claude-sonnet', -0.62, 0.55, 0.12, 1.12);
hit.torso.scale.set(1.12, 0.8, 1.1); hit.armL.rotation.z = -0.5; hit.armR.rotation.z = 0.5;
const m = new THREE.Group();
const stick = part(cylGeo(0.035, 0.035, 0.9, 10), MAT.foamYellow, 0.45, 0, 0, m); stick.rotation.z = Math.PI / 2;
part(cylGeo(0.2, 0.2, 0.34, 32), MAT.foamRed, 0, 0, 0, m);
for (const s of [-1, 1]) part(cylGeo(0.22, 0.22, 0.07, 32), MAT.foamYellow, 0, s * 0.2, 0, m);
m.position.set(-0.55, 1.03, 0.6); m.rotation.set(0.1, 0.25, 0.16); m.scale.setScalar(1.15);
scene.add(m);
word('BONK!', -1.3, 1.62, 0.9, 1.45);

// the lead, a robot from Codex, and the advisor
const lead = person(false, 'lead', 'claude-opus', 0.85, 0.85, 0.02, 1.4);
lead.armR.rotation.z = 0.95; lead.armL.rotation.z = -0.1;
const bit = person(true, 'helper', 'gpt', 2.3, 0.6, -0.2, 1.15);
bit.armL.rotation.z = -0.7; bit.armR.rotation.z = 0.7;
person(false, 'advisor', 'claude-fable', 3.6, 0.95, -0.42, 1.12);

const camera = new THREE.PerspectiveCamera(20, W / H, 0.1, 100);
if (kind === 'banner') { camera.position.set(0.7, 3, 12.4); camera.lookAt(0.7, 1.0, 0); camera.setViewOffset(W, H, -255, 0, W, H); } // the text goes on the left
else { camera.position.set(0.65, 3.6, 13.4); camera.lookAt(0.65, 1.85, 0); }
await document.fonts.ready;
renderer.render(scene, camera);
window.drawn = true;
</script>`;

(async () => {
  const srv = http.createServer((req, res) => {
    const p = new URL(req.url, 'http://x').pathname;
    if (p === '/') { res.writeHead(200, { 'Content-Type': TYPES['.html'] }); return res.end(PAGE); }
    if (p === '/favicon.ico') { res.writeHead(204); return res.end(); }
    const file = path.join(root, 'public', path.normalize(p));
    if (!fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const browser = await chromium.launch({ headless: false, args: [`--window-position=${X + 40},40`] });
  try {
    fs.mkdirSync(out, { recursive: true });
    for (const [kind, sharp] of [['banner', 2], ['social', 1]]) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 640 }, deviceScaleFactor: sharp });
      page.on('pageerror', (e) => console.error(e.message));
      page.on('console', (m) => { if (m.type() === 'error') console.error(m.text()); });
      await page.goto(`http://127.0.0.1:${srv.address().port}/?kind=${kind}`);
      await page.waitForFunction(() => window.drawn, null, { timeout: 15000 });
      const file = path.join(out, kind + '.png');
      await page.locator('#card').screenshot({ path: file, omitBackground: true });
      console.log(file, Math.round(fs.statSync(file).size / 1024) + ' KB');
      await page.close();
    }
  } finally { await browser.close(); srv.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
