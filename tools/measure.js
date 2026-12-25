'use strict';
// Frame-time check in a real (visible) Chrome window.
//   1. start an office:   node tools/demo-server.js        (41 busy desks on port 4528)
//   2. run:               node tools/measure.js [--url http://localhost:4528] [--x 1920]
// Prints the display refresh rate it saw, fps reached, average and worst frame, and long tasks,
// for the overview and for a peek. Run on a quiet PC: other heavy apps make the numbers useless.

const { chromium, X } = require('./browser');
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
const URL = arg('--url', 'http://localhost:4528');

async function sample(page, seconds) {
  return page.evaluate(async (secs) => {
    const ts = [];
    await new Promise((r) => { const f = (t) => { ts.push(t); ts.length < 240 ? requestAnimationFrame(f) : r(); }; requestAnimationFrame(f); });
    const gaps = ts.slice(1).map((t, i) => t - ts[i]).sort((a, b) => a - b);
    const displayHz = Math.round(1000 / gaps[gaps.length >> 1]);
    const long = [];
    const po = new PerformanceObserver((l) => l.getEntries().forEach((e) => long.push(Math.round(e.duration))));
    po.observe({ type: 'longtask' });
    const p = window.__office.perf;
    p.reset();
    await new Promise((r) => setTimeout(r, secs * 1000));
    po.disconnect();
    return { displayHz, fps: Math.round((p.frames - 1) / secs), avgMs: +(p.sum / Math.max(1, p.frames - 1)).toFixed(2), worstMs: +p.worst.toFixed(1), longTasks: long, desks: window.__office.cubicles.size, drawCalls: window.__office.renderer.info.render.calls };
  }, seconds);
}

(async () => {
  const browser = await chromium.launch({ headless: false, args: [`--window-position=${X + 40},40`, '--window-size=1600,950'] });
  try {
    const page = await browser.newPage({ viewport: null });
    await page.goto(URL);
    await page.waitForFunction(() => window.__office && window.__office.cubicles.size > 0, null, { timeout: 15000 });
    await page.waitForTimeout(2500);
    console.log('overview', await sample(page, 6));
    // open a desk with the mouse, like a person would
    await page.mouse.click(800, 520);
    await page.waitForTimeout(1200);
    console.log('peek', await sample(page, 6));
  } finally {
    await browser.close();
  }
})().catch((e) => { console.error(e); process.exit(1); });
