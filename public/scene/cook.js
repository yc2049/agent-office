// A chef's hat and a hot stove, for a crew that is swarming.

// ---- mega cook: a chef's hat and a hot stove -------------------------------------------------

export function makeChefHat(kit, onCap) {
  const { THREE, part, boxGeo, cylGeo, std, bake, plain } = kit;
  const white = kit.white || (kit.white = std(0xfaf7f0, 0.9));
  const g = new THREE.Group(), y = onCap ? 0.76 : 0.6;
  part(cylGeo(0.2, 0.19, 0.16, 14), white, 0, y + 0.08, -0.01, g, false);
  for (const [x, z] of [[-0.12, 0.05], [0.12, 0.05], [0, -0.1], [0, 0.1]]) part(kit.PUFF || (kit.PUFF = new THREE.IcosahedronGeometry(0.14, 1)), white, x, y + 0.23, z - 0.01, g, false);
  return plain(bake(g));
}
export function makeFlames(kit) {
  const { THREE, part, std, bake, plain } = kit;
  const mats = kit.fire || (kit.fire = [std(0xf26a2e, 0.7), std(0xf9b233, 0.7)]);
  const cone = kit.CONE || (kit.CONE = [new THREE.ConeGeometry(0.1, 0.34, 7), new THREE.ConeGeometry(0.055, 0.2, 7)]);
  const g = new THREE.Group();
  for (const [x, z, s] of [[-0.52, 0.1, 1], [0.52, 0.12, 0.9], [-0.42, 0.42, 0.7], [0.44, 0.4, 0.75]]) {
    const one = new THREE.Group();
    part(cone[0], mats[0], 0, 0.17, 0, one, false);
    part(cone[1], mats[1], 0, 0.1, 0.055, one, false);
    const f = plain(bake(one));
    f.position.set(x, 0, z);
    f.scale.setScalar(s);
    f.userData.s = s;
    g.add(f);
  }
  return g;
}
export function flicker(flames, t, strength) {
  flames.children.forEach((f, i) => { const s = f.userData.s * strength; f.scale.set(s, Math.max(0.001, s * (1 + 0.28 * Math.sin(t * 13 + i * 2.1) + 0.12 * Math.sin(t * 29 + i))), s); });
}
