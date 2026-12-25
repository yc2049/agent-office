// Floor plan and walking routes. Plain numbers only (no three.js), so Node tests can check them.
// Coordinates: x to the right, z toward the viewer, metres-ish. Every desk opens toward +z.
import { roleOf } from './roles.js';
import { fitCamera } from './fit.js';

export const PITCH = 3.3; // distance between helper desks
export const LEAD_W = 3.8; // a lead's corner cubicle is wider (walls at ±LEAD_W/2)
export const LEAD_PITCH = LEAD_W + 0.3;
export const POD_GAP = 1.7; // gap between a lead's group and the next one in a row
export const LABEL_MAX_W = 10; // widest chat name on the floor, in metres
export const ROW_GAP = 3.9; // aisle between rows of groups: the signs must not cover the chat names behind
export const SUB_AISLE = 1.4; // walkway between rows of helper desks
export const AISLE_OFF = 2.2; // a desk's walkway runs this far in front of its centre
export const HOP_OFF = 0.75; // where a worker lands after hopping off its stool
export const LOUNGE_W = 7.6;
export const LOUNGE_D = 6.6;
export const SEAT = { x: -0.42, lift: 0.39, z: -0.12 }; // stool, relative to the desk centre
export const DESK_HALF = 1.5; // a helper cubicle's walls run along its sides and back at about this distance
// Advisors have no cubicle: a round table with the worker behind it, facing you.
export const TABLE = { x: 0, z: -0.15, r: 0.78, h: 0.6 }; // low enough to see the advisor over it
export const CONSULT_SEAT = { x: 0, lift: 0.39, z: -1.28 };
// Where a worker lands when it hops off its seat, and the line it walks down to its aisle.
const SEATS = {
  desk: { ...SEAT, hop: { x: SEAT.x, z: SEAT.z + HOP_OFF } },
  consult: { ...CONSULT_SEAT, hop: { x: -1.25, z: CONSULT_SEAT.z } },
};
export const seatFor = (role) => (role === 'advisor' ? SEATS.consult : SEATS.desk);
export const halfWidth = (role) => (role === 'lead' ? LEAD_W / 2 : DESK_HALF);
export const WORKER_R = 0.32; // how much room a worker needs around it
export const DOOR = { x: 2.9, z: 0.9 }; // where paths enter the lounge (relative to its centre)
export const STEP_OFF = 0.75; // distance a worker steps forward to get off the couch

// Lounge furniture as boxes (relative to the lounge centre), matching the Lounge mesh in app.js.
export const OBSTACLES = [
  { name: 'water cooler', x0: -0.25, x1: 0.25, z0: -1.65, z1: -1.12 },
  { name: 'couch', x0: -3.13, x1: -2.15, z0: -0.81, z1: 2.01 },
  { name: 'side table', x0: -2.9, x1: -2.2, z0: 2.2, z1: 2.9 },
  { name: 'coffee counter', x0: 1.4, x1: 3.0, z0: -2.85, z1: -2.25 },
  { name: 'portrait', x0: -2.35, x1: -1.15, z0: -3.15, z1: -2.75 },
  { name: 'plant', x0: -3.5, x1: -2.9, z0: -2.9, z1: -2.3 },
  { name: 'plant', x0: 3.0, x1: 3.6, z0: 1.7, z1: 2.3 },
  { name: 'plant', x0: 3.1, x1: 3.7, z0: -2.9, z1: -2.3 },
];
const RUG_R = 3.1;

// lounge-local point inside a piece of furniture (with room for the worker)?
export function blockedAt(lx, lz, pad = WORKER_R) {
  return OBSTACLES.find((o) => lx > o.x0 - pad && lx < o.x1 + pad && lz > o.z0 - pad && lz < o.z1 + pad) || null;
}

// First piece of furniture the straight line a→b (lounge-local) runs into, ignoring any
// that a or b are inside of (sitting on the couch, stepping off it).
function hitOnSegment(a, b) {
  for (const o of OBSTACLES) {
    const x0 = o.x0 - WORKER_R, x1 = o.x1 + WORKER_R, z0 = o.z0 - WORKER_R, z1 = o.z1 + WORKER_R;
    const inside = (p) => p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1;
    if (inside(a) || inside(b)) continue;
    let t0 = 0, t1 = 1;
    const dx = b.x - a.x, dz = b.z - a.z;
    const slab = (d, p, lo, hi) => {
      if (Math.abs(d) < 1e-9) return p > lo && p < hi;
      let ta = (lo - p) / d, tb = (hi - p) / d;
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
      return t0 < t1;
    };
    if (slab(dx, a.x, x0, x1) && slab(dz, a.z, z0, z1)) return o;
  }
  return null;
}

// Waypoints (lounge-local) that take a→b round any furniture in the way: via the corners of
// the box it would hit, shortest clear way first.
function detour(a, b, depth = 0) {
  const o = hitOnSegment(a, b);
  if (!o || depth > 3) return [];
  const m = WORKER_R + 0.08;
  const corners = [
    { x: o.x0 - m, z: o.z0 - m }, { x: o.x1 + m, z: o.z0 - m },
    { x: o.x0 - m, z: o.z1 + m }, { x: o.x1 + m, z: o.z1 + m },
  ].filter((c) => !blockedAt(c.x, c.z, WORKER_R - 0.02));
  let best = null, bestLen = Infinity;
  for (const c of corners) {
    const pts = [...detour(a, c, depth + 1), c, ...detour(c, b, depth + 1)];
    let ok = true, len = 0, p = a;
    for (const q of [...pts, b]) { if (hitOnSegment(p, q)) { ok = false; break; } len += Math.hypot(q.x - p.x, q.z - p.z); p = q; }
    if (ok && len < bestLen) { best = pts; bestLen = len; }
  }
  return best || [];
}

// same, in world coordinates
export function loungeDetour(lounge, a, b) {
  const L = (p) => ({ x: p.x - lounge.x, z: p.z - lounge.z });
  return detour(L(a), L(b)).map((p) => ({ x: p.x + lounge.x, z: p.z + lounge.z }));
}

// A free place on the rug when every named spot is taken, away from the furniture and from
// `taken` spots ({x, z}, lounge-local). rand: () => [0, 1).
export function overflowSpot(rand = Math.random, taken = []) {
  for (let i = 0; i < 60; i++) {
    const a = rand() * Math.PI * 2, r = 0.6 + rand() * (RUG_R - 0.9);
    const x = Math.sin(a) * r, z = -0.2 + Math.cos(a) * r;
    if (blockedAt(x, z, WORKER_R + 0.05)) continue;
    if (i < 50 && taken.some((t) => Math.hypot(t.x - x, t.z - z) < 0.7)) continue; // a crowded rug squeezes in at last
    return { x, z, lift: 0, yaw: rand() * Math.PI * 2, extra: true };
  }
  return { x: 0.9, z: 0.4, lift: 0, yaw: 0, extra: true };
}

// Places to stand or sit in the lounge (relative to its centre), best first.
// yaw: which way the worker faces there; lift: seat height (the couch).
const cooler = (a, r = 1.05) => ({ x: Math.sin(a) * r, z: -1.4 + Math.cos(a) * r, lift: 0, yaw: a + Math.PI });
export const LOUNGE_SPOTS = [
  // round the back and sides of the cooler, so you see their faces
  cooler(-2.35), cooler(2.35), cooler(-1.6), cooler(1.6), cooler(-0.75), cooler(0.75),
  { x: -2.45, z: -0.15, lift: 0.34, yaw: Math.PI / 2 },
  { x: -2.45, z: 0.6, lift: 0.34, yaw: Math.PI / 2 },
  { x: -2.45, z: 1.35, lift: 0.34, yaw: Math.PI / 2 },
  { x: 1.8, z: -1.75, lift: 0, yaw: Math.PI },
  { x: 2.65, z: -1.75, lift: 0, yaw: Math.PI },
  { x: 0.4, z: 1.2, lift: 0, yaw: Math.PI * 0.85 },
  { x: 1.4, z: 0.7, lift: 0, yaw: -Math.PI * 0.7 },
  { x: 2.3, z: 0.1, lift: 0, yaw: -Math.PI * 0.6 },
  { x: -0.4, z: 2.0, lift: 0, yaw: Math.PI },
  { x: 1.0, z: 2.2, lift: 0, yaw: Math.PI },
  { x: 2.3, z: 1.6, lift: 0, yaw: -Math.PI * 0.75 },
];

// agents: [{ key, parent, firstTs, project }]. Leads sit at the front of their group,
// helpers to the right and in rows behind, with a walkway between rows.
// aspect: width / height of the part of the window the office can use.
// Splits a chat name over at most maxLines lines; the last one ends in … if it doesn't all fit.
// measure: (text) => width, in the same unit as maxW.
export function wrapLabel(text, measure, maxW, maxLines = 2) {
  const cut = (s) => {
    if (measure(s) <= maxW) return s;
    let lo = 0, hi = s.length;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (measure(s.slice(0, mid).trimEnd() + '…') <= maxW) lo = mid; else hi = mid - 1; }
    return s.slice(0, lo).trimEnd() + '…';
  };
  const words = String(text || '').trim().split(/\s+/).filter(Boolean);
  const lines = [];
  while (words.length && lines.length < maxLines - 1) {
    let line = words.shift();
    while (words.length && measure(line + ' ' + words[0]) <= maxW) line += ' ' + words.shift();
    lines.push(cut(line));
  }
  if (words.length) lines.push(cut(words.join(' ')));
  return lines;
}

// How far away the camera has to be to show a room this wide and deep (see overviewPose in app.js).
const seen = new Map();
function viewDistance(wide, deep, aspect) {
  const key = `${wide.toFixed(1)} ${deep.toFixed(1)} ${aspect.toFixed(2)}`;
  if (!seen.has(key)) {
    if (seen.size > 2000) seen.clear();
    const x = wide / 2, points = [[-x, 0, deep], [x, 0, deep], [-x, 0, 0], [x, 0, 0], [-x, 2.6, 0], [x, 2.6, 0]];
    const w = 1000 * aspect, h = 1000;
    const { pos, target } = fitCamera({ points, back: [0, 0.78, 0.62], rect: { left: 0, right: w, top: 0, bottom: h }, w, h, fov: 38, floorY: null });
    seen.set(key, Math.hypot(pos[0] - target[0], pos[1] - target[1], pos[2] - target[2]));
  }
  return seen.get(key);
}

export function layoutOffice(agents, aspect = 1.6) {
  const byStart = (a, b) => a.firstTs - b.firstTs || a.key.localeCompare(b.key);
  const leads = agents.filter((a) => !a.parent).sort(byStart);
  const subsOf = new Map();
  for (const a of agents) if (a.parent) {
    if (!subsOf.has(a.parent)) subsOf.set(a.parent, []);
    subsOf.get(a.parent).push(a);
  }
  for (const list of subsOf.values()) list.sort(byStart);

  // Up to four helpers sit to the right of their lead. More go in rows behind, which also use
  // the space behind the lead; the group is made as wide as fills those rows best.
  // A swarm gets wider rows, or it would become a long thin tail.
  const colsOf = (n) => (n <= 4 ? n : n <= 14 ? Math.min(4, Math.ceil((n - 1) / 2)) : Math.min(14, Math.ceil(Math.sqrt(n * 1.2))));
  const rowsOf = (n) => { const c = colsOf(n); return n <= c ? 1 : 1 + Math.ceil((n - c) / (c + 1)); };
  const podW = (n) => LEAD_PITCH + colsOf(n) * PITCH;
  const podD = (n) => { const rows = rowsOf(n); return rows * PITCH + (rows - 1) * SUB_AISLE; };
  const sizes = leads.map((lead) => { const n = (subsOf.get(lead.key) || []).length; return [podW(n), podD(n)]; });

  // Which groups share a row: try every sensible row width and keep the one that shows the
  // office biggest in this window (width against depth, as the slanted camera sees it).
  // Every row but the front one also has room for a small group behind the lounge, across the
  // walkway. A group takes the first free place it fits in.
  const rowsFor = (maxW) => {
    const rows = [];
    sizes.forEach(([w, d], i) => {
      const put = (row, x) => { row.at.push([i, x]); row.d = Math.max(row.d, d); };
      for (const [n, row] of rows.entries()) {
        if (n && !row.side && w <= LOUNGE_W) { row.side = true; put(row, -1.6 - w); return; }
        const x = row.w ? row.w + POD_GAP : 0;
        if (x + w <= maxW + 0.01) { put(row, x); row.w = x + w; return; }
      }
      const row = { w: 0, d: 0, side: false, at: [] };
      rows.push(row);
      if (rows.length > 1 && w <= LOUNGE_W) { row.side = true; put(row, -1.6 - w); } else { put(row, 0); row.w = w; }
    });
    return rows;
  };
  const widths = new Set();
  for (let i = 0; i < sizes.length; i++) for (let j = i, x = 0; j < sizes.length; j++) { x += sizes[j][0]; widths.add(+x.toFixed(2)); x += POD_GAP; }
  let rows = rowsFor(Infinity), bestScale = 0;
  for (const maxW of [...widths].sort((a, b) => a - b)) {
    if (sizes.some(([w]) => w > maxW + 0.01)) continue;
    const r = rowsFor(maxW);
    const wide = Math.max(...r.map((q) => q.w)) + LOUNGE_W + 2;
    const deep = Math.max(LOUNGE_D, r.reduce((t, q) => t + q.d + ROW_GAP, -ROW_GAP)) + 2.6;
    const scale = 1 / viewDistance(wide, deep, aspect);
    if (scale > bestScale * 1.001) { bestScale = scale; rows = r; }
  }

  const place = [];
  let rowZ = 0;
  for (const row of rows) { for (const [i, px] of row.at) place[i] = [px, rowZ]; rowZ -= row.d + ROW_GAP; }
  let maxX = LEAD_PITCH, minZ = -PITCH;
  const role = new Map(agents.map((a) => [a.key, roleOf(a)]));
  const raw = new Map();
  const pods = new Map();
  const order = [];
  leads.forEach((lead, li) => {
    const subs = subsOf.get(lead.key) || [];
    const [w, d] = sizes[li];
    const [x, z] = place[li];
    raw.set(lead.key, [x + LEAD_PITCH / 2, z]);
    order.push(lead.key);
    subs.forEach((s, i) => {
      const c = colsOf(subs.length), row = i < c ? 0 : 1 + Math.floor((i - c) / (c + 1)), col = i < c ? i : (i - c) % (c + 1);
      raw.set(s.key, [x + (col === c ? LEAD_PITCH / 2 : LEAD_PITCH + PITCH * col + PITCH / 2), z - (PITCH + SUB_AISLE) * row]);
      order.push(s.key);
    });
    const nAdv = subs.filter((s) => role.get(s.key) === 'advisor').length, nHelp = subs.length - nAdv;
    const crew = [nHelp && `${nHelp} helper${nHelp > 1 ? 's' : ''}`, nAdv && `${nAdv} advisor${nAdv > 1 ? 's' : ''}`].filter(Boolean).join(' · ');
    // one group per chat, named after the chat; the label may run a little past the group's edge
    pods.set(lead.key, { x, z, w, d, labelW: Math.min(LABEL_MAX_W, w + POD_GAP - 0.5), name: lead.title || 'New session', crew });
    maxX = Math.max(maxX, x + w);
    minZ = Math.min(minZ, z - d);
  });

  // centre the office on x = 0; the lounge sits to its left, level with the front row
  const offX = -maxX / 2;
  const seat = new Map([...raw].map(([k, [sx, sz]]) => [k, [sx + offX, sz]]));
  for (const p of pods.values()) { p.labelW = Math.min(p.labelW, maxX + 0.5 - p.x); p.x += offX; } // no name runs over the right wall
  const walkX = offX - 0.8; // the walkway down the left side of the office
  const lounge = { x: offX - 1.6 - LOUNGE_W / 2, z: PITCH / 2 + 1.3 - LOUNGE_D / 2 };
  const bounds = {
    minX: lounge.x - LOUNGE_W / 2 - 0.2,
    maxX: maxX / 2,
    minZ: Math.min(minZ + PITCH / 2, lounge.z - LOUNGE_D / 2) - 0.6,
    maxZ: Math.max(PITCH / 2 + 1.7, lounge.z + LOUNGE_D / 2 + 0.6),
  };
  return { seat, role, order, pods, walkX, lounge, bounds };
}

export const loungeDoor = (lounge) => ({ x: lounge.x + DOOR.x, z: lounge.z + DOOR.z });

// Where a walking worker is: 'lounge' (inside it), 'link' (between its door and the walkway),
// 'walkway' (the path past the lounge to the back) or 'office' (its own aisle or desk, which
// may also be behind the lounge).
export function zoneOf(p, walkX, lounge) {
  const door = loungeDoor(lounge);
  if (p.z < lounge.z - LOUNGE_D / 2) return Math.abs(p.x - walkX) <= 0.2 ? 'walkway' : 'office';
  if (p.x <= door.x + 0.05) return 'lounge';
  if (p.x < walkX - 0.2) return 'link';
  if (p.x <= walkX + 0.2) return 'walkway';
  return 'office';
}

const stepOff = (from, lift, facing) =>
  lift > 0.01 ? { x: from.x + Math.sin(facing) * STEP_OFF, z: from.z + Math.cos(facing) * STEP_OFF } : null;

// From `start` to a lounge spot ({x, z, lift, yaw}, world): round the furniture, and for a couch
// seat, up to the front of it first and then hop on.
function arrive(lounge, start, spot) {
  const front = stepOff(spot, spot.lift || 0, spot.yaw || 0);
  const pts = loungeDetour(lounge, start, front || spot);
  if (front) pts.push(front);
  pts.push({ x: spot.x, z: spot.z, lift: spot.lift || 0 });
  return pts;
}

// desk: centre {x, z, role}. from: where the worker is now. atDesk: sitting on its seat.
// spot: world {x, z, lift, yaw}. Returns world waypoints; the last one is the spot.
export function routeToLounge({ desk, from, atDesk, walkX, lounge, spot }) {
  const st = seatFor(desk.role);
  const lineX = desk.x + st.hop.x, aisleZ = desk.z + AISLE_OFF;
  const door = loungeDoor(lounge);
  const pts = [];
  let zone = atDesk ? 'desk' : zoneOf(from, walkX, lounge);
  if (zone === 'desk') { pts.push({ x: lineX, z: desk.z + st.hop.z }, { x: lineX, z: aisleZ }); zone = 'aisle'; }
  if (zone === 'office') {
    if (Math.abs(from.z - aisleZ) > 0.05) {
      // still hopping off a seat that sits off the line (the advisor's): finish the hop first
      if (Math.abs(from.x - lineX) > 0.05) pts.push({ x: lineX, z: desk.z + st.hop.z });
      pts.push({ x: lineX, z: aisleZ });
    }
    zone = 'aisle';
  }
  if (zone === 'aisle') pts.push({ x: walkX, z: aisleZ });
  if (zone === 'aisle' || zone === 'walkway') pts.push({ x: walkX, z: door.z });
  if (zone !== 'lounge') pts.push({ x: door.x, z: door.z });
  pts.push(...arrive(lounge, pts.length ? pts[pts.length - 1] : from, spot));
  return pts;
}

// lift / facing: the worker's height and heading now (to step off the couch first).
export function routeToDesk({ desk, from, lift = 0, facing = 0, walkX, lounge }) {
  const st = seatFor(desk.role);
  const lineX = desk.x + st.hop.x, aisleZ = desk.z + AISLE_OFF;
  const door = loungeDoor(lounge);
  const pts = [];
  const zone = zoneOf(from, walkX, lounge);
  if (zone === 'lounge') {
    const off = stepOff(from, lift, facing);
    if (off) pts.push(off);
    pts.push(...loungeDetour(lounge, off || from, door), { x: door.x, z: door.z });
  }
  if (zone === 'lounge' || zone === 'link') pts.push({ x: walkX, z: door.z });
  if (zone !== 'office') pts.push({ x: walkX, z: aisleZ });
  const seat = { x: desk.x + st.x, z: desk.z + st.z, lift: st.lift };
  const onLine = Math.abs(from.x - lineX) <= 0.05;
  const hop = { x: lineX, z: desk.z + st.hop.z };
  const offAisle = zone === 'office' && !onLine && Math.abs(from.z - aisleZ) > 0.35;
  // halfway through hopping off a seat that sits off the line: just sit back down
  if (offAisle && Math.hypot(from.x - seat.x, from.z - seat.z) <= Math.hypot(hop.x - seat.x, hop.z - seat.z) + 0.1) { pts.push(seat); return pts; }
  // somewhere else in the office (its desk moved while it walked): back along this aisle to the walkway
  if (offAisle) pts.push({ x: walkX, z: from.z }, { x: walkX, z: aisleZ });
  // on its own aisle (or the walkway): along to the desk; already on the hop-in line: straight in
  if (zone !== 'office' || !onLine) pts.push({ x: lineX, z: aisleZ });
  pts.push(hop, seat);
  return pts;
}

// Fired: from wherever it is, out by the walkway and off the front of the office.
export function routeOut({ desk, from, atDesk, lift = 0, facing = 0, walkX, lounge, exitZ }) {
  const pts = [];
  if (!atDesk && ['lounge', 'link'].includes(zoneOf(from, walkX, lounge))) {
    const door = loungeDoor(lounge);
    if (zoneOf(from, walkX, lounge) === 'lounge') {
      const off = stepOff(from, lift, facing);
      if (off) pts.push(off);
      pts.push(...loungeDetour(lounge, off || from, door), { x: door.x, z: door.z });
    }
    pts.push({ x: walkX, z: door.z });
  } else {
    // the same way out as to the lounge, as far as the walkway
    const st = seatFor(desk.role);
    const lineX = desk.x + st.hop.x, aisleZ = desk.z + AISLE_OFF;
    if (atDesk) pts.push({ x: lineX, z: desk.z + st.hop.z }, { x: lineX, z: aisleZ });
    else if (zoneOf(from, walkX, lounge) === 'office' && Math.abs(from.z - aisleZ) > 0.05) {
      if (Math.abs(from.x - lineX) > 0.05) pts.push({ x: lineX, z: desk.z + st.hop.z });
      pts.push({ x: lineX, z: aisleZ });
    }
    if (atDesk || zoneOf(from, walkX, lounge) === 'office') pts.push({ x: walkX, z: aisleZ });
  }
  pts.push({ x: walkX, z: exitZ });
  return pts;
}

// From one lounge spot to another (wandering).
export function routeInLounge({ from, lift = 0, facing = 0, lounge, spot }) {
  const off = stepOff(from, lift, facing);
  const pts = off ? [off] : [];
  pts.push(...arrive(lounge, off || from, spot));
  return pts;
}
