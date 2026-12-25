// Floor plan and walking routes: nobody walks through a desk, the water cooler or the coffee counter.
import test from 'node:test';
import assert from 'node:assert';
import {
  layoutOffice, routeToLounge, routeToDesk, routeInLounge, loungeDoor, LOUNGE_SPOTS, OBSTACLES,
  overflowSpot, blockedAt, zoneOf, AISLE_OFF, LOUNGE_W, LOUNGE_D, LEAD_W,
  routeOut, seatFor, halfWidth, TABLE, PITCH, POD_GAP, wrapLabel,
} from '../public/logic/layout.js';
import { roleOf, capOf, CAPS } from '../public/logic/roles.js';
import { fitCamera, project } from '../public/logic/fit.js';
import { BONK_WORKING, BONK_OFF_DUTY, FIRED, COFFEE, PARTY, pickLine, mood, foldNotes } from '../public/logic/lines.js';

// a busy office: leads with 0..7 helpers (every third one a Fable advisor), enough to wrap into several rows
function office() {
  const agents = [];
  const helpers = [0, 2, 5, 7, 1, 0, 3, 6, 0, 4];
  const models = ['Sonnet 5.5', 'Opus 5.5', 'Fable 5.2', 'Haiku 5.5'];
  helpers.forEach((n, i) => {
    agents.push({ key: 'L' + i, kind: 'session', parent: null, firstTs: i, project: 'p' + i });
    for (let k = 0; k < n; k++) agents.push({ key: `L${i}h${k}`, kind: 'sub', parent: 'L' + i, firstTs: i * 10 + k, model: models[(i + k) % 4] });
  });
  return { agents, plan: layoutOffice(agents, 16 / 9) };
}

const WORKER = 0.3; // half a worker's width

function* samples(from, pts, step = 0.04) {
  let p = from;
  for (const q of pts) {
    const d = Math.hypot(q.x - p.x, q.z - p.z);
    const n = Math.max(1, Math.ceil(d / step));
    for (let i = 1; i <= n; i++) yield { x: p.x + ((q.x - p.x) * i) / n, z: p.z + ((q.z - p.z) * i) / n };
    p = q;
  }
}

// Returns a description of the first thing the walk runs into, or ''. Furniture the walk
// starts or ends on (the couch) is allowed for the first/last few centimetres only.
function collision(from, pts, plan, ownKey) {
  const L = plan.lounge;
  const all = [...samples(from, pts)];
  const end = pts[pts.length - 1];
  for (const s of all) {
    for (const [key, [dx, dz]] of plan.seat) {
      const role = plan.role.get(key);
      if (role === 'advisor') {
        // no walls: only the round table (its own worker sits behind it and hops off sideways)
        if (Math.hypot(s.x - (dx + TABLE.x), s.z - (dz + TABLE.z)) < TABLE.r + WORKER - 0.02) return `table ${key} at ${s.x.toFixed(2)},${s.z.toFixed(2)}`;
        continue;
      }
      const half = halfWidth(role);
      const inside = Math.abs(s.x - dx) < half + WORKER && s.z > dz - 1.5 - WORKER && s.z < dz + 1.5;
      if (!inside) continue;
      if (key === ownKey && Math.abs(s.x - (dx + seatFor(role).x)) < 0.05) continue; // walking straight out of its own desk
      return `desk ${key} at ${s.x.toFixed(2)},${s.z.toFixed(2)}`;
    }
    const lx = s.x - L.x, lz = s.z - L.z;
    const o = blockedAt(lx, lz, WORKER - 0.04);
    if (!o) continue;
    const nearEnds = Math.hypot(s.x - from.x, s.z - from.z) < 0.8 || Math.hypot(s.x - end.x, s.z - end.z) < 0.8;
    if (o.name === 'couch' && nearEnds) continue; // sitting down or getting up
    return `${o.name} at ${lx.toFixed(2)},${lz.toFixed(2)}`;
  }
  return '';
}

const spotWorld = (plan, sp) => ({ x: plan.lounge.x + sp.x, z: plan.lounge.z + sp.z, lift: sp.lift, yaw: sp.yaw });

test('layout: every desk has its own place, the walkway and lounge are clear of desks', () => {
  const { agents, plan } = office();
  assert.equal(plan.seat.size, agents.length);
  const spots = new Set([...plan.seat.values()].map(([x, z]) => `${x.toFixed(2)},${z.toFixed(2)}`));
  assert.equal(spots.size, agents.length, 'no two desks share a place');
  for (const p of plan.pods.values()) assert.ok(p.x + p.labelW <= plan.bounds.maxX + 0.6, 'chat names stay inside the room');
  let behind = 0;
  for (const [k, [x, z]] of plan.seat) {
    assert.ok(Math.abs(x - plan.walkX) > halfWidth(plan.role.get(k)) + WORKER, `${k} leaves the walkway free`);
    if (x > plan.walkX) continue;
    behind++; // left of the walkway: behind the lounge, with its aisle in between
    assert.ok(z + AISLE_OFF + WORKER < plan.lounge.z - LOUNGE_D / 2, `${k} stays behind the lounge`);
    assert.ok(x - halfWidth(plan.role.get(k)) >= plan.bounds.minX, `${k} is inside the room`);
  }
  assert.ok(behind > 0, 'the space behind the lounge is used');
  // desks side by side never overlap: lead corner cubicles are wider
  for (const [k1, [x1, z1]] of plan.seat) for (const [k2, [x2, z2]] of plan.seat) {
    if (k1 >= k2 || Math.abs(z1 - z2) > 0.01) continue;
    assert.ok(Math.abs(x1 - x2) >= halfWidth(plan.role.get(k1)) + halfWidth(plan.role.get(k2)) + 0.25, `${k1} and ${k2} overlap`);
  }
  assert.ok([...plan.role.values()].includes('advisor'));
  assert.ok(plan.lounge.x + LOUNGE_W / 2 < plan.walkX - WORKER, 'lounge sits left of the walkway');
  assert.ok(plan.bounds.minX <= plan.lounge.x - LOUNGE_W / 2, 'the camera frames the lounge too');
});

test('every desk to every lounge spot and back: no walls, cooler or counter in the way', () => {
  const { plan } = office();
  let routes = 0;
  for (const [key, [x, z]] of plan.seat) {
    const st = seatFor(plan.role.get(key));
    const desk = { x, z, role: plan.role.get(key) };
    const seat = { x: x + st.x, z: z + st.z };
    for (const sp of LOUNGE_SPOTS) {
      const spot = spotWorld(plan, sp);
      const there = routeToLounge({ desk, from: seat, atDesk: true, walkX: plan.walkX, lounge: plan.lounge, spot });
      assert.equal(collision(seat, there, plan, key), '', `${key} → spot ${sp.x},${sp.z}`);
      const last = there[there.length - 1];
      assert.deepEqual([last.x, last.z, last.lift], [spot.x, spot.z, sp.lift]);
      const back = routeToDesk({ desk, from: spot, lift: sp.lift, facing: sp.yaw, walkX: plan.walkX, lounge: plan.lounge });
      assert.equal(collision(spot, back, plan, key), '', `spot ${sp.x},${sp.z} → ${key}`);
      const end = back[back.length - 1];
      assert.deepEqual([end.x, end.z, end.lift], [seat.x, seat.z, st.lift], 'ends on its stool');
      routes += 2;
    }
  }
  assert.ok(routes > 1000);
});

test('turning round halfway: called back while on the way to the lounge', () => {
  const { plan } = office();
  for (const [key, [x, z]] of plan.seat) {
    const role = plan.role.get(key);
    const st = seatFor(role);
    const desk = { x, z, role };
    const door = loungeDoor(plan.lounge);
    const starts = {
      office: { x: x + st.hop.x - 1.1, z: z + AISLE_OFF }, // on its own aisle
      hop: { x: x + (st.x + st.hop.x) / 2, z: z + (st.z + st.hop.z) / 2 }, // halfway through hopping off
      line: { x: x + st.hop.x, z: z + (st.hop.z + AISLE_OFF) / 2 }, // between its seat and its aisle
      walkway: { x: plan.walkX, z: (z + AISLE_OFF + door.z) / 2 },
      link: { x: (door.x + plan.walkX) / 2, z: door.z },
      lounge: { x: door.x - 0.4, z: door.z - 0.3 },
    };
    for (const [zone, from] of Object.entries(starts)) {
      if (zone !== 'hop' && zone !== 'line') assert.equal(zoneOf(from, plan.walkX, plan.lounge), zone);
      const back = routeToDesk({ desk, from, walkX: plan.walkX, lounge: plan.lounge });
      assert.equal(collision(from, back, plan, key), '', `back to ${key} from the ${zone}`);
      const spot = { x: plan.lounge.x + LOUNGE_SPOTS[0].x, z: plan.lounge.z + LOUNGE_SPOTS[0].z, lift: 0 };
      const there = routeToLounge({ desk, from, atDesk: false, walkX: plan.walkX, lounge: plan.lounge, spot });
      assert.equal(collision(from, there, plan, key), '', `on to the lounge from the ${zone} (${key})`);
      // short, direct routes: no detours through other parts of the office
      assert.ok(there.length <= 9 && back.length <= 10, `${there.length}/${back.length} waypoints`);
      // the trip into the lounge ends inside it
      const end = there[there.length - 1];
      assert.ok(Math.abs(end.x - plan.lounge.x) < LOUNGE_W / 2 && Math.abs(end.z - plan.lounge.z) < LOUNGE_D / 2);
    }
  }
});

test('wandering between any two lounge spots goes round the cooler', () => {
  const { plan } = office();
  for (const a of LOUNGE_SPOTS) for (const b of LOUNGE_SPOTS) {
    if (a === b) continue;
    const from = spotWorld(plan, a);
    const pts = routeInLounge({ from, lift: a.lift, facing: a.yaw, lounge: plan.lounge, spot: spotWorld(plan, b) });
    assert.equal(collision(from, pts, plan, null), '', `${a.x.toFixed(2)},${a.z.toFixed(2)} → ${b.x.toFixed(2)},${b.z.toFixed(2)}`);
  }
});

test('lounge spots and overflow spots are clear of furniture', () => {
  for (const sp of LOUNGE_SPOTS) {
    const o = blockedAt(sp.x, sp.z);
    assert.ok(!o || (o.name === 'couch' && sp.lift > 0), `${sp.x},${sp.z} is in the ${o && o.name}`);
  }
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const taken = LOUNGE_SPOTS.map((s) => ({ x: s.x, z: s.z }));
  for (let i = 0; i < 500; i++) {
    const sp = overflowSpot(rand, i < 8 ? taken : []);
    if (i < 8) { for (const o of taken) assert.ok(Math.hypot(o.x - sp.x, o.z - sp.z) >= 0.7, 'keeps clear of other workers'); taken.push(sp); }
    assert.equal(blockedAt(sp.x, sp.z), null, `overflow ${sp.x.toFixed(2)},${sp.z.toFixed(2)}`);
    assert.ok(Math.hypot(sp.x, sp.z + 0.2) < 3.1, 'on the rug');
  }
});

test('the furniture list matches the furniture that is drawn', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../public/scene/lounge.js', import.meta.url), 'utf8');
  const from = src.indexOf('class Lounge');
  const lounge = src.slice(from, src.indexOf('this.furniture = bake(fx)', from));
  // every box part in the lounge (except the rug, the decor on top of things) sits inside an obstacle
  const boxes = [...lounge.matchAll(/part\(boxGeo\(([\d.]+), ([\d.]+), ([\d.]+)\), (?:std\([^)]*\)|[\w.]+), (-?[\d.]+), ([\d.]+), (-?[\d.]+), fx\)/g)]
    .map((m) => ({ w: +m[1], h: +m[2], d: +m[3], x: +m[4], y: +m[5], z: +m[6] }))
    .filter((b) => b.y - b.h / 2 < 0.4); // standing on the floor
  assert.ok(boxes.length >= 7, `found the lounge furniture (${boxes.length} boxes)`);
  // the potted plants are placed in a loop
  const plants = JSON.parse(lounge.match(/for \(const \[x, z\] of (\[\[.*?\]\])\)/)[1]);
  assert.equal(plants.length, 3);
  for (const [x, z] of plants) assert.ok(OBSTACLES.some((o) => o.name === 'plant' && x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1), `plant at ${x},${z}`);
  for (const b of boxes) {
    const ok = OBSTACLES.some((o) => b.x - b.w / 2 >= o.x0 - 0.02 && b.x + b.w / 2 <= o.x1 + 0.02 && b.z - b.d / 2 >= o.z0 - 0.02 && b.z + b.d / 2 <= o.z1 + 0.02);
    assert.ok(ok, `box at ${b.x},${b.z} (${b.w}×${b.d}) is not in OBSTACLES`);
  }
});

test('roles: sessions lead, Fable and second-opinion helpers advise, the rest help', () => {
  assert.equal(roleOf({ kind: 'session', model: 'Fable 5.2' }), 'lead');
  assert.equal(roleOf({ kind: 'sub', model: 'Fable 5.2', agentType: 'general-purpose', title: 'Check the plan' }), 'advisor');
  assert.equal(roleOf({ kind: 'sub', model: 'claude-fable-5-2' }), 'advisor');
  assert.equal(roleOf({ kind: 'sub', model: 'Opus 5.5', agentType: 'advisor' }), 'advisor');
  assert.equal(roleOf({ kind: 'sub', model: 'Opus 5.5', title: 'Second opinion: export plan' }), 'advisor');
  assert.equal(roleOf({ kind: 'sub', model: 'Sonnet 5.5', title: 'Advise on the schema' }), 'advisor');
  assert.equal(roleOf({ kind: 'sub', model: 'Sonnet 5.5', agentType: 'consultant' }), 'advisor');
  assert.equal(roleOf({ kind: 'sub', model: 'Sonnet 5.5', title: 'Be my sounding board on caching' }), 'advisor');
  assert.equal(roleOf({ kind: 'sub', model: 'Sonnet 5.5', agentType: 'general-purpose', title: 'Run export tests' }), 'helper');
  // titles are often the raw prompt: ordinary work that mentions these words stays a helper
  assert.equal(roleOf({ kind: 'sub', model: 'Haiku 5.5', agentType: 'Explore', title: 'Find the advisory lock code' }), 'helper');
  assert.equal(roleOf({ kind: 'sub', model: 'Sonnet 5.5', title: 'Consult CLAUDE.md for conventions' }), 'helper');
  assert.equal(roleOf({ kind: 'sub', model: 'Sonnet 5.5', title: 'Add an advisor role to the user table' }), 'helper');
  assert.equal(roleOf({ kind: 'sub', model: 'Haiku 5.5', title: 'Review the diff' }), 'helper');
  assert.equal(roleOf({ kind: 'sub', model: 'Sonnet 5.5', title: 'Fix consultation booking page' }), 'helper');
  assert.equal(roleOf({ kind: 'sub', title: 'Fix the TV remote' }), 'helper');
});

test('fired: walks out from its desk, the lounge or halfway, without going through anything', () => {
  const { agents, plan } = office();
  const L = plan.lounge, exitZ = plan.bounds.maxZ + 3;
  let checked = 0;
  for (const a of agents) {
    const [x, z] = plan.seat.get(a.key);
    const role = plan.role.get(a.key), st = seatFor(role), desk = { x, z, role };
    const base = { desk, walkX: plan.walkX, lounge: L, exitZ };
    const check = (from, pts, what) => {
      assert.equal(collision(from, pts, plan, a.key), '', `${a.key} ${what}`);
      assert.deepEqual(pts[pts.length - 1], { x: plan.walkX, z: exitZ });
      checked++;
    };
    const seat = { x: x + st.x, z: z + st.z };
    check(seat, routeOut({ ...base, from: seat, atDesk: true }), 'from its desk');
    const aisle = { x: (x + st.hop.x + plan.walkX) / 2, z: z + AISLE_OFF };
    check(aisle, routeOut({ ...base, from: aisle }), 'from the aisle');
    const way = { x: plan.walkX, z: z + AISLE_OFF };
    check(way, routeOut({ ...base, from: way }), 'from the walkway');
    for (const sp of LOUNGE_SPOTS) {
      const from = { x: L.x + sp.x, z: L.z + sp.z };
      check(from, routeOut({ ...base, from, lift: sp.lift, facing: sp.yaw }), 'from the lounge');
    }
  }
  assert.ok(checked > 400, String(checked));
});

test('bonk lines: a different one every time', () => {
  for (const list of [BONK_WORKING, BONK_OFF_DUTY, FIRED, COFFEE, PARTY]) {
    let last = '';
    for (let i = 0; i < 200; i++) { const l = pickLine(list, last); assert.ok(l && l !== last); last = l; }
    assert.ok(list.every((l) => l.length <= 60), 'fits the speech bubble');
  }
});

test('groups are named after the chat, not the folder, one group per chat', () => {
  const agents = [
    { key: 'A', kind: 'session', parent: null, firstTs: 1, project: 'website', title: 'Fix the PDF zoom' },
    { key: 'B', kind: 'session', parent: null, firstTs: 2, project: 'website', title: 'Dark mode' },
    { key: 'C', kind: 'session', parent: null, firstTs: 3, project: 'website', title: '' },
    { key: 'B1', kind: 'sub', parent: 'B', firstTs: 4, model: 'Sonnet 5.5', title: 'Run tests' },
    { key: 'B2', kind: 'sub', parent: 'B', firstTs: 5, model: 'Fable 5.2', title: 'Check the plan' },
  ];
  const { pods } = layoutOffice(agents, 1.6);
  assert.deepEqual([...pods.values()].map((p) => [p.name, p.crew]), [['Fix the PDF zoom', ''], ['Dark mode', '1 helper · 1 advisor'], ['New session', '']]);
  // names in the same row never run into the next group
  const { plan } = office();
  const ps = [...plan.pods.values()];
  for (const p of ps) for (const q of ps) if (q.z === p.z && q.x > p.x) assert.ok(p.x + 0.1 + p.labelW < q.x, 'label stops before the next group');
});

test('long chat names wrap to two lines and end in …', () => {
  const w = (s) => s.length;
  assert.deepEqual(wrapLabel('Dark mode', w, 20), ['Dark mode']);
  assert.deepEqual(wrapLabel('Visual agent workspace office', w, 20), ['Visual agent', 'workspace office']);
  const long = wrapLabel('Visual agent workspace office with a lounge and a water cooler', w, 20);
  assert.equal(long.length, 2);
  assert.ok(long[1].endsWith('…') && long.every((l) => l.length <= 20));
  assert.ok(wrapLabel('Averyveryverylongsinglewordname', w, 10).every((l) => l.length <= 10));
  assert.deepEqual(wrapLabel('', w, 10), []);
});

test('desk moved while walking home: goes round by the walkway, not through other desks', () => {
  const { plan } = office();
  const helper = [...plan.seat.entries()].find(([k]) => plan.role.get(k) === 'helper');
  const [x, z] = helper[1];
  const desk = { x, z, role: 'helper' };
  // standing on an aisle two rows away, well off its own hop-in line
  const from = { x: x + 2 * PITCH + 0.6, z: z + AISLE_OFF + 2 * (PITCH + 1.4) };
  const pts = routeToDesk({ desk, from, walkX: plan.walkX, lounge: plan.lounge });
  assert.ok(pts.length > 2, 'more than a straight line to the seat');
  assert.deepEqual(pts[0], { x: plan.walkX, z: from.z }, 'first back along its aisle to the walkway');
});

test('cap colours follow the model: Sonnet blue, Opus purple, Haiku green, others slate', () => {
  assert.deepEqual(capOf('Sonnet 5.5'), { color: '#3F6FB5', name: 'blue' });
  assert.deepEqual(capOf('claude-opus-5-5'), { color: '#7A5BB5', name: 'purple' });
  assert.deepEqual(capOf('HAIKU 5.5'), { color: '#2E8B6E', name: 'green' });
  assert.equal(capOf('Fable 5.2'), CAPS.other);
  assert.equal(capOf(''), CAPS.other);
  assert.equal(capOf(undefined).color, '#7D8FA6');
});

test('the camera fit: everything inside the free part of the window, and touching its edges', () => {
  const box = (w, d, y) => [[-w, 0, -d], [w, 0, -d], [-w, 0, d], [w, 0, d], [-w, y, -d], [w, y, -d]];
  for (const [w, h] of [[1440, 860], [760, 860], [400, 800], [2560, 1080]]) for (const [bw, bd] of [[4, 3], [20, 6], [8, 20]]) {
    for (const rect of [{ left: 12, right: w - 12, top: 70, bottom: h - 60 }, { left: 10, right: w * 0.6, top: 70, bottom: h * 0.5 }]) {
      const points = box(bw, bd, 2.4);
      const cam = fitCamera({ points, back: [0, 0.78, 0.62], rect, w, h, fov: 38 });
      const at = points.map((p) => project(p, cam, w, h, 38));
      const xs = at.map((p) => p.x), ys = at.map((p) => p.y), e = 0.5;
      assert.ok(Math.min(...xs) >= rect.left - e && Math.max(...xs) <= rect.right + e && Math.min(...ys) >= rect.top - e && Math.max(...ys) <= rect.bottom + e, 'inside');
      const gapX = Math.max(...xs) - Math.min(...xs) > rect.right - rect.left - 2, gapY = Math.max(...ys) - Math.min(...ys) > rect.bottom - rect.top - 2;
      assert.ok(gapX || gapY, 'as big as it can be');
    }
  }
});

test('seven helpers take two rows, one of them behind the lead; wide windows get wide rows', () => {
  const mk = (n, key = 'L', t = 0) => [{ key, kind: 'session', parent: null, firstTs: t }, ...Array.from({ length: n }, (_, k) => ({ key: key + k, kind: 'sub', parent: key, firstTs: t + k + 1, model: 'Sonnet 5.6' }))];
  const { seat } = layoutOffice(mk(7), 1.6);
  assert.equal(new Set([...seat.values()].map(([, z]) => z.toFixed(2))).size, 2);
  assert.equal(seat.get('L6')[0], seat.get('L')[0], 'the seventh sits behind its lead');
  const rowsOf = (n) => new Set([...layoutOffice(mk(n), 1.6).seat.values()].map(([, z]) => z.toFixed(2))).size;
  assert.deepEqual([0, 3, 4, 5, 7, 9, 10].map(rowsOf), [1, 1, 1, 2, 2, 2, 3]);
  for (let n = 0; n < 24; n++) { const at = [...layoutOffice(mk(n), 1.6).seat.values()].map(String); assert.equal(new Set(at).size, n + 1, 'nobody shares a desk'); }
  const many = Array.from({ length: 6 }, (_, i) => mk(2, 'G' + i, i * 100)).flat();
  const rowsAt = (aspect) => new Set([...layoutOffice(many, aspect).pods.values()].map((p) => p.z)).size;
  assert.ok(rowsAt(3) < rowsAt(0.6), `${rowsAt(3)} rows in a wide window, ${rowsAt(0.6)} in a tall one`);
});

test('the same note several times in a row is shown once', () => {
  const n = (t) => ({ k: 'note', t }), folded = foldNotes([n('a'), n('a'), n('a'), { k: 'say', t: 'x' }, n('a'), n('b')]);
  assert.deepEqual(folded.map((l) => l.t), ['a ×3', 'x', 'a', 'b']);
});

test('good and bad news in test output', () => {
  for (const l of ['# pass 132', '12 passed', '✓ works', 'ok', '38 passed, 0 failed', 'Found 0 errors. All ok']) assert.equal(mood(l), 'ok', l);
  for (const l of ['# fail 2', '1 failed, 3 passed', 'TypeError: x', 'error TS2304', '✖ broken', 'not ok 3']) assert.equal(mood(l), 'bad', l);
  for (const l of ['# fail 0', '0 errors', '# pass 0', 'M src/app.js', '# tests 3']) assert.equal(mood(l), '', l);
});

test('day and night', async () => {
  const { nightAt } = await import('../public/scene/room.js');
  assert.deepEqual([0, 3, 6, 12, 17, 20, 23.9].map(nightAt), [1, 1, 1, 0, 0, 1, 1]);
  for (let h = 0; h < 24; h += 0.1) assert.ok(Math.abs(nightAt(h) - nightAt(h + 0.05)) < 0.05, 'no sudden switch');
});

test('employee of the day: the most tool calls today, never someone who was fired', async () => {
  const { employeeOfTheDay } = await import('../public/scene/fun.js');
  const e = (l) => employeeOfTheDay(l)?.key;
  assert.equal(e([{ key: 'a', today: 3 }, { key: 'b', today: 9 }, { key: 'c', today: 20, status: 'fired' }]), 'b');
  assert.equal(e([{ key: 'b', today: 4 }, { key: 'a', today: 4 }]), 'a', 'a tie does not flip back and forth');
  assert.equal(e([{ key: 'a', today: 0 }]), undefined);
});
