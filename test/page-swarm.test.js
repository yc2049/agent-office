const test = require('node:test');
const assert = require('node:assert');
const load = async () => ({ ...await import('../public/logic/swarm.js'), ...await import('../public/logic/burn.js'), ...await import('../public/logic/orders.js') });
const crew = (n, status = 'working') => Array.from({ length: n }, (_, i) => ({ key: 'h' + i, parent: 'lead', status }));

test('8 working helpers of one chat are a swarm, 25 a mega swarm', async () => {
  const { swarmLevel } = await load();
  assert.equal(swarmLevel(crew(7)).level, 0);
  assert.equal(swarmLevel(crew(8)).level, 1);
  assert.equal(swarmLevel(crew(25)).level, 2);
  assert.equal(swarmLevel(crew(30, 'done')).level, 0);
  assert.equal(swarmLevel([...crew(5), ...crew(5).map((a) => ({ ...a, parent: 'other' }))]).level, 0);
});

test('one swarm, one siren', async () => {
  const { Siren } = await load();
  const shouts = [];
  const b = new Siren((s) => shouts.push(s.count));
  for (const n of [9, 0, 8, 7, 8, 7, 9, 26, 24, 26, 3, 8]) b.set(crew(n));
  assert.deepEqual(shouts, [8, 26, 8]); // not on arrival, not again while it wobbles, again after it was over
  b.set([...crew(8), ...crew(9).map((a) => ({ ...a, parent: 'other' }))]);
  assert.deepEqual(shouts, [8, 26, 8, 9], 'another chat has its own siren');
});

test('the burn meter adds helpers to their lead', async () => {
  const { burn, money, tokensText } = await load();
  const u = (cost5, tokens5) => ({ cost5, tokens5 });
  const b = burn([{ key: 'a', title: 'A', tool: 'claude', usage: u(1, 1000) }, { key: 'b', parent: 'a', tool: 'claude', usage: u(4, 5000) }, { key: 'c', title: 'C', tool: 'codex', usage: u(0, 9000) }]);
  assert.equal(b.perMin, 1);
  assert.deepEqual(b.chats.map((c) => [c.key, c.cost, c.tokens]), [['a', 5, 6000], ['c', 0, 9000]]);
  assert.deepEqual([money(8215.37), money(0.4), tokensText(1234567)], ['$8,215', '$0.40', '1.2M']);
});

test("80 is a zerg, and so is any crew whose lead was told to zerg", async () => {
  const { swarmLevel } = await load();
  assert.equal(swarmLevel(crew(80)).level, 3);
  const lead = (word, more, until = 0) => ({ key: "lead", kind: "session", status: "working", told: word && { word, at: 100e3, until }, ...more });
  const hired = (n, firstTs, status) => crew(n, status).map((a) => ({ ...a, firstTs }));
  const zergs = (agents, was) => swarmLevel(agents, was).hives.has("lead");
  assert.ok(zergs([lead(), ...crew(80)]));
  assert.ok(!zergs([lead(), ...crew(79)]));
  assert.ok(zergs([lead("zerg"), ...hired(2, 110e3)]));
  assert.ok(!zergs([lead("zerg")]), "not before anyone is hired");
  assert.ok(!zergs([lead("zerg"), ...hired(1, 110e3)]), "one helper is not a rush");
  assert.ok(!zergs([lead("zerg"), ...hired(5, 50e3)]), "nor are those who were there already");
  assert.ok(!zergs([lead("zerg", {}, 120e3), ...hired(5, 130e3)]), "nor those hired for your next message");
  assert.ok(zergs([lead(), ...hired(2, 110e3)], new Map([["lead", 3]])), "goes on while they work");
  assert.ok(!zergs([lead("zerg"), ...hired(2, 110e3, "done")], new Map([["lead", 3]])), "over once they are done");
  assert.ok(!zergs([lead("zerg", { status: "fired" }), ...hired(2, 110e3)]));
  assert.ok(zergs([lead(null, { zerg: true })]), "a rehearsal starts before its helpers are in");
  assert.deepEqual([swarmLevel([lead("swarm"), ...hired(3, 110e3)]).level, swarmLevel([lead("mega"), ...hired(3, 110e3)]).level], [1, 2]);
});

test("every activity and button has a drawing, and no emoji is left on the page", async () => {
  const fs = require("node:fs"), path = require("node:path"), dir = path.join(__dirname, "..", "public");
  const src = fs.readFileSync(path.join(dir, "ui", "icons.js"), "utf8");
  const names = new Set([...src.matchAll(/^  (\w+): `/gm)].map((m) => m[1]));
  assert.ok(names.size > 30);
  const html = fs.readFileSync(path.join(dir, "index.html"), "utf8"), app = fs.readFileSync(path.join(dir, "logic", "look.js"), "utf8");
  for (const m of html.matchAll(/data-icon="(\w+)"/g)) assert.ok(names.has(m[1]), m[1]);
  const block = app.slice(app.indexOf("const ACTIVITY = {"), app.indexOf("const activityOf"));
  for (const m of block.matchAll(/: \['(\w+)'/g)) assert.ok(names.has(m[1]), m[1]);
  for (const f of fs.readdirSync(dir, { recursive: true }).filter((f) => /\.(js|html|css)$/.test(f))) {
    const left = fs.readFileSync(path.join(dir, f), "utf8").split("\n").filter((l) => /\p{Emoji_Presentation}|\uFE0F/u.test(l));
    assert.deepEqual(left, [], f);
  }
});
