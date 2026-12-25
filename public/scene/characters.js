// The characters. To give the office other ones, this is the only file to change:
// makeRobot returns { root, torso, legsA, legsB, armL, armR, eyes }.

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { UI_FONT } from '../logic/look.js';
import { capOf } from '../logic/roles.js';
import { part, boxGeo, MAT, capMat, LENS, bake, DROP, cylGeo, MUGS, LEAVES, canvasTex } from './parts.js';

export const plain = (m) => { m.castShadow = false; m.receiveShadow = false; return m; };
// role gear sits on the torso so it tilts and bobs with the body
function makeGear(role, model) {
  const gp = new THREE.Group();
  if (role === 'lead') {
    // headset: band over the head, ear cups, mic boom with a yellow tip on the right
    part(boxGeo(0.8, 0.045, 0.09), MAT.gear, 0, 0.625, 0, gp, false);
    part(boxGeo(0.045, 0.14, 0.09), MAT.gear, -0.39, 0.56, 0, gp, false);
    part(boxGeo(0.045, 0.14, 0.09), MAT.gear, 0.39, 0.56, 0, gp, false);
    part(boxGeo(0.07, 0.17, 0.17), MAT.gear, -0.4, 0.43, 0, gp, false);
    part(boxGeo(0.07, 0.17, 0.17), MAT.gear, 0.4, 0.43, 0, gp, false);
    part(boxGeo(0.03, 0.03, 0.22), MAT.gear, 0.405, 0.37, 0.15, gp, false);
    part(boxGeo(0.13, 0.03, 0.03), MAT.gear, 0.35, 0.37, 0.26, gp, false);
    part(boxGeo(0.07, 0.055, 0.055), MAT.accent, 0.27, 0.37, 0.26, gp, false);
  } else if (role === 'helper') {
    // cap in the model's colour: crown, top button, brim on the side it faces
    const m = capMat(capOf(model).color);
    part(boxGeo(0.62, 0.12, 0.42), m, 0, 0.66, -0.01, gp, false);
    part(boxGeo(0.07, 0.04, 0.07), m, 0, 0.74, -0.01, gp, false);
    part(boxGeo(0.5, 0.025, 0.2), m, 0, 0.615, 0.3, gp, false);
  } else {
    // round glasses: two rings, a bridge, thin temples down the sides
    for (const sx of [-1, 1]) {
      part(LENS, MAT.accent, sx * 0.13, 0.44, 0.246, gp, false);
      part(boxGeo(0.13, 0.018, 0.018), MAT.accent, sx * 0.29, 0.44, 0.246, gp, false);
      part(boxGeo(0.018, 0.018, 0.2), MAT.accent, sx * 0.366, 0.44, 0.145, gp, false);
    }
    part(boxGeo(0.09, 0.02, 0.02), MAT.accent, 0, 0.44, 0.246, gp, false);
  }
  return plain(bake(gp));
}

// Everyone is the same small robot, with a visor, an aerial and two treads. The paint says which tool
// it works for: warm clay and cream for Claude Code, graphite and teal for Codex.
const PAINT = {
  claude: { shell: MAT.warmShell, tread: MAT.warmTread, visor: MAT.warmVisor, trim: MAT.warmTrim, eye: MAT.warmEye, tip: MAT.accent },
  codex: { shell: MAT.shell, tread: MAT.tread, visor: MAT.visor, trim: MAT.trimCodex, eye: MAT.botEye, tip: MAT.trimCodex },
};
const BOT_EYES = mergeGeometries([-0.13, 0.13].map((x) => new THREE.BoxGeometry(0.09, 0.09, 0.015).translate(x, 0, 0)));
export function makeRobot(role, model, codex) {
  const paint = PAINT[codex ? 'codex' : 'claude'];
  const root = new THREE.Group();
  const torso = new THREE.Group();
  root.add(torso);
  const body = new THREE.Group();
  part(boxGeo(0.72, 0.46, 0.44), paint.shell, 0, 0.37, 0, body);
  part(boxGeo(0.76, 0.06, 0.48), paint.tread, 0, 0.15, 0, body);
  part(boxGeo(0.56, 0.22, 0.03), paint.visor, 0, 0.44, 0.222, body);
  part(boxGeo(0.2, 0.035, 0.02), paint.trim, 0, 0.255, 0.225, body); // a little light on its chest
  part(boxGeo(0.025, 0.2, 0.025), paint.tread, 0.26, 0.69, -0.16, body);
  part(DROP, paint.tip, 0.26, 0.81, -0.16, body);
  torso.add(plain(bake(body)));
  const eyes = new THREE.Group();
  eyes.position.set(0, 0.44, 0.243);
  part(BOT_EYES, paint.eye, 0, 0, 0, eyes, false);
  torso.add(eyes);
  torso.add(makeGear(role, model));
  const arm = (side) => {
    const g = new THREE.Group();
    part(boxGeo(0.1, 0.07, 0.1), paint.tread, side * 0.05, 0, 0, g, false);
    part(boxGeo(0.07, 0.11, 0.15), paint.trim, side * 0.12, 0, 0, g, false);
    const a = plain(bake(g));
    a.position.set(side * 0.36, 0.3, 0);
    return a;
  };
  const armL = arm(-1), armR = arm(1);
  torso.add(armL, armR);
  const treads = [-0.2, 0.2].map((x) => { const g = new THREE.Group(); part(boxGeo(0.22, 0.13, 0.48), paint.tread, x, 0.065, 0, g); return plain(bake(g)); });
  root.add(...treads);
  return { root, torso, eyes, armL, armR, legsA: treads[0], legsB: treads[1] };
}

// the cardboard box a fired worker carries out, mug and plant included
export function makeBox() {
  const g = new THREE.Group();
  part(boxGeo(0.5, 0.28, 0.34), MAT.box, 0, 0.26, 0.42, g, false);
  part(boxGeo(0.51, 0.05, 0.35), MAT.tape, 0, 0.28, 0.42, g, false);
  part(cylGeo(0.05, 0.045, 0.11), MUGS[1], -0.13, 0.44, 0.42, g, false);
  part(cylGeo(0.06, 0.05, 0.1, 10), MAT.pot, 0.12, 0.43, 0.42, g, false);
  part(LEAVES, MAT.leaf, 0.12, 0.55, 0.42, g, false).scale.setScalar(0.6);
  return plain(bake(g));
}

const pennants = {};
export const isPennant = (m) => Object.values(pennants).includes(m);
export function leadPennant(bot) {
  const id = bot ? 'codex' : 'claude';
  if (pennants[id]) return pennants[id];
  const { g, t } = canvasTex(256, 128);
  g.beginPath();
  g.moveTo(256, 8); g.lineTo(6, 8); g.lineTo(46, 64); g.lineTo(6, 120); g.lineTo(256, 120); g.closePath();
  g.fillStyle = bot ? '#17786B' : '#F2BD3B';
  g.fill();
  g.fillStyle = bot ? '#ffffff' : '#1f2a30';
  g.font = `800 58px ${UI_FONT}`;
  g.textBaseline = 'middle';
  g.fillText('LEAD', 74, 68);
  pennants[id] = new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, toneMapped: false });
  return pennants[id];
}
