// A rug and a floor label for each lead and its helpers.

import * as THREE from 'three';
import { LABEL_MAX_W, PITCH, wrapLabel } from '../logic/layout.js';
import { UI_FONT } from '../logic/look.js';
import { hash, damp } from '../logic/maths.js';
import { office } from '../state.js';
import { kit } from './effects.js';
import { Creep } from './hive.js';
import { std, part, PLANE, canvasTex, inkColor } from './parts.js';

const rugMat = std(0xb9ccc6, 1);
const LABEL_PX = 110; // canvas pixels per metre of floor
const LABEL_H = 1.5;
export class Pod {
  constructor(key) {
    this.key = key;
    this.group = new THREE.Group();
    this.rug = part(PLANE, rugMat, 0, 0.003, 0, this.group, false);
    this.rug.rotation.x = -Math.PI / 2;
    this.rug.receiveShadow = true;
    this.label = canvasTex(LABEL_MAX_W * LABEL_PX, LABEL_H * LABEL_PX);
    this.labelMesh = new THREE.Mesh(PLANE, new THREE.MeshBasicMaterial({ map: this.label.t, transparent: true, depthWrite: false, toneMapped: false }));
    this.labelMesh.material.color.copy(inkColor);
    this.labelMesh.rotation.x = -Math.PI / 2;
    this.labelMesh.scale.set(LABEL_MAX_W, LABEL_H, 1);
    this.labelMesh.renderOrder = 2;
    this.labelMesh.position.set(LABEL_MAX_W / 2 + 0.1, 0.018, PITCH / 2 + 0.3 + LABEL_H / 2);
    this.group.add(this.labelMesh);
    this.target = new THREE.Vector3();
    this.placed = false;
    this.text = '';
    this.appear = office.reduceMotion ? 1 : 0;
    this.leaving = false;
    this.gone = false;
  }
  set({ x, z, w, d, labelW, name, crew }) {
    this.target.set(x, 0, z);
    this.floor = [w, d];
    this.hive = office.hive.has(this.key);
    if (this.hive && !this.creep) { this.creep = new Creep(kit, hash(this.key)); this.group.add(this.creep.mesh); }
    if (this.creep) this.creep.fit(w, d, PITCH);
    this.rug.scale.set(w + 0.4, d + 0.4, 1);
    this.rug.position.set(w / 2, 0.003, -(d - PITCH) / 2);
    const text = `${labelW}|${name}|${crew}`;
    if (text !== this.text) {
      this.text = text;
      const { g, c, t } = this.label;
      g.clearRect(0, 0, c.width, c.height);
      g.textBaseline = 'top';
      g.fillStyle = 'rgba(255,255,255,0.92)';
      g.font = `600 50px ${UI_FONT}`;
      let y = 4;
      for (const line of wrapLabel(name, (s) => g.measureText(s).width, labelW * LABEL_PX - 8)) { g.fillText(line, 4, y); y += 56; }
      g.fillStyle = 'rgba(255,255,255,0.72)';
      g.font = `500 34px ${UI_FONT}`;
      if (crew) g.fillText(crew, 4, y + 2);
      t.needsUpdate = true;
    }
  }
  tick(dt) {
    let busy = false;
    if (this.leaving) { this.appear = office.reduceMotion ? 0 : Math.max(0, this.appear - dt / 0.3); if (this.appear <= 0) this.gone = true; busy = true; }
    else if (this.appear < 1) { this.appear = Math.min(1, this.appear + dt / 0.4); busy = true; }
    this.labelMesh.material.opacity = this.appear;
    if (this.creep && this.creep.tick(dt, this.hive && !this.leaving, office.night)) busy = true;
    this.rug.visible = this.appear > 0.02;
    if (this.group.position.distanceToSquared(this.target) > 1e-6) {
      if (office.reduceMotion || !this.placed) this.group.position.copy(this.target);
      else {
        this.group.position.x = damp(this.group.position.x, this.target.x, 7, dt);
        this.group.position.z = damp(this.group.position.z, this.target.z, 7, dt);
      }
      this.placed = true;
      busy = true;
    }
    return busy;
  }
  dispose() {
    if (this.creep) this.creep.dispose();
    this.label.t.dispose();
    this.labelMesh.material.dispose();
    this.group.removeFromParent();
  }
}
