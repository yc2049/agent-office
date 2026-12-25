// The room round the desks: carpet, skirting, a back wall with windows, plants and a doormat.
// It grows and shrinks with the office, and its light follows the clock.

// 0 by day, 1 at night, with an hour or two of dawn and dusk between. h: 0–24.
export function nightAt(h) {
  const ramp = (a, b) => Math.min(1, Math.max(0, (h - a) / (b - a)));
  return h < 12 ? 1 - ramp(6, 8) : ramp(17.5, 20);
}

const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
const css = (c) => `rgb(${c.join(',')})`;

export class Room {
  constructor(kit) {
    this.kit = kit;
    const { THREE, part, boxGeo, cylGeo, PLANE, LEAVES, MAT, std, bake, canvasTex, scene, UI_FONT, carpet } = kit;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.at = null; // { x0, x1, z0, z1, door } drawn now
    this.to = null; // … and where it is growing to

    this.carpet = carpet;
    this.floor = part(PLANE, new THREE.MeshStandardMaterial({ map: carpet, roughness: 1 }), 0, 0.001, 0, this.group, false);
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;

    const wood = std(0xd2b48a, 0.8), paint = std(0xf1f6f5, 0.95), panel = std(0x8fb3ad, 0.9);
    const bar = (mat) => part(boxGeo(1, 1, 1), mat, 0, 0, 0, this.group);
    this.wall = bar(paint);
    this.wainscot = bar(panel);
    this.rail = bar(wood);
    this.cap = bar(wood);
    this.skirts = [bar(wood), bar(wood), bar(wood), bar(wood)]; // left, right, front left, front right

    this.sky = canvasTex(256, 160);
    this.paneMat = new THREE.MeshBasicMaterial({ map: this.sky.t, toneMapped: false });
    const frame = new THREE.Group();
    part(boxGeo(2.3, 0.08, 0.1), MAT.board, 0, 0.7, 0, frame);
    part(boxGeo(2.4, 0.08, 0.2), MAT.board, 0, -0.7, 0.04, frame);
    part(boxGeo(0.08, 1.4, 0.1), MAT.board, -1.11, 0, 0, frame);
    part(boxGeo(0.08, 1.4, 0.1), MAT.board, 1.11, 0, 0, frame);
    part(boxGeo(0.05, 1.4, 0.07), MAT.board, 0, 0, 0, frame);
    const baked = bake(frame);
    this.windows = [];
    for (let i = 0; i < 16; i++) {
      const g = new THREE.Group();
      const pane = new THREE.Mesh(PLANE, this.paneMat);
      pane.scale.set(2.2, 1.36, 1);
      g.add(pane, i ? baked.clone() : baked);
      this.group.add(g);
      this.windows.push(g);
    }

    const plant = () => {
      const g = new THREE.Group();
      part(cylGeo(0.3, 0.22, 0.5, 12), MAT.pot, 0, 0.25, 0, g);
      for (const [x, y, z, s] of [[0, 0.95, 0, 2.6], [0.22, 1.35, 0.08, 1.9], [-0.2, 1.5, -0.05, 1.6]]) {
        const l = part(LEAVES, MAT.leaf, x, y, z, g);
        l.scale.setScalar(s);
        l.rotation.set(x * 9, y * 5, 1);
      }
      return bake(g);
    };
    this.plants = [plant(), plant(), plant()];
    this.group.add(...this.plants);

    const mat = canvasTex(256, 128);
    mat.g.fillStyle = '#2f5d66'; mat.g.fillRect(0, 0, 256, 128);
    mat.g.strokeStyle = '#bfd9d6'; mat.g.lineWidth = 5; mat.g.strokeRect(12, 12, 232, 104);
    mat.g.fillStyle = '#ffffff'; mat.g.font = `700 38px ${UI_FONT}`; mat.g.textAlign = 'center'; mat.g.textBaseline = 'middle';
    mat.g.fillText('WELCOME', 128, 67);
    mat.t.needsUpdate = true;
    this.mat = part(PLANE, new THREE.MeshStandardMaterial({ map: mat.t, roughness: 1 }), 0, 0.012, 0, this.group, false);
    this.mat.rotation.x = -Math.PI / 2;
    this.mat.scale.set(1.3, 0.65, 1);
    this.mat.receiveShadow = true;
    this.drawSky(0);
  }

  // b: the office's bounds; door: x of the walkway, where the room is open at the front
  set(b, door) {
    const to = { x0: b.minX - 0.4, x1: b.maxX + 0.7, z0: b.minZ - 0.3, z1: b.maxZ + 0.35, door };
    if (this.to && Object.keys(to).every((k) => Math.abs(to[k] - this.to[k]) < 1e-3)) return;
    this.to = to;
    if (!this.at || this.kit.reduced()) { this.at = { ...to }; this.place(); }
  }

  // the outline, for framing the whole office
  corners() {
    const { x0, x1, z0, z1 } = this.to;
    return [[x0, 0, z0], [x1, 0, z0], [x0, 0, z1], [x1, 0, z1], [x0, WALL_H, z0], [x1, WALL_H, z0]];
  }

  tick(dt) {
    if (!this.to) return false;
    let moving = false;
    for (const k of Object.keys(this.to)) {
      const d = this.to[k] - this.at[k];
      if (Math.abs(d) < 0.002) { this.at[k] = this.to[k]; if (d) moving = true; continue; }
      this.at[k] += d * (1 - Math.exp(-7 * dt));
      moving = true;
    }
    if (moving) this.place();
    return moving;
  }

  place() {
    const { x0, x1, z0, z1, door } = this.at;
    const w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const put = (m, x, y, z, sx, sy, sz) => { m.position.set(x, y, z); m.scale.set(sx, sy, sz); };
    this.floor.position.set(cx, 0.001, cz);
    this.floor.scale.set(w, d, 1);
    this.carpet.repeat.set(w / 2.5, d / 2.5);
    put(this.wall, cx, WALL_H / 2, z0 - 0.08, w + 0.32, WALL_H, 0.16);
    put(this.wainscot, cx, 0.42, z0 + 0.02, w, 0.84, 0.05);
    put(this.rail, cx, 0.86, z0 + 0.03, w, 0.06, 0.08);
    put(this.cap, cx, WALL_H + 0.03, z0 - 0.08, w + 0.4, 0.07, 0.24);
    put(this.skirts[0], x0 - 0.08, 0.1, cz, 0.16, 0.2, d);
    put(this.skirts[1], x1 + 0.08, 0.1, cz, 0.16, 0.2, d);
    const gap = 0.85; // the way in and out
    const a = Math.max(0.01, door - gap - x0 + 0.16), b = Math.max(0.01, x1 + 0.16 - door - gap);
    put(this.skirts[2], x0 - 0.16 + a / 2, 0.1, z1 + 0.08, a, 0.2, 0.16);
    put(this.skirts[3], x1 + 0.16 - b / 2, 0.1, z1 + 0.08, b, 0.2, 0.16);
    this.mat.position.set(door, 0.012, z1 - 0.35);
    const n = Math.min(this.windows.length, Math.max(1, Math.floor((w - 2.4) / 3.5)));
    this.windows.forEach((g, i) => {
      g.visible = i < n;
      g.position.set(cx + (i - (n - 1) / 2) * 3.5, 1.75, z0 + 0.03);
    });
    this.plants[0].position.set(x0 + 0.5, 0, z0 + 0.5);
    this.plants[1].position.set(x1 - 0.35, 0, z0 + 0.45);
    this.plants[2].position.set(x1 - 0.35, 0, z1 - 0.4);
    this.plants[2].scale.setScalar(0.8);
  }

  drawSky(night) {
    const { g, t, c } = this.sky;
    const dusk = 1 - Math.abs(night * 2 - 1); // strongest halfway
    const top = mix(mix([126, 184, 226], [22, 28, 58], night), [92, 86, 140], dusk * 0.6);
    const low = mix(mix([221, 238, 245], [52, 62, 104], night), [244, 164, 112], dusk * 0.85);
    const grad = g.createLinearGradient(0, 0, 0, c.height);
    grad.addColorStop(0, css(top));
    grad.addColorStop(1, css(low));
    g.fillStyle = grad;
    g.fillRect(0, 0, c.width, c.height);
    if (night > 0.6) {
      g.globalAlpha = (night - 0.6) / 0.4;
      g.fillStyle = '#fff';
      for (let i = 0; i < 26; i++) g.fillRect((i * 97) % 256, (i * 53) % 96, i % 5 ? 1.5 : 2.5, i % 5 ? 1.5 : 2.5);
      g.fillStyle = '#f7efcf';
      g.beginPath(); g.arc(196, 40, 14, 0, Math.PI * 2); g.fill();
      g.globalAlpha = 1;
    } else {
      g.fillStyle = `rgba(255,255,255,${0.75 * (1 - night)})`;
      for (const [x, y, s] of [[60, 50, 1], [170, 34, 0.7]]) for (const [dx, dy, r] of [[0, 0, 14], [16, -6, 17], [34, 0, 13]]) { g.beginPath(); g.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2); g.fill(); }
    }
    // a skyline, with lit windows at night
    for (let i = 0; i < 15; i++) {
      const x = i * 18 - 4, h = 22 + ((i * 37) % 38);
      g.fillStyle = css(mix([150, 172, 184], [28, 32, 58], night));
      g.fillRect(x, c.height - h, 16, h);
      if (night > 0.3) { g.fillStyle = `rgba(255,214,130,${night * 0.9})`; for (let k = 0; k < 5; k++) if ((i * 7 + k * 5) % 3) g.fillRect(x + 3 + (k % 2) * 6, c.height - h + 5 + k * 6, 3, 3); }
    }
    t.needsUpdate = true;
  }
}

export const WALL_H = 2.6;
