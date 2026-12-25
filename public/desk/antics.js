// A desk, part 5: confetti, coffee, cooking, hatching and being hit with a hammer.

import * as THREE from 'three';
import { LEAD_W } from '../logic/layout.js';
import { pickLine, COFFEE, COOK, HATCHED, BONK_OFF_DUTY, CODEX_BONK, BONK_WORKING } from '../logic/lines.js';
import { easeOutBack } from '../logic/maths.js';
import { makeChefHat, makeFlames, flicker } from '../scene/cook.js';
import { clouds, confetti, sounds, floaters, kit } from '../scene/effects.js';
import { makeEgg, makeFeelers, makeCore } from '../scene/hive.js';
import { part, cylGeo, MUGS, DROP, MAT } from '../scene/parts.js';
import { kick, shadowsChanged } from '../scene/stage.js';
import { office } from '../state.js';
import { PERK_S, COOK_S, HATCH_S, RUSH_S } from './measures.js';

export const antics = {
  // its tests just ran: confetti, or a small rain cloud
  testsRan(r) {
    const now = performance.now() / 1000;
    const p = this.carrier.getWorldPosition(new THREE.Vector3());
    p.y = this.lift + 1.1;
    if (r.ok) { this.sadUntil = 0; clouds.end(this); this.cheerUntil = now + 2.4; confetti.burst(p, 46); sounds.play('pass', 3); if (office.reduceMotion) floaters.send('star', p, 1); }
    else { this.cheerUntil = 0; this.sadUntil = now + 7; clouds.over(this); sounds.play('fail', 3); }
    kick();
  },

  // a coffee on the house: also just for fun
  coffee() {
    const now = performance.now() / 1000;
    this.perkAt = now;
    this.perkUntil = now + PERK_S;
    this.sadUntil = 0;
    clouds.end(this); // coffee fixes everything
    if (!this.cup) {
      this.cup = part(cylGeo(0.06, 0.05, 0.12), MUGS[0], 0.17, 0.09, 0.06, this.worker.armR, false);
    }
    this.lastLine = pickLine(COFFEE, this.lastLine);
    this.say(this.lastLine, null, true);
    const p = this.carrier.getWorldPosition(new THREE.Vector3());
    p.y = this.lift + 1.0;
    floaters.send('heart', p, 3);
    setTimeout(kick, PERK_S * 1000 + 40);
    kick();
  },

  // chef's hat and flames: also just for fun
  cook() {
    this.cookUntil = performance.now() / 1000 + COOK_S;
    this.rushUntil = Math.max(this.rushUntil, this.cookUntil);
    this.sadUntil = 0;
    clouds.end(this);
    this.lastLine = pickLine(COOK, this.lastLine);
    this.say(this.lastLine, null, true);
    setTimeout(kick, COOK_S * 1000 + 40);
    kick();
  },

  tickCook(t, dt, fired) {
    const cooking = t < this.cookUntil && !fired;
    const hatGoal = (cooking || (this.swarming && !office.hive.has(this.key) && this.agent.status === 'working')) && !this.leaving && !fired ? 1 : 0;
    const heatGoal = cooking && !this.peeked ? 1 : 0;
    let busy = false;
    if (hatGoal && !this.hat) { this.hat = makeChefHat(kit, this.role === 'helper'); this.worker.torso.add(this.hat); }
    if (this.hatSize !== hatGoal) {
      this.hatSize = office.reduceMotion ? hatGoal : hatGoal ? Math.min(1, this.hatSize + dt / 0.3) : Math.max(0, this.hatSize - dt / 0.2);
      busy = true;
    }
    if (this.hat) { this.hat.visible = this.hatSize > 0; this.hat.scale.setScalar(Math.max(0.001, hatGoal ? easeOutBack(this.hatSize) : this.hatSize)); }
    if (heatGoal && !this.flames) { this.flames = makeFlames(kit); this.worker.root.add(this.flames); }
    if (this.heat !== heatGoal) this.heat = office.reduceMotion ? heatGoal : heatGoal ? Math.min(1, this.heat + dt / 0.35) : Math.max(0, this.heat - dt / 0.3);
    if (this.flames) {
      this.flames.visible = this.heat > 0;
      if (this.heat > 0) { flicker(this.flames, office.reduceMotion ? 0 : t, this.heat); if (!office.reduceMotion) busy = true; }
    }
    return busy;
  },

  // in an egg first: only for a helper that has just been hired
  layEgg() {
    if (office.reduceMotion || this.lead || this.egg) return;
    this.egg = makeEgg(kit);
    this.egg.position.y = this.st.lift;
    this.carrier.add(this.egg);
    this.hatchAt = performance.now() / 1000 + HATCH_S * (0.8 + (this.seed % 50) / 100);
    this.size = 0;
  },

  tickHive(t, dt, fired) {
    const on = office.hive.has(this.lead ? this.key : this.agent.parent) && !this.leaving && !fired;
    let busy = false;
    if (this.egg) {
      busy = true;
      const left = this.hatchAt - t;
      if (left > 0 && !fired) {
        // it shakes harder and harder
        const k = 1 - Math.min(1, left / HATCH_S);
        this.egg.rotation.z = Math.sin(t * 34 + this.seed) * 0.16 * k * k;
        this.egg.scale.set(1 + 0.05 * Math.sin(t * 9 + this.seed), 1 - 0.05 * Math.sin(t * 9 + this.seed), 1);
      } else {
        const k = Math.min(1, -left / 0.22);
        if (!this.size) { sounds.play('hatch', 0.09); if (this.seed % 9 === 0 && this.where === 'desk') this.say(HATCHED[this.seed % HATCHED.length], null, true); }
        this.size = Math.max(0.001, easeOutBack(k));
        this.egg.scale.set(1 + k * 0.5, Math.max(0.001, 1 - k), 1 + k * 0.5); // the shell falls flat
        if (k >= 1 || fired) { this.size = 1; this.egg.removeFromParent(); this.egg = null; }
      }
    }
    const grow = (was, goal) => (office.reduceMotion ? goal : goal > was ? Math.min(1, was + dt / 0.35) : Math.max(0, was - dt / 0.25));
    const goal = on && this.agent.status !== 'idle' ? 1 : 0;
    if (goal && !this.feelers) { this.feelers = makeFeelers(kit, this.role === 'helper'); this.worker.torso.add(this.feelers); }
    if (this.feelerSize !== goal) { this.feelerSize = grow(this.feelerSize, goal); busy = true; }
    if (this.feelers) { this.feelers.visible = this.feelerSize > 0 && !this.small; this.feelers.scale.setScalar(Math.max(0.001, easeOutBack(this.feelerSize))); }
    if (!this.lead) return busy;
    if (on && !this.core) { this.core = makeCore(kit); this.core.position.set(LEAD_W / 2 - 0.62, 0, 0.98); this.inner.add(this.core); }
    if (this.core && this.coreSize !== (on ? 1 : 0)) { this.coreSize = grow(this.coreSize, on ? 1 : 0); busy = true; shadowsChanged(); }
    if (this.core) {
      this.core.visible = this.coreSize > 0;
      const beat = office.reduceMotion ? 0 : Math.max(0, Math.sin(t * 3.2)) * 0.06; // a slow heartbeat
      const s = Math.max(0.001, easeOutBack(this.coreSize));
      this.core.scale.set(s * (1 + beat), s * (1 - beat * 0.6), s * (1 + beat));
    }
    return busy;
  },

  // a silly hammer hit: it looks alarmed, then very busy. Nothing reaches the real agent.
  bonked() {
    const t = performance.now() / 1000;
    this.hitAt = t;
    this.rushUntil = t + RUSH_S;
    this.lastLine = pickLine(this.agent.status !== 'working' ? BONK_OFF_DUTY : this.bot ? CODEX_BONK : BONK_WORKING, this.lastLine);
    this.say(this.lastLine, null, true);
    setTimeout(kick, RUSH_S * 1000 + 40);
    kick();
  },

  // two drops flying off a rushing worker
  tickSweat(t, on) {
    if (!on) { if (this.sweat) this.sweat.visible = false; return; }
    if (!this.sweat) {
      this.sweat = new THREE.Group();
      for (let i = 0; i < 2; i++) part(DROP, MAT.sweat, 0, 0, 0, this.sweat, false);
      this.worker.root.add(this.sweat);
    }
    this.sweat.visible = true;
    this.sweat.children.forEach((d, i) => {
      const k = (t * 1.7 + i * 0.5) % 1;
      const side = i ? 1 : -1;
      d.position.set(side * (0.3 + k * 0.35), 0.66 + Math.sin(k * Math.PI) * 0.22 - k * 0.1, 0.12);
      d.scale.setScalar(Math.max(0.001, 1 - k));
    });
  },
};
