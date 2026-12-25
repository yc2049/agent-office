// The silly things: confetti, rain clouds, floating emoji, the office cat, the portrait of the
// employee of the day. Everything runs by elapsed time and only while something is happening.

const COLORS = ['#E07F52', '#F2C335', '#3F6FB5', '#2E8B6E', '#7A5BB5', '#E86A92'];

// ---- confetti: one pool of paper bits for the whole office ---------------------
export class Confetti {
  constructor({ THREE, PLANE, scene, kick, reduced }) {
    Object.assign(this, { kick, reduced, N: 260, next: 0, live: 0 });
    this.mesh = new THREE.InstancedMesh(PLANE, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false }), this.N);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.bits = Array.from({ length: this.N }, () => ({ life: 0 }));
    this.m = new THREE.Object3D();
    const c = new THREE.Color();
    for (let i = 0; i < this.N; i++) this.mesh.setColorAt(i, c.set(COLORS[i % COLORS.length]));
    scene.add(this.mesh);
  }
  burst(p, n = 40, power = 1) {
    if (this.reduced()) return;
    for (let i = 0; i < n; i++) {
      const b = this.bits[this.next = (this.next + 1) % this.N];
      const a = Math.random() * Math.PI * 2, s = (0.4 + Math.random() * 1.1) * power;
      Object.assign(b, { life: 1.6 + Math.random() * 0.9, x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * s, vz: Math.sin(a) * s, vy: (2.4 + Math.random() * 1.8) * power, spin: 4 + Math.random() * 9, turn: Math.random() * 6, size: 0.05 + Math.random() * 0.05 });
    }
    this.mesh.visible = true;
    this.live = 1;
    this.kick();
  }
  tick(dt) {
    if (!this.live) return false;
    let live = 0;
    for (let i = 0; i < this.N; i++) {
      const b = this.bits[i], m = this.m;
      if (b.life > 0) {
        live++;
        b.life -= dt;
        b.vy = Math.max(-1.1, b.vy - 6 * dt); // paper flutters down slowly
        const drag = Math.exp(-1.4 * dt);
        b.vx *= drag; b.vz *= drag;
        b.x += b.vx * dt; b.z += b.vz * dt;
        b.y = Math.max(0.02, b.y + b.vy * dt);
        b.turn += b.spin * dt * (b.y > 0.03 ? 1 : 0);
        m.position.set(b.x, b.y, b.z);
        m.rotation.set(b.y > 0.03 ? b.turn : -Math.PI / 2, b.turn * 0.7, 0);
        m.scale.setScalar(Math.max(0.0001, b.size * Math.min(1, b.life * 3)));
      } else m.scale.setScalar(0.0001);
      m.updateMatrix();
      this.mesh.setMatrixAt(i, m.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.live = live;
    this.mesh.visible = live > 0;
    return true;
  }
}

// ---- little pictures that float up and fade ----------------------------------------------
export class Floaters {
  constructor({ THREE, canvasTex, drawIcon, scene, kick, reduced }) {
    Object.assign(this, { THREE, canvasTex, drawIcon, kick, reduced, maps: new Map(), list: [] });
    for (let i = 0; i < 14; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthTest: false, toneMapped: false }));
      s.renderOrder = 12;
      s.visible = false;
      scene.add(s);
      this.list.push({ s, t: 1 });
    }
  }
  map(e) {
    if (!this.maps.has(e)) {
      const { g, t } = this.canvasTex(96, 96);
      this.drawIcon(g, e, 16, 16, 64, { heart: '#d8483c', star: '#e8a320' }[e] || '#1f2a30');
      t.needsUpdate = true;
      this.maps.set(e, t);
    }
    return this.maps.get(e);
  }
  send(pic, p, n = 3) {
    for (let i = 0; i < n; i++) {
      const f = this.list.find((q) => q.t >= 1);
      if (!f) break;
      const hadMap = !!f.s.material.map;
      f.s.material.map = this.map(pic);
      if (!hadMap) f.s.material.needsUpdate = true;
      Object.assign(f, { t: -i * 0.16, x: p.x + (i - (n - 1) / 2) * 0.26, y: p.y, z: p.z, sway: i * 2.1 });
      f.s.material.opacity = 0;
      f.s.visible = true;
    }
    this.kick();
  }
  tick(dt) {
    let busy = false;
    for (const f of this.list) {
      if (f.t >= 1) continue;
      busy = true;
      f.t += dt / 1.5;
      const k = Math.max(0, f.t), still = this.reduced();
      f.s.position.set(f.x + (still ? 0 : Math.sin(k * 5 + f.sway) * 0.07), f.y + (still ? 0.3 : k * 0.85), f.z);
      f.s.scale.setScalar(0.3 * (still ? 1 : Math.min(1, k * 6)) + 0.001);
      f.s.material.opacity = f.t <= 0 ? 0 : Math.min(1, (1 - k) * 2.5);
      if (f.t >= 1) f.s.visible = false;
    }
    return busy;
  }
}

// ---- a little rain cloud over someone whose tests just failed --------------------
export class Clouds {
  constructor(kit) { this.kit = kit; this.list = []; }
  over(who, seconds = 7) {
    const old = this.list.find((c) => c.who === who);
    const until = performance.now() + seconds * 1000;
    setTimeout(this.kit.kick, seconds * 1000 + 30);
    if (old) { old.until = until; this.kit.kick(); return; }
    const { THREE, part, std, bake, plain, scene } = this.kit;
    const g = new THREE.Group();
    const puffs = new THREE.Group();
    this.grey ||= std(0x8b93a3, 1, { flatShading: true });
    this.water ||= std(0x6fa8dc, 0.4);
    this.puff ||= new THREE.IcosahedronGeometry(0.2, 1);
    this.drop ||= new THREE.BoxGeometry(0.018, 0.1, 0.018);
    for (const [x, y, s] of [[-0.26, 0, 0.85], [0, 0.07, 1.25], [0.27, 0, 0.9]]) part(this.puff, this.grey, x, y, 0, puffs, false).scale.setScalar(s);
    g.add(plain(bake(puffs)));
    const drops = [];
    for (let i = 0; i < 6; i++) drops.push(part(this.drop, this.water, (i - 2.5) * 0.11, 0, (i % 3 - 1) * 0.1, g, false));
    scene.add(g);
    this.list.push({ who, g, drops, until, size: 0, t: 0 });
    this.kit.kick();
  }
  end(who) { for (const c of this.list) if (c.who === who) { c.until = 0; this.kit.kick(); } }
  tick(dt) {
    if (!this.list.length) return false;
    const still = this.kit.reduced(), now = performance.now();
    let busy = !still;
    for (const c of this.list) {
      c.t += dt;
      const was = c.size, goal = now < c.until && !c.who.gone && !c.who.leaving && !c.who.peeked ? 1 : 0;
      c.size = still ? goal : goal ? Math.min(1, c.size + dt / 0.35) : Math.max(0, c.size - dt / 0.3);
      if (c.size !== was) busy = true;
      if (!c.who.gone) c.who.carrier.getWorldPosition(c.g.position);
      c.g.position.y = c.who.lift + 1.75;
      const k = c.size;
      c.g.scale.setScalar(Math.max(0.001, k * k * (3 - 2 * k)));
      c.drops.forEach((d, i) => { d.visible = !still; const f = (c.t * 1.6 + i * 0.37) % 1; d.position.y = -0.2 - f * 0.65; });
    }
    this.list = this.list.filter((c) => {
      if (now < c.until && !c.who.gone && !c.who.leaving || c.size > 0) return true;
      c.g.traverse((o) => { if (o.userData.ownGeometry) o.geometry.dispose(); });
      c.g.removeFromParent();
      return false;
    });
    return busy;
  }
}

// ---- Semicolon, the office cat ---------------------------------------------------
// Naps on and round the lounge couch (lounge-local places nobody else sits on).
export const CAT_SPOTS = [
  { x: -2.6, y: 0.52, z: 1.9, yaw: 0.5 }, // couch arm
  { x: -2.55, y: 0.3, z: 2.5, yaw: 0.2 }, // side table
  { x: -2.6, y: 0.52, z: -0.7, yaw: 0.9 }, // the other arm
  { x: -3.0, y: 0.8, z: 0.6, yaw: 1.1 }, // on the backrest
];
export class Cat {
  constructor(kit, home) {
    this.kit = kit;
    const { THREE, part, boxGeo, std, bake, MAT } = kit;
    const fur = std(0x3b3a40, 0.9), white = std(0xf4efe8, 0.9), pink = std(0xe59a9a, 0.9), eye = std(0xb8d96a, 0.4);
    const B = (w, h, d, m, x, y, z, g) => part(boxGeo(w, h, d), m, x, y, z, g);
    this.root = new THREE.Group();
    const body = new THREE.Group();
    B(0.24, 0.17, 0.4, fur, 0, 0.095, -0.03, body);
    B(0.16, 0.12, 0.06, white, 0, 0.08, 0.17, body);
    B(0.07, 0.04, 0.09, white, -0.065, 0.02, 0.2, body);
    B(0.07, 0.04, 0.09, white, 0.065, 0.02, 0.2, body);
    this.root.add(bake(body));
    this.head = new THREE.Group();
    const h = new THREE.Group();
    B(0.19, 0.15, 0.15, fur, 0, 0, 0, h);
    B(0.09, 0.06, 0.03, white, 0, -0.035, 0.075, h);
    B(0.03, 0.02, 0.02, pink, 0, -0.012, 0.09, h);
    for (const s of [-1, 1]) { const e = B(0.055, 0.075, 0.03, fur, s * 0.062, 0.1, 0, h); e.rotation.z = -s * 0.25; }
    this.head.add(bake(h));
    const eyes = new THREE.Group();
    for (const s of [-1, 1]) B(0.028, 0.034, 0.012, eye, s * 0.05, 0.022, 0.077, eyes);
    this.eyes = bake(eyes);
    this.head.add(this.eyes);
    this.root.add(this.head);
    this.tail = new THREE.Group();
    this.tail.position.set(0.1, 0.05, -0.22);
    B(0.05, 0.05, 0.26, fur, 0, 0, -0.12, this.tail);
    B(0.05, 0.05, 0.06, white, 0, 0, -0.27, this.tail);
    this.root.add(this.tail);
    this.hit = part(boxGeo(0.6, 0.6, 0.7), MAT.hit, 0, 0.2, 0, this.root, false);
    this.hit.userData.cat = this;
    this.root.scale.setScalar(1.25);
    home.add(this.root);
    this.spot = 0;
    this.awake = 0; // 0 asleep … 1 head up, eyes open
    this.awakeUntil = 0;
    this.jump = null;
    this.sit();
  }
  sit() { const s = CAT_SPOTS[this.spot]; this.root.position.set(s.x, s.y, s.z); this.root.rotation.y = s.yaw; this.pose(); }
  pose() {
    const k = this.awake;
    this.head.position.set(0, 0.13 + k * 0.12, 0.2);
    this.head.rotation.x = (1 - k) * 0.35;
    this.eyes.scale.y = Math.max(0.12, k);
  }
  wake(ms) { this.awakeUntil = performance.now() + ms; this.kit.kick(); setTimeout(this.kit.kick, ms + 50); }
  pet() { this.wake(3500); }
  hop() {
    if (this.jump || this.kit.reduced()) return;
    const next = (this.spot + 1 + Math.floor(Math.random() * (CAT_SPOTS.length - 1))) % CAT_SPOTS.length;
    this.jump = { from: CAT_SPOTS[this.spot], to: CAT_SPOTS[next], k: -0.6 };
    this.spot = next;
    this.wake(3000);
  }
  tick(dt) {
    let busy = false;
    const goal = performance.now() < this.awakeUntil ? 1 : 0;
    if (goal && !this.kit.reduced()) busy = true; // the tail wags
    if (Math.abs(this.awake - goal) > 0.001) {
      this.awake = this.kit.reduced() ? goal : Math.abs(this.awake - goal) < 0.01 ? goal : this.awake + (goal - this.awake) * (1 - Math.exp(-9 * dt));
      this.pose();
      busy = true;
    }
    if (busy && !this.kit.reduced()) { this.wag = (this.wag || 0) + dt; this.tail.rotation.y = Math.sin(this.wag * 4) * 0.5 * this.awake; }
    if (this.jump) {
      busy = true;
      const j = this.jump;
      j.k += dt / 0.55;
      const k = Math.min(1, Math.max(0, j.k)), e = k * k * (3 - 2 * k);
      const a = Math.atan2(j.to.x - j.from.x, j.to.z - j.from.z);
      const turn = (from, to, q) => { let d = (to - from) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return from + d * q; };
      this.root.position.set(j.from.x + (j.to.x - j.from.x) * e, j.from.y + (j.to.y - j.from.y) * e + Math.sin(Math.PI * k) * 0.45, j.from.z + (j.to.z - j.from.z) * e);
      this.root.rotation.y = j.k < 0 ? turn(j.from.yaw, a, 1 + j.k / 0.6) : k > 0.6 ? turn(a, j.to.yaw, (k - 0.6) / 0.4) : a;
      if (j.k >= 1) { this.jump = null; this.sit(); }
    }
    return busy;
  }
}

// ---- employee of the day ----------------------------------------------------------
// Who used the most tools today: a framed portrait on an easel in the lounge.
export function employeeOfTheDay(agents) {
  let best = null;
  for (const a of agents) if (a.today > 0 && a.status !== 'fired' && (!best || a.today > best.today || (a.today === best.today && a.key < best.key))) best = a;
  return best;
}
export class Portrait {
  constructor(kit, home) {
    this.kit = kit;
    const { THREE, part, boxGeo, PLANE, MAT, bake, canvasTex } = kit;
    const g = new THREE.Group(), fx = new THREE.Group();
    g.position.set(-1.75, 0, -2.95);
    g.rotation.y = 0.12;
    for (const s of [-1, 1]) part(boxGeo(0.05, 1.7, 0.05), MAT.deskSide, s * 0.4, 0.85, -0.06, fx).rotation.z = s * -0.06;
    part(boxGeo(1.1, 0.05, 0.14), MAT.deskSide, 0, 0.5, 0, fx);
    part(boxGeo(1.12, 1.42, 0.06), MAT.tape, 0, 1.25, 0, fx);
    g.add(bake(fx));
    this.tex = canvasTex(320, 416);
    const pic = new THREE.Mesh(PLANE, new THREE.MeshBasicMaterial({ map: this.tex.t, toneMapped: false }));
    pic.scale.set(1.0, 1.3, 1);
    pic.position.set(0, 1.25, 0.035);
    g.add(pic);
    home.add(g);
    this.text = '';
  }
  // a: the agent, look: { role, cap } for its hat
  set(a, look) {
    const text = a ? `${a.title}|${a.today}|${look.role}|${look.cap}|${look.bot}` : '';
    if (text === this.text && this.drawn) return false;
    this.text = text;
    this.drawn = true;
    const { g, t, c } = this.tex, { UI_FONT, fitText } = this.kit;
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = '#cfe3df'; g.beginPath(); g.arc(160, 176, 104, 0, Math.PI * 2); g.fill();
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = '#1f5d62'; g.font = `800 25px ${UI_FONT}`;
    g.fillText('Employee of the day', 160, 38, 300);
    const X = 92, Y = 130, W = 136, H = 92; // the robot
    const bot = !!(a && look.bot);
    const [shell, tread, visor, trim, eye] = bot ? ['#3A4753', '#20272D', '#12181D', '#1F9C8B', '#5FF0D5'] : ['#E07F52', '#5A3426', '#33201A', '#FFE9CF', '#FFF0D6'];
    const box = (color, ...r) => { g.fillStyle = color; g.fillRect(...r); };
    box(tread, X + W - 26, Y - 36, 5, 36); box(trim === '#FFE9CF' ? '#F2BD3B' : trim, X + W - 31, Y - 46, 15, 15); // aerial
    for (const x of [-26, W]) { box(tread, X + x + (x < 0 ? 14 : 0), Y + 46, 12, 14); box(trim, X + x + (x < 0 ? 0 : 12), Y + 40, 14, 26); }
    box(shell, X, Y, W, H); box(visor, X + 15, Y + 14, W - 30, 44); box(trim, X + 48, Y + 70, 40, 7);
    box(tread, X - 4, Y + H - 4, W + 8, 10); for (const x of [6, W - 54]) box(tread, X + x, Y + H + 6, 48, 18);
    box(eye, X + 34, Y + 26, 18, 18); box(eye, X + 84, Y + 26, 18, 18);
    if (a && look.role === 'lead') { g.fillStyle = '#1f2a30'; g.fillRect(X - 6, Y - 14, W + 12, 11); g.fillRect(X - 14, Y - 6, 15, 44); g.fillRect(X + W - 1, Y - 6, 15, 44); }
    else if (a && look.role === 'helper') { g.fillStyle = look.cap; g.fillRect(X + 12, Y - 28, W - 24, 28); g.fillRect(X, Y - 4, W, 12); }
    else if (a) { g.strokeStyle = bot ? '#5FF0D5' : '#FFE9CF'; g.lineWidth = 5; for (const x of [43, 93]) { g.beginPath(); g.arc(X + x, Y + 35, 19, 0, Math.PI * 2); g.stroke(); } }
    g.fillStyle = '#1f2a30'; g.font = `700 27px ${UI_FONT}`;
    g.fillText(a ? fitText(g, a.title, 296) : 'Could be you!', 160, 322);
    g.fillStyle = '#5f6d73'; g.font = `500 23px ${UI_FONT}`;
    g.fillText(a ? `${a.today} tool call${a.today === 1 ? '' : 's'} today` : 'Most tools used today', 160, 362);
    t.needsUpdate = true;
    return true;
  }
}
