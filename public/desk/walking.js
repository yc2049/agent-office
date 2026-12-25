// A desk, part 4: the walk to the lounge, back, and out of the door.

import { routeToLounge, routeOut, routeToDesk, routeInLounge } from '../logic/layout.js';
import { pickLine, CODEX_FIRED, FIRED } from '../logic/lines.js';
import { makeBox } from '../scene/characters.js';
import { sounds } from '../scene/effects.js';
import { lounge } from '../scene/lounge.js';
import { scene, kick, shadowsChanged } from '../scene/stage.js';
import { office, emit } from '../state.js';
import { WALK_SPEED, tmpA } from './measures.js';

export const walking = {
  detach() {
    if (this.carrier.parent !== scene) scene.attach(this.carrier);
  },

  startPath(points) {
    this.detach();
    this.path = points.map((q) => ({ x: q.x, z: q.z, lift: q.lift ?? 0 }));
    // stroll at walking pace, but never take more than ~6 s to get anywhere
    let len = 0, px = this.carrier.position.x, pz = this.carrier.position.z;
    for (const q of this.path) { len += Math.hypot(q.x - px, q.z - pz); px = q.x; pz = q.z; }
    this.speed = Math.max(WALK_SPEED * (this.lead ? 1 : 1.12), len / 6);
    this.routeX = this.dest === 'desk' ? this.target.x : NaN;
    this.routeZ = this.dest === 'desk' ? this.target.z : NaN;
    const wasInLounge = this.where === 'lounge';
    this.where = 'walk';
    if (wasInLounge) this.drawBubble();
    this.beginSegment();
    kick();
  },

  beginSegment() {
    const p = this.carrier.position;
    const q = this.path[0];
    this.seg = { lift: this.lift, len: Math.max(1e-4, Math.hypot(q.x - p.x, q.z - p.z)) };
  },

  walk(dt) {
    const p = this.carrier.position;
    if (office.reduceMotion) {
      const q = this.path[this.path.length - 1];
      p.x = q.x; p.z = q.z; this.lift = q.lift;
      this.path = null;
      this.arrive();
      return;
    }
    let move = this.speed * dt;
    while (move > 0 && this.path) {
      const q = this.path[0];
      const dx = q.x - p.x, dz = q.z - p.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.02) this.walkYaw = Math.atan2(dx, dz);
      if (d <= move) {
        p.x = q.x; p.z = q.z; this.lift = q.lift;
        move -= d;
        this.path.shift();
        // off its old lounge spot now: someone else may take it
        if (this.spotToFree) { lounge.release(this, this.spotToFree); this.spotToFree = null; }
        if (!this.path.length) { this.path = null; this.arrive(); }
        else this.beginSegment();
      } else {
        p.x += (dx / d) * move;
        p.z += (dz / d) * move;
        move = 0;
        const done = Math.min(1, Math.max(0, 1 - Math.hypot(q.x - p.x, q.z - p.z) / this.seg.len));
        // hop on or off a stool or couch: a little arc between heights
        this.lift = this.seg.lift + (q.lift - this.seg.lift) * done + (q.lift !== this.seg.lift ? Math.sin(Math.PI * done) * 0.28 : 0);
      }
    }
  },

  arrive() {
    if (this.dest === 'desk') {
      this.inner.attach(this.carrier);
      this.carrier.position.set(this.st.x, 0, this.st.z);
      this.carrier.scale.setScalar(1);
      this.lift = this.st.lift;
      this.where = 'desk';
      this.drawBubble();
    } else if (this.dest === 'out') {
      this.where = 'gone';
      this.carrier.visible = false;
    } else {
      this.where = 'lounge';
      this.onBreak = true;
      this.drawBubble();
      this.nextEventAt = performance.now() / 1000 + 2 + Math.random() * 5;
    }
    shadowsChanged();
    if (office.selected === this.key) emit('desk-changed', this);
  },

  goLounge() {
    this.dest = 'lounge';
    if (this.spotToFree) { lounge.release(this, this.spotToFree); this.spotToFree = null; }
    this.spot = lounge.claim(this);
    const atDesk = this.where === 'desk';
    this.detach();
    const p = this.carrier.position;
    this.startPath(routeToLounge({ desk: { x: this.target.x, z: this.target.z, role: this.role }, from: p, atDesk, walkX: office.walkX, lounge: lounge.target, spot: { x: lounge.spotWorld(this.spot, tmpA).x, z: tmpA.z, lift: this.spot.lift, yaw: this.spot.yaw } }));
  },

  // fired: packs a box and walks out
  goOut() {
    this.dest = 'out';
    const spot = this.where === 'lounge' ? this.spot : null;
    if (this.spotToFree && this.spotToFree !== spot) lounge.release(this, this.spotToFree);
    this.spotToFree = spot;
    if (!spot) lounge.release(this);
    this.spot = null;
    this.onBreak = false;
    this.faceYaw = null;
    this.rushUntil = 0;
    const atDesk = this.where === 'desk';
    this.detach();
    this.box = makeBox();
    this.worker.torso.add(this.box);
    const from = this.carrier.position;
    this.startPath(routeOut({ desk: { x: this.target.x, z: this.target.z, role: this.role }, from, atDesk, lift: spot ? spot.lift : 0, facing: spot ? spot.yaw : 0, walkX: office.walkX, lounge: lounge.target, exitZ: office.bounds.maxZ + 3 }));
    this.say(pickLine(this.bot ? CODEX_FIRED : FIRED), null, true);
    sounds.play('fired', 3);
    if (office.selected === this.key) emit('desk-changed', this);
  },

  goDesk() {
    this.dest = 'desk';
    const spot = this.spot;
    const seated = this.where === 'lounge' && spot; // standing or sitting on its spot (not mid-walk)
    // keep the spot until it has walked off it, so nobody lands on top of it
    if (this.spotToFree && this.spotToFree !== spot) lounge.release(this, this.spotToFree);
    if (spot && this.where !== 'desk') this.spotToFree = spot; else lounge.release(this);
    this.spot = null;
    this.onBreak = false;
    this.faceYaw = null;
    this.hideSpeech();
    if (this.where === 'desk') return;
    this.walkHome(seated ? spot.lift : 0, seated ? spot.yaw : 0);
    if (office.selected === this.key) emit('desk-changed', this);
  },

  walkHome(lift = 0, facing = 0) {
    const pts = routeToDesk({ desk: { x: this.target.x, z: this.target.z, role: this.role }, from: this.carrier.position, lift, facing, walkX: office.walkX, lounge: lounge.target });
    this.startPath(pts);
  },

  // straight into the lounge, no walk (for workers already on a break when the page opens)
  placeInLounge(spot = null) {
    this.dest = 'lounge';
    this.spot = spot || lounge.claim(this);
    this.detach();
    const sp = lounge.spotWorld(this.spot, tmpA);
    this.carrier.position.set(sp.x, 0, sp.z);
    this.lift = this.spot.lift;
    this.facing = this.spot.yaw;
    this.where = 'lounge';
    this.onBreak = true;
    this.drawBubble();
    this.nextEventAt = performance.now() / 1000 + 1 + Math.random() * 8;
  },

  wander() {
    const next = lounge.claim(this, this.spot);
    if (!next || next === this.spot) return false;
    const old = this.spot;
    this.spotToFree = old;
    this.spot = next;
    this.faceYaw = null;
    const sp = lounge.spotWorld(next, tmpA);
    this.startPath(routeInLounge({ from: this.carrier.position, lift: old.lift, facing: old.yaw, lounge: lounge.target, spot: { x: sp.x, z: sp.z, lift: next.lift, yaw: next.yaw } }));
    return true;
  },
};
