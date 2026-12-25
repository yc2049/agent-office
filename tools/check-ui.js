'use strict';
// Clicks through bonk and fire in a real window, against its own demo office.
//   node tools/check-ui.js <folder for pictures> [--x 1920]
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const out = process.argv[2];
const PORT = 4529;
const { chromium, X } = require('./browser');
const ROOT = path.join(os.tmpdir(), 'agent-office2-check');
const bad = [];
const ok = (c, what) => { console.log(c ? '  ok ' : 'FAIL ', what); if (!c) bad.push(what); };

(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, 'demo-server.js'), '--port', String(PORT), '--chill', '3', '--codex', '0', '--root', ROOT], { stdio: 'ignore' });
  let browser;
  try {
    browser = await chromium.launch({ headless: false, args: [`--window-position=${X + 40},40`, '--window-size=1400,900', '--mute-audio'] });
    const open = async (opts) => {
      const ctx = await browser.newContext(opts);
      const page = await ctx.newPage();
      page.on('pageerror', (e) => bad.push('page error: ' + e.message));
      page.on('console', (m) => { if (m.type() === 'error') bad.push('console: ' + m.text()); });
      for (let n = 0; ; n++) { try { await page.goto(`http://localhost:${PORT}`); break; } catch (e) { if (n > 30) throw e; await page.waitForTimeout(200); } }
      await page.waitForFunction(() => window.__office && window.__office.cubicles.size > 0);
      await page.waitForTimeout(1800);
      return page;
    };
    const shot = (page, n) => page.screenshot({ path: path.join(out, n + '.jpg'), type: 'jpeg', quality: 80 });
    // a real mouse click on a worker
    const pick = async (page, where, role) => {
      const p = await page.evaluate(([where, role]) => {
        const o = window.__office, r = o.renderer.domElement.getBoundingClientRect();
        for (const c of o.cubicles.values()) {
          if (role && c.role !== role) continue;
          if (where === 'walk' ? !c.path : c.where !== where || c.path) continue;
          if (where === 'desk' && c.agent.status !== 'working') continue;
          const v = c.carrier.getWorldPosition(c.target.clone()); v.y = c.lift + 0.4; v.project(o.camera);
          const x = r.left + (v.x + 1) / 2 * r.width, y = r.top + (1 - v.y) / 2 * r.height;
          if (x < 20 || y < 80 || x > r.width - 20 || y > r.height - 130) continue;
          return { x, y, key: c.key };
        }
        return null;
      }, [where, role]);
      if (!p) return null;
      await page.mouse.click(p.x, p.y);
      await page.waitForTimeout(900);
      return page.evaluate((key) => { const t = document.querySelector('#p-title').textContent, c = window.__office.cubicles.get(key); return c && c.agent.title === t && document.querySelector('.panel').classList.contains('open') ? { key, where: c.where, title: t, role: c.role } : null; }, p.key); // by key: two chats can have the same name
    };
    const st = (page, key) => page.evaluate((key) => { const c = window.__office.cubicles.get(key), o = window.__office; if (!c) return null; const p = c.carrier.getWorldPosition(c.target.clone()); p.y = c.lift + 0.4; const d = p.distanceTo(o.camera.position); p.project(o.camera); return { dest: c.dest, where: c.where, status: c.agent.status, box: !!c.box, speech: c.speechSprite.visible, line: c.lastLine, rush: performance.now() / 1000 < c.rushUntil, sx: (p.x + 1) / 2 * innerWidth, sy: (1 - p.y) / 2 * innerHeight, d, combo: o.mallet.combo }; }, key);
    const inView = (s, page) => { const v = page.viewportSize() || { width: 1380, height: 780 }; return s.sx > 0 && s.sx < v.width && s.sy > 0 && s.sy < v.height; };

    const page = await open({ viewport: { width: 1380, height: 780 } });
    await shot(page, '00-overview');
    let a = await pick(page, 'desk', 'helper');
    ok(a, 'opened a helper by clicking it');
    await shot(page, '01-peek');
    await page.click('#p-bonk');
    for (const [n, ms] of [['02-raise', 130], ['03-hit', 60], ['04-stars', 120], ['05-startled', 500], ['06-rush', 1300]]) { await page.waitForTimeout(ms); await shot(page, n); }
    let s = await st(page, a.key);
    ok(s.rush && s.line && s.speech, `it rushes and says “${s.line}”`);
    ok(inView(s, page) && s.sx < 1380 - 469, `the worker is in the free part of the window (${Math.round(s.sx)},${Math.round(s.sy)})`);
    for (let k = 0; k < 3; k++) { await page.click('#p-bonk'); await page.waitForTimeout(60); }
    await page.waitForTimeout(1100);
    s = await st(page, a.key);
    ok(s.combo === 3, `three quick clicks: combo ${s.combo}`);
    await shot(page, '07-combo');
    await page.waitForTimeout(8900);
    s = await st(page, a.key);
    ok(!s.rush, 'back to normal after the rush');
    await shot(page, '08-back-to-screen');

    // confirm, keep it, Esc, then really press Fire (the demo only pretends)
    await page.click('#p-fire'); await page.waitForTimeout(350);
    ok(await page.evaluate(() => document.activeElement.id === 'p-keep'), 'the safe button has focus');
    await shot(page, '09-confirm-helper');
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => document.querySelector('.panel').classList.contains('open') && document.querySelector('#p-confirm').inert), 'Esc only closes the question');
    s = await st(page, a.key); ok(s.status !== 'fired', 'and nothing was fired');
    await page.click('#p-fire'); await page.waitForTimeout(250); await page.click('#p-yes');
    await page.waitForTimeout(1500); await shot(page, '10-fired');
    s = await st(page, a.key);
    ok(s && s.status === 'fired' && s.box && s.dest === 'out', 'fired: it packed a box and is walking out');
    ok(await page.isDisabled('#p-fire') && await page.isDisabled('#p-bonk'), 'both buttons are off now');
    await page.waitForTimeout(2500); await shot(page, '11-walkout');
    s = await st(page, a.key); ok(s && inView(s, page), 'the camera walks along');

    await page.keyboard.press('Escape'); await page.waitForTimeout(1200);
    a = await pick(page, 'lounge');
    if (a) {
      await page.click('#p-bonk'); await page.waitForTimeout(1300); await shot(page, '12-lounge');
      s = await st(page, a.key); ok(inView(s, page) && s.rush, `lounge: “${s.line}”`);
      await page.keyboard.press('Escape'); await page.waitForTimeout(1000);
    } else ok(false, 'nobody in the lounge to bonk');
    a = await pick(page, 'desk', 'lead');
    await page.click('#p-fire'); await page.waitForTimeout(300); await shot(page, '13-confirm-lead');
    await page.click('#p-yes'); await page.waitForTimeout(1500);
    const kids = await page.evaluate((k) => [...window.__office.cubicles.values()].filter((c) => c.agent.parent === k).map((c) => c.agent.status), a.key);
    ok(kids.every((x) => x === 'fired'), `lead fired, its ${kids.length} helpers too`);
    await page.keyboard.press('Escape'); await page.waitForTimeout(1500); await shot(page, '14-crew-leaving');
    await page.context().close();

    const small = await open({ viewport: { width: 400, height: 760 }, reducedMotion: 'reduce' });
    a = await pick(small, 'desk') || await pick(small, 'lounge');
    if (a) {
      await small.click('#p-bonk'); await small.waitForTimeout(400); await shot(small, '15-small-reduced');
      s = await st(small, a.key); ok(inView(s, small), 'small window, reduced motion: the worker is visible');
      await small.click('#p-fire'); await small.waitForTimeout(200); await shot(small, '16-small-confirm');
      ok(await small.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing sticks out sideways');
    } else ok(false, 'could not open a desk at 400 px');
  } catch (e) { bad.push(e.message); console.error(e); }
  finally { if (browser) await browser.close(); srv.kill(); }
  console.log(bad.length ? `\n${bad.length} problem(s):\n- ${[...new Set(bad)].join('\n- ')}` : '\nall good');
  process.exit(bad.length ? 1 : 0);
})();
