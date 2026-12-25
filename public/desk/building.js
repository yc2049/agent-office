// A desk, part 1: walls, table, monitor and the character.

import * as THREE from 'three';
import { LEAD_W, TABLE } from '../logic/layout.js';
import { STATUS } from '../logic/look.js';
import { ROLE } from '../logic/roles.js';
import { leadPennant, makeRobot } from '../scene/characters.js';
import { MAT, part, cylGeo, std, BLOB, PLANE, boxGeo, MUGS, glowMat, LEAVES, bake, canvasTex } from '../scene/parts.js';
import { cubicles, office } from '../state.js';
import { SEAT, ADVISOR_LAPTOP, ADVISOR_LAPTOP_YAW, LAPTOP, MONITOR_POS, MONITOR_YAW, SCREEN, SIGN_Z_ADVISOR, CROWD } from './measures.js';

export const building = {
  build() {
    const g = this.inner;
    const role = this.role;
    const W = role === 'lead' ? LEAD_W : 3.0; // lead: the wide corner cubicle
    const half = W / 2 - 0.04;
    const trim = this.bot ? MAT.trimCodex : role === 'lead' ? MAT.trimLead : MAT.trimSub;
    const stool = (x, z, fx) => {
      part(cylGeo(0.26, 0.26, 0.06), MAT.stool, x, SEAT.y - 0.03, z, fx);
      part(cylGeo(0.035, 0.035, 0.33, 8), MAT.stool, x, 0.17, z, fx);
      part(cylGeo(0.22, 0.24, 0.03), MAT.stool, x, 0.015, z, fx);
    };
    this.tileMat = std(STATUS.idle.floor, 1);
    this.tileColor = new THREE.Color(STATUS.idle.floor);
    const tile = part(role === 'advisor' ? BLOB : PLANE, this.tileMat, 0, 0.006, role === 'advisor' ? TABLE.z : 0, g, false);
    if (role === 'advisor') tile.scale.setScalar(2.9); // a round patch of floor in the status tint
    else tile.scale.set(W, 3.0, 1);
    tile.rotation.x = -Math.PI / 2;
    tile.receiveShadow = true;

    // Furniture never moves on its own, so it is laid out here and baked into one mesh:
    // one draw call per desk instead of ~25.
    const fx = new THREE.Group();
    const H = 1.25;
    if (role === 'advisor') {
      // no cubicle: a round consult table, the advisor's stool behind it, a spare one for the
      // lead, and a dashed purple ring on the floor
      part(cylGeo(TABLE.r, TABLE.r, 0.05, 32), MAT.desk, TABLE.x, TABLE.h - 0.025, TABLE.z, fx);
      part(cylGeo(0.06, 0.06, TABLE.h - 0.05, 8), MAT.dark, TABLE.x, (TABLE.h - 0.05) / 2, TABLE.z, fx);
      part(cylGeo(0.34, 0.38, 0.03, 18), MAT.dark, TABLE.x, 0.015, TABLE.z, fx);
      stool(this.st.x, this.st.z, fx);
      stool(0.98, 0.62, fx);
      const R = 1.42, N = 30;
      for (let i = 0; i < N; i++) {
        const a = (i / N) * Math.PI * 2;
        const dash = part(boxGeo(0.17, 0.012, 0.045), MAT.advisor, Math.cos(a) * R, 0.012, TABLE.z + Math.sin(a) * R, fx, false);
        dash.rotation.y = -a + Math.PI / 2;
      }
      // laptop: base, and a lid whose screen faces the advisor
      const lap = new THREE.Group();
      lap.position.copy(ADVISOR_LAPTOP);
      lap.rotation.y = ADVISOR_LAPTOP_YAW;
      fx.add(lap);
      part(boxGeo(LAPTOP.w + 0.03, 0.022, 0.4), MAT.dark, 0, 0.011, 0, lap);
      part(boxGeo(LAPTOP.w + 0.03, LAPTOP.h + 0.03, 0.02), MAT.dark, 0, LAPTOP.y, LAPTOP.z + 0.012, lap);
      part(boxGeo(LAPTOP.w - 0.1, 0.006, 0.17), MAT.keys, 0, 0.024, 0.05, lap, false);
      part(cylGeo(0.05, 0.045, 0.11), MUGS[this.seed % MUGS.length], -0.45, TABLE.h + 0.055, TABLE.z - 0.25, fx);
      for (const [x, z, r] of [[-0.15, 0.34, 0.1], [-0.42, 0.2, -0.35]]) part(boxGeo(0.3, 0.008, 0.22), MAT.paper, x, TABLE.h + 0.004 + r * 0.01, TABLE.z + z, fx).rotation.y = r;
    } else {
      part(boxGeo(W, H, 0.08), MAT.wall, 0, H / 2, -1.46, fx);
      part(boxGeo(0.08, H, 3.0), MAT.wall, -half, H / 2, 0, fx);
      part(boxGeo(0.08, H, 3.0), MAT.wall, half, H / 2, 0, fx);
      part(boxGeo(W + 0.04, 0.05, 0.12), trim, 0, H + 0.025, -1.46, fx);
      part(boxGeo(0.12, 0.05, 3.0), trim, -half, H + 0.025, 0, fx);
      part(boxGeo(0.12, 0.05, 3.0), trim, half, H + 0.025, 0, fx);
      const deskW = role === 'lead' ? 3.3 : 2.7;
      part(boxGeo(deskW, 0.06, 0.85), MAT.desk, 0, 0.72, -1.0, fx);
      part(boxGeo(0.05, 0.69, 0.8), MAT.deskSide, -deskW / 2 + 0.05, 0.345, -1.0, fx);
      part(boxGeo(0.05, 0.69, 0.8), MAT.deskSide, deskW / 2 - 0.05, 0.345, -1.0, fx);
      const monBody = new THREE.Group();
      monBody.position.copy(MONITOR_POS);
      monBody.rotation.y = MONITOR_YAW;
      fx.add(monBody);
      part(boxGeo(0.34, 0.02, 0.2), MAT.dark, 0, 0.01, 0, monBody);
      part(boxGeo(0.06, 0.32, 0.05), MAT.dark, 0, 0.17, -0.03, monBody);
      part(boxGeo(SCREEN.w + 0.06, SCREEN.h + 0.06, 0.05), MAT.dark, 0, SCREEN.y, 0, monBody);
      const kb = part(boxGeo(0.52, 0.025, 0.17), MAT.keys, -0.3, 0.765, -0.8, fx);
      kb.rotation.y = -0.15;
      part(boxGeo(0.08, 0.025, 0.11), MAT.keys, 0.12, 0.762, -0.74, fx);
      part(cylGeo(0.05, 0.045, 0.11), MUGS[this.seed % MUGS.length], -0.82, 0.805, -0.78, fx);
      // desk lamp; its light on the desk comes on in the evening
      const lx = -deskW / 2 + 0.2;
      part(cylGeo(0.09, 0.1, 0.025), MAT.dark, lx, 0.762, -1.22, fx);
      part(boxGeo(0.025, 0.42, 0.025), MAT.dark, lx, 0.96, -1.22, fx);
      part(boxGeo(0.2, 0.025, 0.025), MAT.dark, lx + 0.09, 1.17, -1.2, fx);
      part(cylGeo(0.05, 0.1, 0.1, 12), MAT.trimLead, lx + 0.18, 1.14, -1.18, fx);
      const glow = part(PLANE, glowMat, lx + 0.3, 0.7525, -1.0, g, false);
      glow.rotation.x = -Math.PI / 2;
      glow.scale.set(1.0, 0.82, 1);
      if (this.seed % 3 !== 0) {
        const px = lx + 0.5;
        part(cylGeo(0.09, 0.07, 0.16, 10), MAT.pot, px, 0.83, -1.27, fx);
        const leaves = part(LEAVES, MAT.leaf, px, 1.03, -1.27, fx);
        leaves.rotation.set(this.seed % 7, this.seed % 5, 0);
      } else {
        // sticky notes instead
        for (const [x, y, m, r] of [[0.42, 1.08, MAT.noteYellow, 0.08], [0.58, 1.1, MAT.notePink, -0.06], [0.48, 0.93, MAT.noteBlue, -0.1]]) part(boxGeo(0.12, 0.12, 0.008), m, lx + x, y, -1.415, fx, false).rotation.z = r;
      }
      for (let i = 0; i < 1 + (this.seed % 3); i++) part(boxGeo(0.22, 0.012, 0.3), MAT.paper, deskW / 2 - 0.25, 0.757 + i * 0.013, -0.78, fx, false).rotation.y = 0.12 - i * 0.1;
      stool(SEAT.x, SEAT.z, fx);
    }
    if (role === 'lead') {
      // whiteboard with its team drawn as an org chart, on the inside of the left wall
      const bx = -half + 0.04;
      part(boxGeo(0.02, 0.68, 1.12), MAT.boardFrame, bx + 0.005, 0.98, 0.15, fx, false);
      part(boxGeo(0.02, 0.62, 1.06), MAT.board, bx + 0.015, 0.98, 0.15, fx, false);
      const ox = bx + 0.03;
      part(boxGeo(0.012, 0.12, 0.26), MAT.accent, ox, 1.16, 0.15, fx, false);
      part(boxGeo(0.01, 0.06, 0.015), MAT.dark, ox, 1.07, 0.15, fx, false);
      part(boxGeo(0.01, 0.015, 0.64), MAT.dark, ox, 1.04, 0.15, fx, false);
      for (const [z, m] of [[-0.17, MAT.orgBlue], [0.15, MAT.orgPurple], [0.47, MAT.orgGreen]]) {
        part(boxGeo(0.01, 0.05, 0.015), MAT.dark, ox, 1.01, z, fx, false);
        part(boxGeo(0.012, 0.1, 0.22), m, ox, 0.93, z, fx, false);
      }
      // flag pole in the back corner, out of the way of the screen, with a LEAD pennant
      part(boxGeo(0.05, 2.6, 0.05), MAT.dark, -half, 1.3, -1.46, fx);
      part(cylGeo(0.05, 0.05, 0.05, 10), MAT.accent, -half, 2.62, -1.46, fx);
      const flag = new THREE.Mesh(PLANE, leadPennant(this.bot));
      flag.scale.set(0.62, 0.31, 1);
      flag.position.set(-half - 0.34, 2.4, -1.46);
      g.add(flag);
    }
    // sign posts and backing: the sign hangs above the back wall, clear of the monitor
    // (an advisor's stands further back, out of the way of its hop off the stool)
    const signY = role === 'advisor' ? 2.16 : 2.3, postH = role === 'advisor' ? 1.9 : 1.1;
    const signZ = role === 'advisor' ? SIGN_Z_ADVISOR : -1.48;
    this.signGroup = new THREE.Group(); // slides out of view while you peek at this desk
    this.signDrop = role === 'advisor' ? 2.6 : 1.42;
    this.signShown = 1;
    const board = new THREE.Group();
    part(boxGeo(0.04, postH, 0.04), MAT.dark, -1.1, signY - postH / 2, signZ, board);
    part(boxGeo(0.04, postH, 0.04), MAT.dark, 1.1, signY - postH / 2, signZ, board);
    part(boxGeo(2.74, 0.5, 0.03), MAT.dark, 0, signY, signZ, board);
    this.signGroup.add(bake(board));
    g.add(this.signGroup);
    this.furniture = bake(fx);
    g.add(this.furniture);

    const mon = new THREE.Group();
    if (role === 'advisor') {
      mon.position.copy(ADVISOR_LAPTOP);
      mon.rotation.y = ADVISOR_LAPTOP_YAW;
    } else {
      mon.position.copy(MONITOR_POS);
      mon.rotation.y = MONITOR_YAW;
    }
    g.add(mon);
    this.screen = canvasTex(768, 480, cubicles.size > CROWD && this.key !== office.selected ? 0.5 : 1);
    const scr = this.screenMesh = new THREE.Mesh(PLANE, new THREE.MeshBasicMaterial({ map: this.screen.t, toneMapped: false }));
    if (role === 'advisor') { scr.scale.set(LAPTOP.w, LAPTOP.h, 1); scr.position.set(0, LAPTOP.y, LAPTOP.z); scr.rotation.y = Math.PI; }
    else { scr.scale.set(SCREEN.w, SCREEN.h, 1); scr.position.set(0, SCREEN.y, 0.027); }
    mon.add(scr);
    this.flashMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
    const fl = new THREE.Mesh(PLANE, this.flashMat);
    fl.scale.copy(scr.scale);
    fl.position.copy(scr.position).setZ(scr.position.z + 0.003);
    fl.visible = false;
    this.flashMesh = fl;
    mon.add(fl);

    // The carrier holds everything that walks with the worker. At the desk it is a child of the
    // cubicle; while walking or on a break it is moved into the scene (world coordinates).
    this.carrier = new THREE.Group();
    this.carrier.position.set(this.st.x, 0, this.st.z);
    g.add(this.carrier);
    const scale = ROLE[role].scale;
    const blob = part(BLOB, MAT.blob, 0, 0.009, 0, this.carrier, false);
    blob.rotation.x = -Math.PI / 2;
    blob.scale.setScalar(scale);
    this.worker = makeRobot(role, this.model, this.bot);
    this.worker.root.position.y = this.st.lift;
    this.scale = scale;
    this.worker.root.scale.setScalar(scale);
    this.worker.root.rotation.y = this.facing;
    this.carrier.add(this.worker.root);
    this.carrierHit = part(boxGeo(0.8, 1.1, 0.7), MAT.hit, 0, 0.55, 0, this.carrier, false);
    this.carrierHit.userData.cubicle = this;
    this.lift = this.st.lift; // height of the worker's feet: stool, couch or floor
    this.onBreak = false; // arrived in the lounge (not just heading there)
    this.spotToFree = null; // lounge spot it is walking away from
    this.where = 'desk'; // 'desk' | 'walk' | 'lounge'
    this.dest = 'desk';
    this.path = null;
    this.spot = null;
    this.walkYaw = 0;
    this.faceYaw = null; // set while talking to someone
    this.stepPhase = 0;
    this.bob = 0; // how high it is in its step
    this.statusSince = 0;
    this.nextEventAt = 0;
    this.speechUntil = 0;
    this.speechAppear = 1;
    this.hitAt = -1e9; // last bonk (seconds)
    this.rushUntil = 0; // looks busy until then
    this.lastLine = '';
    this.sweat = null;
    this.box = null;
    this.perkUntil = 0; // enjoying a coffee until then
    this.perkAt = -1e9;
    this.cup = null;
    this.sadUntil = 0; // its tests failed
    this.cookUntil = 0; // mega cooking
    this.swarming = false; // its crew is big enough for the hat
    this.hat = null;
    this.hatSize = 0;
    this.flames = null;
    this.heat = 0;
    this.feelers = null; // zerging: see tickHive
    this.feelerSize = 0;
    this.core = null;
    this.coreSize = 0;
    this.egg = null;
    this.hatchAt = 0;
    this.size = 1; // of the worker, while it comes out of its egg
    this.small = false; // see detail()

    this.sign = canvasTex(768, 136);
    const sign = new THREE.Mesh(PLANE, new THREE.MeshBasicMaterial({ map: this.sign.t, transparent: true, toneMapped: false }));
    sign.scale.set(2.7, 2.7 * 136 / 768, 1);
    sign.position.set(0, signY, signZ + 0.02);
    this.signGroup.add(sign);

    this.bubble = canvasTex(400, 96);
    this.bubbleSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.bubble.t, transparent: true, depthTest: false, toneMapped: false }));
    this.bubbleSprite.scale.set(1.25, 0.3, 1);
    this.bubbleSprite.renderOrder = 10;
    this.bubbleY = 0.3 + 0.7 * scale + (role === 'helper' ? 0.06 : 0); // above the worker's head (and cap)
    this.bubbleSprite.position.set(0, this.st.lift + this.bubbleY, 0);
    this.carrier.add(this.bubbleSprite);

    this.speech = canvasTex(640, 200);
    this.speechSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.speech.t, transparent: true, depthTest: false, toneMapped: false }));
    this.speechSprite.scale.set(2.0, 0.625, 1);
    this.speechSprite.renderOrder = 11;
    this.speechSprite.visible = false;
    this.carrier.add(this.speechSprite);

    this.hit = part(boxGeo(W, 1.6, 3.0), MAT.hit, 0, 0.8, 0, g, false);
    this.hit.userData.cubicle = this;
  },
};
