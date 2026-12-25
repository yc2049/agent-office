// A desk, part 3: body language.

import { office } from '../state.js';

export const posing = {
  // Body language: arms, legs, eyes and lean, for what it is doing right now.
  pose(t, dt, { walking, working, fired, rush, startled, sinceHit }) {
    const a = this.agent, c = this.worker;
    let busy = false;
    const act = a.activity;
    let torsoY = 0, tilt = 0, armL = 0, armR = 0, armLy = 0, armRy = 0, eyeS = 1, bob = 0, waddle = 0, legA = 0, legB = 0;
    if (!office.reduceMotion) {
      if (walking) {
        this.stepPhase += dt * Math.min(this.speed, 3.2) * 6;
        const ph = this.stepPhase;
        waddle = Math.sin(ph) * 0.13;
        bob = Math.abs(Math.sin(ph)) * 0.05;
        legA = Math.max(0, Math.sin(ph)) * 0.06;
        legB = Math.max(0, -Math.sin(ph)) * 0.06;
        armLy = Math.sin(ph) * 0.03;
        armRy = -Math.sin(ph) * 0.03;
      } else if (working && this.where === 'desk') {
        busy = true;
        const ph = (this.seed % 100) / 15;
        if (act === 'reading' || act === 'thinking' || act === 'planning') {
          torsoY = Math.sin(t * 2 + ph) * 0.01;
          tilt = Math.sin(t * 1.3 + ph) * 0.06;
        } else if (act === 'delegating' || act === 'reporting') {
          armR = 1.1 + Math.sin(t * 9 + ph) * 0.35;
          torsoY = Math.abs(Math.sin(t * 4.5 + ph)) * 0.015;
        } else if (act === 'browsing' || act === 'screenshot') {
          armRy = Math.sin(t * 5 + ph) * 0.015;
          armR = Math.max(0, Math.sin(t * 3 + ph)) * 0.25;
          torsoY = Math.sin(t * 2 + ph) * 0.008;
        } else {
          // typing (editing, terminal, testing, tools)
          armLy = Math.max(0, Math.sin(t * 15 + ph)) * 0.035;
          armRy = Math.max(0, Math.sin(t * 15 + ph + Math.PI)) * 0.035;
          torsoY = Math.abs(Math.sin(t * 7.5 + ph)) * 0.012;
        }
        if (t > this.blinkAt) { if (t > this.blinkAt + 0.12) this.blinkAt = t + 2.5 + ((this.seed + Math.floor(t)) % 30) / 10; else eyeS = 0.15; }
      }
      if (this.speechSprite.visible && !walking) {
        // talking with its hands
        busy = true;
        armR = 0.5 + Math.sin(t * 7 + this.seed) * 0.35;
        torsoY = Math.abs(Math.sin(t * 6)) * 0.02;
      }
      // a finished helper keeps its arms up
      if (a.status === 'done' && !this.lead && !walking && !this.speechSprite.visible) { armL = -1.05; armR = 1.05; }
      if (this.box) { armL = 0.15; armR = 0.15; }
      if (rush && !walking) {
        busy = true;
        const ph = t * 34;
        if (startled) {
          eyeS = 1.5;
          armL = -1.1 - Math.sin(ph) * 0.2;
          armR = 1.1 + Math.sin(ph) * 0.2;
        } else if (this.where === 'desk') {
          // typing like mad
          eyeS = 1.2;
          armL = armR = 0;
          armLy = Math.max(0, Math.sin(ph)) * 0.08;
          armRy = Math.max(0, -Math.sin(ph)) * 0.08;
          torsoY = Math.abs(Math.sin(ph / 2)) * 0.03;
          tilt = Math.sin(t * 13) * 0.05;
        } else {
          // off duty: runs on the spot
          legA = Math.max(0, Math.sin(ph * 0.7)) * 0.09;
          legB = Math.max(0, -Math.sin(ph * 0.7)) * 0.09;
          armL = -Math.sin(ph * 0.7) * 0.5;
          armR = Math.sin(ph * 0.7) * 0.5;
          torsoY = Math.abs(Math.sin(ph * 0.7)) * 0.04;
        }
      }
      const cheer = this.cheerUntil - t;
      if (cheer > 0 && !walking) {
        busy = true;
        const k = Math.sin((1.6 - cheer) / 1.6 * Math.PI * 3);
        armL = -1.2 - k * 0.3;
        armR = 1.2 + k * 0.3;
        torsoY = Math.abs(k) * 0.06;
      } else if (t < this.perkUntil && !walking && !startled) {
        // a sip, then a happy little dance
        busy = true;
        const s = t - this.perkAt;
        if (s < 1.6) { armR = 1.0; tilt = -0.1 * Math.sin((s / 1.6) * Math.PI); eyeS = 0.25; }
        else { armR = 0.4; armL = 0.4; tilt = Math.sin(t * 6) * 0.09; torsoY = Math.abs(Math.sin(t * 6)) * 0.04; }
      } else if (t < this.sadUntil && !walking) {
        busy = true;
        armL = armR = -0.35;
        tilt = Math.sin(t * 1.5) * 0.03;
        torsoY = -0.025;
        eyeS = 0.6;
      }
    }
    if (this.tickCook(t, dt, fired)) busy = true;
    if (this.tickHive(t, dt, fired)) busy = true;
    if (this.cup) this.cup.visible = t < this.perkUntil && !this.box;
    if (a.status === 'idle') eyeS = 0.35;
    // squashed by the hammer, then wobbles back
    if (sinceHit < 0.8 && !office.reduceMotion) {
      const k = 0.45 * Math.exp(-7 * sinceHit) * Math.cos(20 * sinceHit);
      c.root.scale.set(this.scale * (1 + k * 0.6), this.scale * (1 - k), this.scale * (1 + k * 0.6));
      busy = true;
    } else c.root.scale.setScalar(this.scale * this.size);
    this.tickSweat(t, rush && !office.reduceMotion);
    if (rush && !office.reduceMotion) busy = true;
    this.bob = bob;
    c.root.position.y = this.lift + bob;
    c.root.rotation.z = waddle;
    c.legsA.position.y = legA;
    c.legsB.position.y = legB;
    c.torso.position.y = torsoY;
    c.torso.rotation.z = tilt;
    c.armL.rotation.z = -armL;
    c.armR.rotation.z = armR;
    c.armL.position.y = 0.3 + armLy;
    c.armR.position.y = 0.3 + armRy;
    c.eyes.scale.y = eyeS;
    return busy;
  },
};
