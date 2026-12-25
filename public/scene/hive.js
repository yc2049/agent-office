// What zerging looks like: goo that spreads from the lead's desk, eggs the helpers hatch from,
// feelers on everyone, and a hive core beside the lead. All our own shapes.

const VERT = `
varying vec2 vP;
uniform vec2 uSize;
void main() {
  vP = position.xy * uSize;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const FRAG = `
varying vec2 vP;
uniform vec2 uSize, uFrom;
uniform float uGrow, uNight, uSeed;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21) + uSeed); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float lumps(vec2 p) { return noise(p * 1.5) * 0.62 + noise(p * 3.7 + 7.0) * 0.38; }
void main() {
  float n = lumps(vP);
  // inside the crew's floor, with a ragged edge
  vec2 q = abs(vP) - uSize * 0.5 + 1.15;
  float out_ = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
  float rim = 0.75 - out_ + (n - 0.5) * 1.1;
  // how far it has come from the lead
  float reach = uGrow * (length(uSize) + 1.5);
  float front = reach - distance(vP, uFrom) + (n - 0.5) * 2.4;
  float body = min(rim, front);
  float cover = smoothstep(0.0, 0.07, body);
  if (cover < 0.01) discard;
  float lit = lumps(vP + vec2(0.05, 0.07)) - n; // light from the upper right, like the sun
  float thick = smoothstep(0.40, 0.56, n);
  vec3 col = mix(vec3(0.42, 0.23, 0.58), vec3(0.27, 0.11, 0.40), thick);
  col += smoothstep(0.02, 0.10, -lit) * vec3(0.30, 0.20, 0.36) * thick;
  col = mix(col, vec3(0.17, 0.06, 0.27), (1.0 - smoothstep(0.05, 0.28, body)) * 0.65); // a darker lip
  col *= mix(1.0, 0.45, uNight);
  gl_FragColor = vec4(col, cover * mix(0.26, 0.92, max(thick, 1.0 - smoothstep(0.05, 0.3, body))));
  #include <colorspace_fragment>
}`;

export class Creep {
  constructor(kit, seed) {
    const { THREE, PLANE } = kit;
    this.kit = kit;
    this.u = { uSize: { value: new THREE.Vector2(1, 1) }, uFrom: { value: new THREE.Vector2() }, uGrow: { value: 0 }, uNight: { value: 0 }, uSeed: { value: (seed % 97) / 97 } };
    this.mat = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false });
    this.mesh = new THREE.Mesh(PLANE, this.mat);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.renderOrder = 1; // under the crew's name
    this.grow = 0;
  }
  // w, d: the crew's floor; it starts under the lead, at the front left
  fit(w, d, pitch) {
    const W = w + 2, D = d + 1.5;
    this.mesh.scale.set(W, D, 1);
    this.mesh.position.set(w / 2, 0.015, -(d - pitch) / 2 - 0.25);
    this.u.uSize.value.set(W, D);
    this.u.uFrom.value.set(-W / 2 + 2.6, -D / 2 + 2.2);
  }
  // on: spread; off: dry up. true while it moves
  tick(dt, on, night) {
    this.u.uNight.value = Math.max(0, night);
    const goal = on ? 1 : 0;
    if (this.grow === goal) return false;
    this.grow = this.kit.reduced() ? goal : on ? Math.min(1, this.grow + dt / 6) : Math.max(0, this.grow - dt / 1.4);
    this.u.uGrow.value = this.grow;
    this.mesh.visible = this.grow > 0;
    return true;
  }
  dispose() { this.mat.dispose(); this.mesh.removeFromParent(); }
}

// The goo's shader takes a graphics card up to a third of a second to prepare. Do that in the background
// soon after the office opens, and keep it, so the first zerg doesn't stutter. `others`: more that shows up later.
let warm = null;
export function warmUp(kit, renderer, camera, scene, others) {
  if (warm) return;
  warm = new Creep(kit, 1);
  for (const o of [warm.mesh, ...others]) renderer.compileAsync(o, camera, scene).catch(() => {});
}

const goo = (kit) => kit.goo || (kit.goo = {
  shell: kit.std(0x7b4a9e, 0.35), spot: kit.std(0xb9d65c, 0.4), dark: kit.std(0x3d1d57, 0.45),
  ball: new kit.THREE.IcosahedronGeometry(1, 2), knob: new kit.THREE.IcosahedronGeometry(1, 1), spike: new kit.THREE.ConeGeometry(0.5, 1, 6),
});

// Every egg is the same shape, and so is every set of feelers: build it once, then share it.
const shapes = new Map();
function shared(key, make) {
  if (!shapes.has(key)) { const m = make(); m.userData.ownGeometry = false; shapes.set(key, m); }
  return shapes.get(key).clone();
}

// An egg the size of a helper, on its stool.
export const makeEgg = (kit) => shared('egg', () => buildEgg(kit));
function buildEgg(kit) {
  const { THREE, part, bake, plain } = kit, m = goo(kit), g = new THREE.Group();
  part(m.ball, m.shell, 0, 0.36, 0, g, false).scale.set(0.3, 0.4, 0.28);
  for (const [x, y, z, r] of [[0.17, 0.5, 0.17, 0.07], [-0.15, 0.36, 0.23, 0.085], [0.08, 0.22, 0.25, 0.06], [-0.22, 0.58, 0.08, 0.05], [0.26, 0.32, 0.06, 0.06]]) part(m.knob, m.spot, x, y, z, g, false).scale.setScalar(r);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 + 0.3, s = part(m.knob, m.dark, Math.cos(a) * 0.24, 0.04, Math.sin(a) * 0.22, g, false); s.scale.set(0.12, 0.06, 0.12); }
  return plain(bake(g));
}

// Two feelers on its head and four little legs that stick out of its back.
export const makeFeelers = (kit, capped) => shared('feelers' + !!capped, () => buildFeelers(kit, capped));
function buildFeelers(kit, capped) {
  const { THREE, part, boxGeo, bake, plain } = kit, m = goo(kit), g = new THREE.Group(), y = capped ? 0.74 : 0.6;
  for (const s of [-1, 1]) {
    const low = part(boxGeo(0.03, 0.2, 0.03), m.dark, s * 0.13, y + 0.09, 0.04, g, false);
    low.rotation.z = -s * 0.35;
    const high = part(boxGeo(0.03, 0.16, 0.03), m.dark, s * 0.23, y + 0.22, 0.07, g, false);
    high.rotation.z = -s * 0.95;
    part(m.knob, m.spot, s * 0.31, y + 0.27, 0.08, g, false).scale.setScalar(0.045);
    for (const [dy, up] of [[0.4, 0.5], [0.22, 0.15]]) {
      const leg = part(boxGeo(0.26, 0.035, 0.035), m.shell, s * 0.38, dy + up * 0.16, -0.26, g, false);
      leg.rotation.z = s * (0.35 + up);
      const tip = part(boxGeo(0.035, 0.18, 0.035), m.dark, s * 0.51, dy + up * 0.2, -0.26, g, false);
      tip.rotation.z = -s * 0.2;
    }
  }
  return plain(bake(g));
}

// The hive core: a mound with spikes and glowing spots, by the front of the lead's desk.
export function makeCore(kit) {
  const { THREE, part, bake } = kit, m = goo(kit), g = new THREE.Group();
  part(m.ball, m.shell, 0, 0.1, 0, g).scale.set(0.42, 0.42, 0.4);
  part(m.ball, m.dark, 0, 0.02, 0, g).scale.set(0.56, 0.12, 0.54);
  for (const [a, lean] of [[0.3, 0.75], [1.6, 0.7], [2.9, 0.8], [4.1, 0.65], [5.3, 0.8]]) {
    const s = part(m.spike, m.dark, Math.cos(a) * 0.36, 0.3, Math.sin(a) * 0.34, g);
    s.scale.set(0.13, 0.42, 0.13);
    s.rotation.set(Math.sin(a) * lean, 0, -Math.cos(a) * lean);
  }
  for (const [x, y, z, r] of [[0, 0.5, 0.06, 0.09], [0.2, 0.3, 0.29, 0.075], [-0.2, 0.33, 0.27, 0.06], [0.02, 0.2, 0.38, 0.055]]) part(m.knob, m.spot, x, y, z, g, false).scale.setScalar(r);
  return bake(g);
}
