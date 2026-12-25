// Puts the camera exactly as close as it can be while a set of points still fits inside a
// rectangle of the window (the part no panel or bar covers). Plain numbers, so Node can test it.
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a); return a.map((v) => v / l); };

// points: [[x, y, z]…] to keep in view. back: direction from the scene to the camera.
// rect: { left, right, top, bottom } in pixels, of a w × h window. fov: vertical, degrees.
// Returns { pos, target } with the target on the height `floorY` (or straight ahead by `ahead`).
export function fitCamera({ points, back, rect, w, h, fov, floorY = 0.6, minDist = 0 }) {
  const f = norm(back).map((v) => -v);
  const r = norm(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const tv = Math.tan((fov * Math.PI) / 360), th = tv * (w / h);
  // the rectangle as slopes from the camera's axis
  const L = ((rect.left / w) * 2 - 1) * th, R = ((rect.right / w) * 2 - 1) * th;
  const T = (1 - (rect.top / h) * 2) * tv, B = (1 - (rect.bottom / h) * 2) * tv;
  let a1 = -Infinity, a2 = Infinity, b1 = -Infinity, b2 = Infinity, near = Infinity;
  for (const p of points) {
    const a = dot(p, r), b = dot(p, u), c = dot(p, f);
    a1 = Math.max(a1, a - R * c); a2 = Math.min(a2, a - L * c);
    b1 = Math.max(b1, b - T * c); b2 = Math.min(b2, b - B * c);
    near = Math.min(near, c);
  }
  const c = Math.min((a2 - a1) / (R - L), (b2 - b1) / (T - B), near - 0.3 - minDist);
  const a = (a1 + R * c + a2 + L * c) / 2, b = (b1 + T * c + b2 + B * c) / 2;
  const pos = [0, 1, 2].map((i) => a * r[i] + b * u[i] + c * f[i]);
  const mid = points.reduce((s, p) => s + dot(p, f), 0) / points.length;
  const ahead = f[1] < -0.3 && floorY !== null ? (floorY - pos[1]) / f[1] : mid - c;
  return { pos, target: pos.map((v, i) => v + f[i] * ahead) };
}

// Where a point lands in the window, in pixels.
export function project(p, { pos, target }, w, h, fov) {
  const f = norm(target.map((v, i) => v - pos[i])), r = norm(cross(f, [0, 1, 0])), u = cross(r, f);
  const d = p.map((v, i) => v - pos[i]), tv = Math.tan((fov * Math.PI) / 360), z = dot(d, f);
  return { x: ((dot(d, r) / (z * tv * (w / h))) + 1) * w / 2, y: (1 - dot(d, u) / (z * tv)) * h / 2 };
}
