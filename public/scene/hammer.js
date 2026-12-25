// The squeaky foam hammer. Nothing reaches the real agent.

import * as THREE from 'three';
import { UI_FONT } from '../logic/look.js';
import { easeInOut, easeOutBack } from '../logic/maths.js';
import { office } from '../state.js';
import { plain } from './characters.js';
import { sounds } from './effects.js';
import { part, cylGeo, MAT, bake, canvasTex } from './parts.js';
import { scene, kick, camera } from './stage.js';

const SWING = { raise: 0.16, down: 0.08, hold: 0.08, away: 0.16 };
export const mallet = {
  group: new THREE.Group(), arm: new THREE.Group(), stars: [], cub: null, at: 0, landed: false, queued: 0, fxAt: 1, combo: 0, lastHit: -1e9,
  init() {
    const m = new THREE.Group();
    const stick = part(cylGeo(0.035, 0.035, 0.9, 10), MAT.foamYellow, -0.45, 0, 0, m, false);
    stick.rotation.z = Math.PI / 2;
    part(cylGeo(0.2, 0.2, 0.34, 18), MAT.foamRed, -0.95, 0, 0, m, false);
    part(cylGeo(0.22, 0.22, 0.07, 18), MAT.foamYellow, -0.95, 0.2, 0, m, false);
    part(cylGeo(0.22, 0.22, 0.07, 18), MAT.foamYellow, -0.95, -0.2, 0, m, false);
    this.arm.add(plain(bake(m)));
    this.arm.position.x = 0.95;
    this.group.add(this.arm);
    this.group.visible = false;
    const star = canvasTex(64, 64);
    star.g.beginPath();
    for (let i = 0; i < 10; i++) { const r = i % 2 ? 12 : 29, a = -Math.PI / 2 + (i * Math.PI) / 5; star.g.lineTo(32 + Math.cos(a) * r, 32 + Math.sin(a) * r); }
    star.g.closePath();
    star.g.fillStyle = '#F2C335'; star.g.fill();
    star.g.lineWidth = 3; star.g.strokeStyle = '#B07A10'; star.g.stroke();
    this.starMat = new THREE.SpriteMaterial({ map: star.t, transparent: true, depthTest: false, toneMapped: false });
    this.fx = new THREE.Group();
    for (let i = 0; i < 7; i++) { const s = new THREE.Sprite(this.starMat); s.renderOrder = 12; this.stars.push(s); this.fx.add(s); }
    this.word = canvasTex(512, 160);
    this.wordSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.word.t, transparent: true, depthTest: false, toneMapped: false }));
    this.wordSprite.renderOrder = 13;
    this.fx.add(this.wordSprite);
    this.fx.visible = false;
    scene.add(this.group, this.fx);
  },
  swing(cub) {
    if (office.reduceMotion) { this.cub = cub; this.land(performance.now() / 1000); this.cub = null; return; }
    if (this.cub === cub && !this.landed) { this.queued = Math.min(3, this.queued + 1); return; } // quick clicks: one hit each
    if (this.cub !== cub) this.queued = 0;
    this.cub = cub;
    this.at = 0;
    this.landed = false;
    this.group.visible = true;
    kick();
  },
  land(t) {
    this.landed = true;
    sounds.play('bonk', 0.03);
    this.combo = t - this.lastHit < 1.6 ? this.combo + 1 : 1;
    this.lastHit = t;
    const { g, c, t: tex } = this.word;
    g.clearRect(0, 0, c.width, c.height);
    g.font = `900 96px ${UI_FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    const text = this.combo > 1 ? `BONK ×${this.combo}!` : 'BONK!';
    g.lineWidth = 18; g.strokeStyle = '#ffffff'; g.strokeText(text, 256, 82);
    g.fillStyle = '#D8402F'; g.fillText(text, 256, 82);
    tex.needsUpdate = true;
    this.cub.carrier.getWorldPosition(this.fx.position);
    this.fx.position.y = this.top(this.cub);
    this.fxAt = 0;
    this.fx.visible = true;
    this.cub.bonked();
  },
  top: (cub) => cub.lift + (cub.role === 'helper' ? 0.77 : 0.65) * cub.scale,
  tick(dt) {
    let busy = false;
    if (this.cub) {
      busy = true;
      const cub = this.cub;
      if (cub.dest === 'out' || cub.leaving || cub.gone) { this.cub = null; this.queued = 0; this.group.visible = false; }
      else {
        this.at += dt;
        const { raise, down, hold, away } = SWING;
        let rot = 0, size = 1;
        if (this.at < raise) { const k = easeInOut(this.at / raise); rot = -0.5 - 0.8 * k; size = Math.min(1, 0.3 + k); }
        else if (this.at < raise + down) { const k = (this.at - raise) / down; rot = -1.3 * (1 - k * k); }
        else {
          if (!this.landed) this.land(performance.now() / 1000);
          const k = this.at - raise - down;
          rot = k < hold ? 0 : -0.5 * Math.min(1, (k - hold) / away);
          size = k < hold ? 1 : Math.max(0.001, 1 - (k - hold) / away);
          if (this.queued && k >= hold) { this.queued--; this.at = raise * 0.4; this.landed = false; }
          else if (k > hold + away) { this.cub = null; this.group.visible = false; }
        }
        // swings in from the right of the picture
        cub.carrier.getWorldPosition(this.group.position);
        this.group.rotation.y = Math.atan2(camera.position.x - this.group.position.x, camera.position.z - this.group.position.z);
        this.group.position.y = this.top(cub) + 0.24;
        this.arm.rotation.z = rot;
        this.arm.scale.setScalar(size);
      }
    }
    if (this.fxAt < 1) {
      busy = true;
      this.fxAt = Math.min(1, this.fxAt + dt / 0.75);
      const k = this.fxAt, out = 1 - Math.pow(1 - k, 3);
      this.stars.forEach((s, i) => {
        const a = (i / this.stars.length) * Math.PI * 2 + 0.4;
        s.visible = !office.reduceMotion;
        s.position.set(Math.cos(a) * out * 0.85, 0.1 + out * 0.45 + Math.sin(a) * out * 0.3 - k * k * 0.35, Math.sin(a) * out * 0.4);
        s.scale.setScalar(0.2 * (1 - k * k) + 0.001);
      });
      const pop = office.reduceMotion ? 1 : easeOutBack(Math.min(1, k * 4));
      this.wordSprite.position.set(-0.85, 0.15 + (office.reduceMotion ? 0 : out * 0.25), 0.2);
      this.wordSprite.scale.set(1.15 * pop, 0.36 * pop, 1);
      this.wordSprite.material.opacity = k < 0.7 ? 1 : (1 - k) / 0.3;
      if (k >= 1) this.fx.visible = false;
    }
    return busy;
  },
};
mallet.init();
