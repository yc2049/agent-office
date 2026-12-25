// The lounge, where they go when they are done or waiting for you.

import * as THREE from 'three';
import { LOUNGE_SPOTS, overflowSpot } from '../logic/layout.js';
import { UI_FONT } from '../logic/look.js';
import { easeOutBack, damp } from '../logic/maths.js';
import { office } from '../state.js';
import { drawIcon } from '../ui/icons.js';
import { kit } from './effects.js';
import { Cat, Portrait } from './fun.js';
import { part, cylGeo, std, boxGeo, MAT, MUGS, LEAVES, bake, canvasTex, PLANE, inkColor } from './parts.js';
import { shadowsChanged, scene } from './stage.js';

class Lounge {
  constructor() {
    this.group = new THREE.Group();
    this.target = new THREE.Vector3();
    this.placed = false;
    const fx = new THREE.Group();
    const rug = part(cylGeo(3.3, 3.3, 0.012, 40), std(0xf1dfb4, 1), 0, 0.006, -0.2, fx, false);
    rug.scale.set(1.12, 1, 0.98);
    // water cooler
    part(boxGeo(0.46, 0.9, 0.46), std(0xeceae6, 0.5), 0, 0.45, -1.4, fx);
    part(cylGeo(0.2, 0.2, 0.46, 18), std(0x8fc3ea, 0.25), 0, 1.13, -1.4, fx);
    part(cylGeo(0.06, 0.06, 0.08, 10), std(0x8fc3ea, 0.25), 0, 1.4, -1.4, fx);
    part(boxGeo(0.12, 0.08, 0.06), std(0x3d6fb0, 0.4), 0.1, 0.72, -1.15, fx);
    // couch facing into the room
    const cloth = std(0x5b77ad, 0.9);
    part(boxGeo(0.9, 0.34, 2.4), cloth, -2.6, 0.17, 0.6, fx);
    part(boxGeo(0.25, 0.8, 2.4), cloth, -3.0, 0.4, 0.6, fx);
    part(boxGeo(0.9, 0.52, 0.22), cloth, -2.6, 0.26, -0.7, fx);
    part(boxGeo(0.9, 0.52, 0.22), cloth, -2.6, 0.26, 1.9, fx);
    part(boxGeo(0.7, 0.3, 0.7), MAT.desk, -2.55, 0.15, 2.55, fx); // side table, out of the way
    part(cylGeo(0.05, 0.045, 0.11), MUGS[1], -2.8, 0.355, 2.8, fx);
    // coffee counter
    part(boxGeo(1.6, 0.9, 0.6), MAT.desk, 2.2, 0.45, -2.55, fx);
    part(boxGeo(0.42, 0.5, 0.36), MAT.dark, 2.0, 1.15, -2.6, fx);
    part(boxGeo(0.14, 0.05, 0.12), std(0xf2bd3b, 0.5), 2.0, 1.05, -2.4, fx);
    part(cylGeo(0.05, 0.045, 0.11), MUGS[2], 1.6, 0.955, -2.5, fx);
    // plants
    for (const [x, z] of [[-3.2, -2.6], [3.3, 2.0], [3.4, -2.6]]) {
      part(cylGeo(0.16, 0.12, 0.34, 10), MAT.pot, x, 0.17, z, fx);
      const l = part(LEAVES, MAT.leaf, x, 0.62, z, fx);
      l.scale.setScalar(1.9);
      l.rotation.set(x, z, 0);
    }
    this.furniture = bake(fx);
    this.group.add(this.furniture);
    this.cat = new Cat(kit, this.group);
    this.portrait = new Portrait(kit, this.group);
    // the party pizza, on the coffee counter
    const pz = new THREE.Group();
    part(boxGeo(0.5, 0.05, 0.5), MAT.box, 0, 0.025, 0, pz);
    part(boxGeo(0.5, 0.5, 0.03), MAT.box, 0, 0.27, -0.25, pz).rotation.x = -0.25;
    part(cylGeo(0.21, 0.21, 0.03, 20), MAT.tape, 0, 0.065, 0, pz);
    part(cylGeo(0.18, 0.18, 0.012, 20), MAT.foamYellow, 0, 0.086, 0, pz);
    for (const [x, z] of [[0.08, 0.05], [-0.07, 0.08], [0.02, -0.09], [-0.1, -0.04]]) part(cylGeo(0.035, 0.035, 0.01, 10), MAT.foamRed, x, 0.096, z, pz);
    this.pizza = bake(pz);
    this.pizza.position.set(2.62, 0.9, -2.52);
    this.pizza.visible = false;
    this.pizzaSize = 0;
    this.pizzaUntil = 0;
    this.group.add(this.pizza);

    this.label = canvasTex(1024, 128);
    const { g, c, t } = this.label;
    g.font = `700 76px ${UI_FONT}`;
    g.fillStyle = 'rgba(255,255,255,0.65)';
    g.textBaseline = 'middle';
    g.textAlign = 'center';
    g.fillText('Lounge', c.width / 2 + 44, 66);
    drawIcon(g, 'cup', c.width / 2 - 36 - g.measureText('Lounge').width / 2, 32, 64, g.fillStyle);
    t.needsUpdate = true;
    const label = new THREE.Mesh(PLANE, new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }));
    label.rotation.x = -Math.PI / 2;
    label.scale.set(4, 0.5, 1);
    label.position.set(0, 0.014, 3.05);
    label.material.color = inkColor;
    this.group.add(label);

    // places to stand or sit (local), best first. yaw: which way the worker faces there.
    this.spots = LOUNGE_SPOTS.map((sp, i) => ({ ...sp, i, owner: null }));
  }

  set(x, z) { this.target.set(x, 0, z); }

  tick(dt) {
    let busy = this.cat.tick(dt);
    const goal = performance.now() < this.pizzaUntil ? 1 : 0;
    if (this.pizzaSize !== goal) {
      this.pizzaSize = office.reduceMotion ? goal : goal ? Math.min(1, this.pizzaSize + dt / 0.35) : Math.max(0, this.pizzaSize - dt / 0.25);
      this.pizza.visible = this.pizzaSize > 0;
      this.pizza.scale.setScalar(Math.max(0.001, goal ? easeOutBack(this.pizzaSize) : this.pizzaSize));
      shadowsChanged();
      busy = true;
    }
    return this.slide(dt) || busy;
  }

  slide(dt) {
    if (this.group.position.distanceToSquared(this.target) < 1e-6) return false;
    if (office.reduceMotion || !this.placed) this.group.position.copy(this.target);
    else {
      this.group.position.x = damp(this.group.position.x, this.target.x, 7, dt);
      this.group.position.z = damp(this.group.position.z, this.target.z, 7, dt);
    }
    this.placed = true;
    shadowsChanged();
    return true;
  }

  spotWorld(sp, out) { return out.set(this.target.x + sp.x, 0, this.target.z + sp.z); }

  // A free place for this worker: the cooler first (that's where the chat is), then anywhere.
  // `not`: a spot to move away from (when wandering).
  claim(who, not) {
    const free = this.spots.filter((sp) => !sp.owner && sp !== not);
    let sp;
    if (!not) sp = free[0];
    else if (free.length) sp = free[Math.floor(Math.random() * free.length)];
    if (!sp) {
      if (not) return null;
      // full lounge: squeeze in somewhere on the rug
      sp = overflowSpot(Math.random, this.spots.filter((o) => o.owner));
      this.spots.push(sp);
    }
    sp.owner = who;
    return sp;
  }

  release(who, only) {
    this.spots = this.spots.filter((sp) => {
      if (sp.owner !== who || (only && sp !== only)) return true;
      sp.owner = null;
      return !sp.extra;
    });
  }
}
export const lounge = new Lounge();
scene.add(lounge.group);

export const chatQueue = []; // answers still to be said, see chatter.js
