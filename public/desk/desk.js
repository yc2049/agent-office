// One desk with its worker or robot. The rest of it is split by topic over the files next to this one.

import * as THREE from 'three';
import { seatFor } from '../logic/layout.js';
import { statusOf } from '../logic/look.js';
import { hash, easeOutBack, damp, angleTo } from '../logic/maths.js';
import { roleOf, ROLE } from '../logic/roles.js';
import { isPennant } from '../scene/characters.js';
import { sounds } from '../scene/effects.js';
import { lounge, chatQueue } from '../scene/lounge.js';
import { BAKED, glowMat, MAT, MUGS } from '../scene/parts.js';
import { kick, shadowsChanged, camera } from '../scene/stage.js';
import { office } from '../state.js';
import { antics } from './antics.js';
import { building } from './building.js';
import { FACE_MONITOR, LOUNGE_DELAY, tmpA, tmpB, ADVISOR_LAPTOP, MONITOR_POS, ADVISOR_LAPTOP_YAW, MONITOR_YAW, LAPTOP, SCREEN } from './measures.js';
import { paintQueue, painting } from './painting.js';
import { posing } from './posing.js';
import { walking } from './walking.js';

export class Cubicle {
  constructor(agent) {
    this.key = agent.key;
    this.role = roleOf(agent);
    this.lead = this.role === 'lead';
    this.due = new Set(); // what still has to be drawn, see paint()
    this.bot = agent.tool === 'codex';
    this.st = seatFor(this.role); // where its seat is, and how it hops off
    this.homeYaw = this.role === 'advisor' ? 0 : FACE_MONITOR; // advisors always face you
    this.model = agent.model || '';
    this.seed = hash(agent.key);
    this.group = new THREE.Group();
    this.inner = new THREE.Group();
    this.group.add(this.inner);
    this.appear = office.reduceMotion ? 1 : 0;
    this.leaving = false;
    this.gone = false;
    this.target = new THREE.Vector3();
    this.placed = false;
    this.facing = this.homeYaw;
    this.flash = 0;
    this.blinkAt = 2 + (this.seed % 400) / 100;
    this.cheerUntil = 0;
    this.agent = null;
    this.hover = false;
    this.img = null;
    this.imgVer = 0;
    this.fresh = true;
    this.build();
    this.update(agent);
  }

  update(a) {
    const prev = this.agent;
    this.agent = a;
    if (!prev || prev.title !== a.title || prev.status !== a.status || prev.firing !== a.firing || prev.model !== a.model || prev.project !== a.project) this.paint('drawSign', !prev);
    if (!prev || prev.activity !== a.activity || prev.status !== a.status || prev.firing !== a.firing) this.paint('drawBubble', !prev);
    if (!prev || prev.rev !== a.rev || prev.status !== a.status || prev.shot !== a.shot) this.paint('drawScreen', !prev);
    if (prev && prev.shot !== a.shot && a.shot && !office.reduceMotion) { this.flash = 1; this.flashMesh.visible = true; }
    if (prev && a.tests && (!prev.tests || prev.tests.ts !== a.tests.ts) && Date.now() - a.tests.ts < 60e3) this.testsRan(a.tests);
    if (prev && prev.status === 'working' && (a.status === 'done' || a.status === 'waiting')) sounds.play(this.bot ? 'chime' : 'done', 2);
    if (prev && prev.shot !== a.shot && a.shot && office.selected === this.key) sounds.play('shutter', 1);
    if (prev && prev.status !== 'done' && a.status === 'done') this.cheerUntil = performance.now() / 1000 + 1.6;
    if (!prev || (prev.status === 'working') !== (a.status === 'working')) {
      this.statusSince = performance.now() / 1000;
      if (a.status !== 'working') setTimeout(kick, LOUNGE_DELAY * 1000 + 60);
    }
    this.tileColor.setHex(statusOf(a).floor);
    kick();
  }

  // Sending one picture to the graphics card takes about 2 ms, and a swarm changes dozens at once.
  paint(what, now) {
    if (now || office.selected === this.key) { this[what](); return; }
    if (this.due.has(what)) return;
    this.due.add(what);
    paintQueue.push([this, what]);
  }

  // Returns true while something on this desk still moves.
  tick(t, dt) {
    let busy = false;
    const a = this.agent;
    const working = a.status === 'working';
    const c = this.worker;

    // enter / leave
    if (this.leaving) {
      this.appear = office.reduceMotion ? 0 : Math.max(0, this.appear - dt / 0.3);
      if (this.appear <= 0) this.gone = true;
      busy = true;
    } else if (this.appear < 1) {
      this.appear = Math.min(1, this.appear + dt / 0.45);
      busy = true;
    }
    const s = this.leaving ? this.appear : easeOutBack(this.appear);
    this.inner.scale.setScalar(Math.max(0.001, s));

    // slide to new place
    if (this.group.position.distanceToSquared(this.target) > 1e-6) {
      if (office.reduceMotion || !this.placed) this.group.position.copy(this.target);
      else {
        this.group.position.x = damp(this.group.position.x, this.target.x, 7, dt);
        this.group.position.z = damp(this.group.position.z, this.target.z, 7, dt);
      }
      this.placed = true;
      busy = true;
      shadowsChanged();
    }

    // floor tint
    const tc = this.tileMat.color;
    if (Math.abs(tc.r - this.tileColor.r) + Math.abs(tc.g - this.tileColor.g) + Math.abs(tc.b - this.tileColor.b) > 0.003) {
      tc.lerp(this.tileColor, office.reduceMotion ? 1 : 1 - Math.exp(-6 * dt));
      busy = true;
    }
    this.tileMat.emissive.setScalar(this.hover ? 0.07 : 0);

    const signGoal = office.selected === this.key && office.peekView === 'screen' ? 0 : 1; // see also peeked
    if (this.signShown !== signGoal) {
      this.signShown = office.reduceMotion || Math.abs(this.signShown - signGoal) < 0.004 ? signGoal : damp(this.signShown, signGoal, 9, dt);
      this.signGroup.position.y = (this.signShown - 1) * this.signDrop;
      this.signGroup.visible = this.signShown > 0.01;
      busy = true;
    }

    // where the worker should be: at its desk while working, on a break in the lounge otherwise
    if (this.carrier.parent !== this.inner) this.carrier.scale.setScalar(Math.max(0.001, s));
    const fired = a.status === 'fired';
    const wantLounge = !this.leaving && !fired && a.status !== 'working' && t - this.statusSince > LOUNGE_DELAY;
    if (fired) { if (this.dest !== 'out' && !this.leaving) this.goOut(); }
    else if (wantLounge && this.dest !== 'lounge') this.goLounge();
    else if (!wantLounge && this.dest !== 'desk' && !this.leaving) this.goDesk();
    if (this.where === 'lounge' && !this.path && this.spot) {
      const sp = lounge.spotWorld(this.spot, tmpA);
      if (Math.hypot(sp.x - this.carrier.position.x, sp.z - this.carrier.position.z) > 1e-4) { this.carrier.position.x = sp.x; this.carrier.position.z = sp.z; busy = true; }
    }
    if (this.path && this.dest === 'desk' && (this.routeX !== this.target.x || this.routeZ !== this.target.z)) this.walkHome();
    const walking = !!this.path;
    const sinceHit = t - this.hitAt;
    const rush = t < this.rushUntil && !fired;
    const startled = sinceHit < 1.3 && !fired;
    if (walking) { this.walk(rush ? dt * 1.8 : dt); busy = true; }

    // facing: the monitor while working, the way it walks, its spot or chat partner in the lounge
    let goal;
    if (walking) goal = this.walkYaw;
    else if (startled) goal = Math.atan2(camera.position.x - this.carrier.getWorldPosition(tmpB).x, camera.position.z - tmpB.z); // "who did that?!"
    else if (this.where === 'lounge') goal = this.faceYaw ?? (this.spot ? this.spot.yaw : 0);
    else goal = working ? this.homeYaw : 0;
    const diff = angleTo(this.facing, goal);
    if (Math.abs(diff) > 0.002) {
      this.facing = office.reduceMotion ? goal : this.facing + diff * (1 - Math.exp(-(walking || rush ? 12 : 5) * dt));
      busy = true;
    }
    c.root.rotation.y = this.facing;

    if (this.pose(t, dt, { walking, working, fired, rush, startled, sinceHit })) busy = true;

    // speech bubble pops in
    if (this.speechSprite.visible && this.speechAppear < 1) {
      this.speechAppear = office.reduceMotion ? 1 : Math.min(1, this.speechAppear + dt / 0.18);
      const k = easeOutBack(this.speechAppear);
      this.speechSprite.scale.set(2.0 * k, 0.625 * k, 1);
      busy = true;
    }
    this.speechSprite.position.y = this.lift + this.bubbleY + 0.5;
    this.bubbleSprite.position.y = this.lift + this.bob + this.bubbleY + (working && this.where === 'desk' && !office.reduceMotion ? Math.sin(t * 2.2 + this.seed) * 0.03 : 0);
    // while you peek at a desk, bubbles float in front of its screen; the panel says the same
    const bubbleGoal = office.selected && (office.peekView === 'screen' || office.selected === this.key) ? 0 : 1;
    this.speechSprite.material.opacity = office.selected && office.peekView === 'screen' ? 0 : 1;
    const bm = this.bubbleSprite.material;
    if (Math.abs(bm.opacity - bubbleGoal) > 0.01) { bm.opacity = office.reduceMotion ? bubbleGoal : damp(bm.opacity, bubbleGoal, 10, dt); busy = true; }
    else bm.opacity = bubbleGoal;
    this.bubbleSprite.visible = bm.opacity > 0.01 && this.size > 0.5;

    // screenshot flash
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 3);
      this.flashMat.opacity = this.flash * 0.85;
      this.flashMesh.visible = this.flash > 0;
      busy = true;
    }
    return busy;
  }

  // you are looking at its screen: nothing may hang in front of it
  get peeked() { return office.selected === this.key && office.peekView === 'screen' && this.where === 'desk'; }

  // What a peek has to show, in world coordinates: the whole screen, and the worker at it.
  peekPoints() {
    const adv = this.role === 'advisor';
    const at = adv ? ADVISOR_LAPTOP : MONITOR_POS, yaw = adv ? ADVISOR_LAPTOP_YAW : MONITOR_YAW, S = adv ? LAPTOP : SCREEN;
    const z = adv ? LAPTOP.z : 0, pts = [];
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const x = sx * (S.w / 2 + 0.04), y = S.y + sy * (S.h / 2 + 0.05);
      pts.push([this.target.x + at.x + x * Math.cos(yaw) + z * Math.sin(yaw), at.y + y, this.target.z + at.z - x * Math.sin(yaw) + z * Math.cos(yaw)]);
    }
    if (adv) return pts.map(([x, y, z2]) => [this.target.x + at.x + (x - this.target.x - at.x) * 1.35, y, z2]); // a bit of the table round it
    const head = this.st.lift + 0.62 * ROLE[this.role].scale;
    for (const sx of [-1, 1]) pts.push([this.target.x + this.st.x + sx * 0.42, head - 0.2, this.target.z + this.st.z]);
    return pts;
  }
  // Far away, a helper at work turns its back and its arms are 3 px wide: leave out what you cannot see.
  // With 128 desks that is a fifth of everything there is to draw.
  detail(far) {
    const small = far && !this.lead && this.where === 'desk' && this.agent.status === 'working';
    if (small === this.small) return;
    this.small = small;
    const c = this.worker;
    c.eyes.visible = c.armL.visible = c.armR.visible = !small;
    if (this.feelers) this.feelers.visible = this.feelerSize > 0 && !small;
  }

  dispose() {
    this.gone = true;
    lounge.release(this);
    for (let i = chatQueue.length - 1; i >= 0; i--) if (chatQueue[i].who === this || chatQueue[i].to === this) chatQueue.splice(i, 1);
    if (this.carrier.parent !== this.inner) this.inner.add(this.carrier);
    this.group.traverse((o) => {
      if (o.userData.ownGeometry) o.geometry.dispose();
      if (o.material && o.material !== BAKED && !isPennant(o.material) && o.material !== glowMat && !Object.values(MAT).includes(o.material) && !MUGS.includes(o.material)) {
        if (o.material.map) o.material.map.dispose();
        o.material.dispose();
      }
    });
    this.group.removeFromParent();
  }
}
Object.assign(Cubicle.prototype, building, painting, posing, walking, antics);
