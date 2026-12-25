'use strict';
// Pictures of every view, to compare before and after a change to the looks.
//   node tools/shots.js <folder> [--real]     (--real: your own agents instead of the demo)
// Opens a window. Presses nothing that reaches an agent.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const out = process.argv[2];
const real = process.argv.includes('--real');
const PORT = real ? 4531 : 4530;
const { chromium, X } = require('./browser');

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const srv = spawn(process.execPath, real
    ? [path.join(__dirname, '..', 'server.js'), '--port', String(PORT)]
    : [path.join(__dirname, 'demo-server.js'), '--port', String(PORT), '--chill', '4', '--leads', process.env.LEADS || '6', '--helpers', '4', '--root', path.join(os.tmpdir(), 'agent-office2-shots')], { stdio: 'ignore' });
  const browser = await chromium.launch({ headless: false, args: [`--window-position=${X + 40},40`, '--window-size=1500,1000', '--mute-audio'] });
  const errors = [];
  try {
    for (const [name, width, height] of [['wide', 1440, 860], ['half', 760, 860], ['phone', 400, 800]]) {
      const ctx = await browser.newContext({ viewport: { width, height } });
      const page = await ctx.newPage();
      page.on('pageerror', (e) => errors.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      for (let n = 0; ; n++) { try { await page.goto(`http://localhost:${PORT}`); break; } catch (e) { if (n > 30) throw e; await page.waitForTimeout(200); } }
      await page.waitForFunction(() => window.__office && window.__office.cubicles.size > 0, null, { timeout: 15000 });
      await page.waitForTimeout(name === 'wide' ? 6000 : 1800);
      const shot = (n) => page.screenshot({ path: path.join(out, `${name}-${n}.jpg`), type: 'jpeg', quality: 85 });
      await shot('overview');
      // one of each kind, preferring one with a screenshot, opened with the mouse
      const wanted = name === 'wide' ? ['lead', 'helper', 'advisor', 'lounge'] : ['lead', 'helper'];
      for (const w of wanted) {
        const p = await page.evaluate((w) => {
          const o = window.__office, r = o.renderer.domElement.getBoundingClientRect(), list = [];
          for (const c of o.cubicles.values()) {
            if (w === 'lounge' ? c.where !== 'lounge' : c.role !== w || c.where !== 'desk') continue;
            const v = c.carrier.getWorldPosition(c.target.clone()); v.y = c.lift + 0.4; v.project(o.camera);
            const x = r.left + (v.x + 1) / 2 * r.width, y = r.top + (1 - v.y) / 2 * r.height;
            const el = document.elementFromPoint(x, y);
            if (el === o.renderer.domElement) list.push({ x, y, s: c.agent.shot ? 0 : 1 });
          }
          return list.sort((a, b) => a.s - b.s)[0] || null;
        }, w);
        if (!p) { console.log(name, w, 'none to click'); continue; }
        await page.mouse.click(p.x, p.y);
        await page.waitForTimeout(1500);
        await shot(w);
        await page.keyboard.press('Escape');
        await page.waitForTimeout(1100);
      }
      await ctx.close();
    }
  } finally { await browser.close(); srv.kill(); }
  console.log(errors.length ? 'page errors:\n' + [...new Set(errors)].join('\n') : 'no page errors');
})().catch((e) => { console.error(e); process.exit(1); });
