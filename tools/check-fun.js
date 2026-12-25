'use strict';
// Clicks through the fun things, the sounds and the panel in a real (muted) window, against a tiny made-up office where nothing happens unless this script writes it.
//   node tools/check-fun.js <folder for pictures> [--x 1920]
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const out = process.argv[2];
const PORT = 4532;
const { chromium, X } = require('./browser');
const ROOT = path.join(os.tmpdir(), 'agent-office2-fun');
const bad = [];
const ok = (c, what) => { console.log(c ? '  ok ' : 'FAIL ', what); if (!c) bad.push(what); };

// the made-up office
fs.rmSync(ROOT, { recursive: true, force: true });
const dir = path.join(ROOT, 'X--demo-notes'), cwd = 'X:\\demo\\notes';
fs.mkdirSync(path.join(dir, 'lead-1', 'subagents'), { recursive: true });
const LEAD = path.join(dir, 'lead-1.jsonl'), REST = path.join(dir, 'lead-2.jsonl'), SUB = path.join(dir, 'lead-1', 'subagents', 'agent-a0000000000000001.jsonl');
const write = (f, r) => fs.appendFileSync(f, JSON.stringify({ cwd, timestamp: new Date().toISOString(), ...r }) + '\n');
const user = (f, text) => write(f, { type: 'user', message: { role: 'user', content: text } });
const say = (f, text, stop) => write(f, { type: 'assistant', message: { model: 'claude-opus-5-5', content: [{ type: 'text', text }], stop_reason: stop } });
let id = 0;
const run = async (f, command, result, wait = 700) => {
  const t = 'toolu_fun_' + ++id;
  write(f, { type: 'assistant', message: { model: 'claude-opus-5-5', content: [{ type: 'tool_use', id: t, name: 'Bash', input: { command } }], stop_reason: 'tool_use' } });
  await new Promise((r) => setTimeout(r, wait));
  write(f, { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: t, content: result }] } });
};
write(LEAD, { type: 'custom-title', customTitle: 'Make the notes sync', sessionId: 'lead-1' });
user(LEAD, 'Make the notes sync.\n' + Array.from({ length: 14 }, (_, n) => `Point ${n + 1}: keep this one in mind.`).join('\n'));
write(REST, { type: 'custom-title', customTitle: 'Finished chat', sessionId: 'lead-2' });
user(REST, 'Say hi.'); say(REST, 'Hi!', 'end_turn');
fs.writeFileSync(SUB.replace('.jsonl', '.meta.json'), JSON.stringify({ agentType: 'Explore', description: 'Find the callers', model: 'claude-sonnet-5-5', finished: false }));
user(SUB, 'Find the callers.');

(async () => {
  await run(LEAD, 'ls -la', Array.from({ length: 30 }, (_, n) => `file-${n + 1}.txt`).join('\n'), 0);
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server.js'), '--port', String(PORT), '--root', ROOT], { stdio: 'ignore', env: { ...process.env, AGENT_OFFICE2_DEMO: '1', AGENT_OFFICE2_CODEX_HOME: ROOT + '-none' } });
  let browser;
  try {
    browser = await chromium.launch({ headless: false, args: [`--window-position=${X + 40},40`, '--window-size=1400,900', '--mute-audio'] });
    const page = await browser.newPage({ viewport: { width: 1380, height: 800 } });
    page.on('pageerror', (e) => bad.push('page error: ' + e.message));
    page.on('console', (m) => { if (m.type() === 'error') bad.push('console: ' + m.text()); });
    for (let n = 0; ; n++) { try { await page.goto(`http://localhost:${PORT}`); break; } catch (e) { if (n > 30) throw e; await page.waitForTimeout(200); } }
    await page.waitForFunction(() => window.__office && window.__office.cubicles.size === 3);
    await page.waitForTimeout(1500);
    const shot = (n) => page.screenshot({ path: path.join(out, 'fun-' + n + '.jpg'), type: 'jpeg', quality: 82 });
    const played = () => page.evaluate(() => window.__office.sounds.played.slice());
    const spotOf = (what) => page.evaluate((what) => {
      const o = window.__office, r = o.renderer.domElement.getBoundingClientRect(), V = o.camera.position.clone();
      if (what === 'cat') { o.lounge.cat.root.getWorldPosition(V); V.y += 0.2; }
      else { const c = [...o.cubicles.values()].find((c) => c.agent.title === what); c.carrier.getWorldPosition(V); V.y = c.lift + 0.4; }
      V.project(o.camera);
      return [r.left + (V.x + 1) / 2 * r.width, r.top + (1 - V.y) / 2 * r.height];
    }, what);

    // nothing makes a sound before the first click, and the light follows the button
    ok((await played()).length === 0, 'silent until the first click');
    await page.evaluate(() => window.__office.setLight('day')); await page.waitForTimeout(1500);
    await shot('01-day');
    await page.evaluate(() => window.__office.setLight('auto')); await page.waitForTimeout(1800);
    const auto = await page.evaluate(() => window.__office.light());
    await page.click('#light-mode'); await page.waitForTimeout(1800);
    const flipped = await page.evaluate(() => window.__office.light());
    ok(Math.abs(auto - flipped) > 0.4, `the light button flips day and night (${auto.toFixed(2)} to ${flipped})`);
    await page.evaluate(() => window.__office.setLight('night')); await page.waitForTimeout(1500);
    await shot('02-night');
    await page.evaluate(() => window.__office.setLight('day')); await page.waitForTimeout(1200);

    // the cat
    let [x, y] = await spotOf('cat');
    await page.mouse.move(x, y); await page.waitForTimeout(150);
    ok((await page.textContent('#tip')).includes('Semicolon'), 'pointing at the cat says who it is');
    await page.mouse.click(x, y); await page.waitForTimeout(500);
    ok(await page.evaluate(() => localStorage.getItem('agentOffice2.pets') === '1' && window.__office.lounge.cat.awake > 0.5), 'a click pets it and it wakes up');
    ok((await played()).includes('purr'), 'it purrs');
    ok(!(await page.evaluate(() => document.querySelector('.panel').classList.contains('open'))), 'and no panel opens');
    await shot('03-cat');

    // test results, seen from the overview
    await run(LEAD, 'npm test', '# tests 12\n# pass 12\n# fail 0');
    await page.waitForFunction(() => window.__office.sounds.played.includes('pass'), null, { timeout: 6000 }).catch(() => {});
    await page.waitForTimeout(200); await shot('04-pass');
    ok((await played()).includes('pass'), 'tests passed: confetti and a cheer');
    await page.waitForTimeout(3500);
    await run(LEAD, 'npm test', '# tests 12\n# pass 10\n# fail 2');
    await page.waitForFunction(() => window.__office.clouds.list.length, null, { timeout: 6000 }).catch(() => {});
    await page.waitForTimeout(800); await shot('05-fail');
    ok((await played()).includes('fail') && await page.evaluate(() => window.__office.clouds.list.length === 1), 'tests failed: a rain cloud');

    // the panel
    [x, y] = await spotOf('Make the notes sync');
    await page.mouse.click(x, y); await page.waitForTimeout(1600); await shot('06-panel');
    const panel = await page.evaluate(() => {
      const q = (s) => document.querySelector(s), box = (s) => q(s).getBoundingClientRect(), f = q('#p-feed');
      return { title: q('#p-title').textContent, facts: q('#p-facts').textContent, team: q('#p-crew').textContent, more: !q('#p-task-more').hidden, feedEnd: f.scrollHeight - f.scrollTop - f.clientHeight, feedH: f.clientHeight, inside: box('#p-feed').bottom <= box('#panel').bottom, wide: q('#panel').scrollWidth <= q('#panel').clientWidth, long: q('.feed .more')?.textContent };
    });
    ok(panel.title === 'Make the notes sync', 'the right desk opened');
    ok(panel.facts.includes('2 failed, 10 passed'), 'facts: ' + panel.facts);
    ok(panel.more && panel.long === 'Show 21 earlier lines', 'a long message and long output are folded');
    ok(panel.feedEnd < 3 && panel.feedH > 150 && panel.inside && panel.wide, `the feed starts at its end, ${Math.round(panel.feedH)} px high, inside the panel`);
    await page.click('#p-task-more'); ok(await page.evaluate(() => document.querySelector('#p-task').clientHeight > 100), 'show all opens the message');
    await page.click('#p-task-more');
    // is the whole monitor in the free part of the window?
    const fits = await page.evaluate(() => { const o = window.__office, c = [...o.cubicles.values()].find((c) => c.agent.title === 'Make the notes sync'), right = document.querySelector('#panel').getBoundingClientRect().left; return c.peekPoints().slice(0, 4).every(([a, b, d]) => { const v = o.camera.position.clone().set(a, b, d).project(o.camera), px = (v.x + 1) / 2 * innerWidth, py = (1 - v.y) / 2 * innerHeight; return px > 0 && px < right && py > 60 && py < innerHeight; }); });
    ok(fits, 'its whole screen is in view beside the panel');
    ok(await page.evaluate(() => window.__office.clouds.list.every((c) => c.size === 0)), 'the rain cloud does not hang in front of the screen');

    // coffee
    await page.click('#p-coffee'); await page.waitForTimeout(1200); await shot('07-coffee');
    const lead = () => page.evaluate(() => { const c = [...window.__office.cubicles.values()].find((c) => c.agent.title === 'Make the notes sync'); return { cup: !!c.cup && c.cup.visible, line: c.lastLine, speech: c.speechSprite.visible, perk: performance.now() / 1000 < c.perkUntil }; });
    let s = await lead();
    ok(s.cup && s.speech && s.perk && (await played()).includes('coffee'), `coffee: “${s.line}”`);
    await page.waitForTimeout(8300); s = await lead();
    ok(!s.cup && !s.perk, 'the cup is gone afterwards');

    // to the helper and back
    await page.click('#p-crew .mate'); await page.waitForTimeout(1200); await shot('08-helper');
    ok(await page.textContent('#p-title') === 'Find the callers', 'a click on its helper goes there');
    await page.click('#p-crew .mate'); await page.waitForTimeout(300);
    ok(await page.textContent('#p-title') === 'Make the notes sync', 'and back to its lead');
    await page.click('#next'); await page.waitForTimeout(200);
    ok(await page.textContent('#p-title') !== 'Make the notes sync', 'next desk');

    // mute: remembered, silent, M works too
    await page.click('#mute');
    const before = (await played()).length;
    await page.click('#p-bonk'); await page.waitForTimeout(500);
    ok((await played()).length === before && await page.getAttribute('#mute', 'aria-pressed') === 'true', 'muted: a bonk makes no sound');
    await page.reload(); await page.waitForFunction(() => window.__office && window.__office.cubicles.size === 3); await page.waitForTimeout(1200);
    ok(await page.evaluate(() => window.__office.sounds.muted), 'still muted after a reload');
    ok(await page.evaluate(() => !window.__office.confetti.live && !window.__office.clouds.list.length), 'and the old test result does not set off anything again');
    await page.keyboard.press('m');
    ok(!(await page.evaluate(() => window.__office.sounds.muted)), 'M turns the sound back on');

    // party
    await page.click('#party'); await page.waitForTimeout(2600); await shot('09-party');
    ok(await page.isDisabled('#party') && await page.evaluate(() => window.__office.lounge.pizza.visible) && (await played()).includes('party'), 'party: pizza on the counter, button off meanwhile');
    await page.waitForTimeout(6000);
    ok(!(await page.isDisabled('#party')), 'the button is back after the party');

    // its turn ends while its panel is open: bonk it on the way to its break
    [x, y] = await spotOf('Make the notes sync');
    await page.mouse.click(x, y); await page.waitForTimeout(1200);
    say(LEAD, 'Done.', 'end_turn');
    const off = await page.waitForFunction(() => { const c = [...window.__office.cubicles.values()].find((c) => c.agent.title === 'Make the notes sync'); return c.path && c.dest === 'lounge'; }, null, { timeout: 12000 }).catch(() => null);
    ok(off, 'it sets off for its break');
    await page.waitForTimeout(700); await page.click('#p-bonk'); await page.waitForTimeout(900); await shot('10-bonk-walking');
    const w = await page.evaluate(() => { const o = window.__office, c = [...o.cubicles.values()].find((c) => c.agent.title === 'Make the notes sync'), p = c.carrier.getWorldPosition(o.camera.position.clone()).project(o.camera); return { rush: performance.now() / 1000 < c.rushUntil, x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight, right: document.querySelector('#panel').getBoundingClientRect().left }; });
    ok(w.rush && w.x > 0 && w.x < w.right && w.y > 60 && w.y < 800, 'bonked on the way, and still in view');
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 400, height: 760 }); await page.waitForTimeout(700); await shot('10b-phone');
    ok(await page.evaluate(() => { const c = document.querySelector('#counts'); return c.scrollWidth <= c.clientWidth && document.documentElement.scrollWidth <= innerWidth; }), 'at 400 px the counts fit the top bar');
    await page.setViewportSize({ width: 1380, height: 800 });

    // everybody done and quiet: nothing is drawn any more
    say(SUB, 'Found them.', 'end_turn');
    fs.writeFileSync(SUB.replace('.jsonl', '.meta.json'), JSON.stringify({ agentType: 'Explore', description: 'Find the callers', model: 'claude-sonnet-5-5', finished: true }));
    await page.waitForTimeout(11000); await shot('11-all-done');
    const still = await page.evaluate(async () => { const p = window.__office.perf, n = []; for (let k = 0; k < 60; k++) { const f = p.frames; await new Promise((r) => setTimeout(r, 500)); n.push(p.frames - f); } return n; });
    ok(still.filter((n) => n === 0).length >= 24, 'drawing stops when nothing moves: ' + still.filter((n) => n === 0).length / 2 + ' of 30 s without a single frame (per half second: ' + still.join(' ') + ')');
  } catch (e) { bad.push(e.message); console.error(e); }
  finally { if (browser) await browser.close(); srv.kill(); }
  console.log(bad.length ? `\n${bad.length} problem(s):\n- ${[...new Set(bad)].join('\n- ')}` : '\nall good');
  process.exit(bad.length ? 1 : 0);
})();
