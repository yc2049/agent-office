'use strict';
// Codex agents, swarms, cooking, the megaphone and the burn meter, clicked through in a real (muted)
// window against a demo office. Starts no real agent, leaves the clipboard alone.
//   node tools/check-swarm.js <folder for pictures> [--x 1920] [--only "swarm window|rehearsals"]
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const out = process.argv[2];
const PORT = 4533;
const { chromium, X } = require('./browser');
const ROOT = path.join(os.tmpdir(), 'agent-office2-swarm');
const bad = [];
const ok = (c, what) => { console.log(c ? '  ok ' : 'FAIL ', what); if (!c) bad.push(what); };

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const env = { ...process.env, AGENT_OFFICE2_CODEX: 'C:\\nope\\codex.exe', AGENT_OFFICE2_CLAUDE: process.execPath }; // Codex missing, "Claude" present
  const srv = spawn(process.execPath, [path.join(__dirname, 'demo-server.js'), '--port', String(PORT), '--leads', '3', '--helpers', '4', '--codex', '2', '--steady', '--root', ROOT], { stdio: 'ignore', env });
  let browser;
  try {
    browser = await chromium.launch({ headless: false, args: [`--window-position=${X + 40},40`, '--window-size=1500,960', '--mute-audio'] });
    const open = async (opts) => {
      const ctx = await browser.newContext(opts), page = await ctx.newPage();
      page.setDefaultTimeout(8000);
      await page.addInitScript(() => { window.__copied = []; navigator.clipboard.writeText = async (t) => { window.__copied.push(t); }; });
      page.on('pageerror', (e) => bad.push('page error: ' + e.message));
      page.on('console', (m) => { if (m.type() === 'error' && !/50[0]|400/.test(m.text())) bad.push('console: ' + m.text()); });
      for (let n = 0; ; n++) { try { await page.goto(`http://localhost:${PORT}`); break; } catch (e) { if (n > 30) throw e; await page.waitForTimeout(200); } }
      await page.waitForFunction(() => window.__office && [...window.__office.cubicles.values()].some((c) => c.bot));
      await page.waitForTimeout(1800);
      return page;
    };
    const page = await open({ viewport: { width: 1440, height: 860 } });
    const shot = (n, p = page) => p.screenshot({ path: path.join(out, 'swarm-' + n + '.jpg'), type: 'jpeg', quality: 82 });
    const list = () => page.evaluate(() => [...window.__office.cubicles.values()].map((c) => ({ key: c.key, bot: c.bot, role: c.role, parent: c.agent.parent, status: c.agent.status, title: c.agent.title, rehearsal: !!c.agent.rehearsal, dest: c.dest, hat: !!(c.hat && c.hat.visible), fire: !!(c.flames && c.flames.visible), line: c.lastLine, k: c.screen.k })));
    const go = async (key, p = page) => {
      const spot = await p.evaluate((key) => { const o = window.__office, c = o.cubicles.get(key), r = o.renderer.domElement.getBoundingClientRect(), v = c.carrier.getWorldPosition(c.target.clone()); v.y = c.lift + 0.4; v.project(o.camera); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }, key);
      await p.mouse.click(...spot); await p.waitForTimeout(1500);
      return p.textContent('#p-title');
    };
    const back = async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(1200); };
    const played = () => page.evaluate(() => window.__office.sounds.played.slice());
    const last = () => page.evaluate(() => window.__copied.at(-1) || '');

    const only = process.argv.indexOf('--only') > 0 && new RegExp(process.argv[process.argv.indexOf('--only') + 1]);
    const part = async (name, run) => {
      if (only && !only.test(name)) return;
      try { await run(); } catch (e) {
        ok(false, name + ': ' + e.message.split('\n')[0]);
        if (!page.isClosed()) { await shot('snag-' + name.replace(/\W+/g, '-').slice(0, 30)).catch(() => {}); for (let n = 0; n < 3; n++) { await page.keyboard.press('Escape'); await page.waitForTimeout(500); } }
      }
    };
    await shot('01-office');
    let all = await list();
    const botHelper = all.find((a) => a.bot && a.role === 'helper'), botLead = all.find((a) => a.bot && a.role === 'lead' && all.some((b) => b.parent === a.key));
    ok(botHelper && botLead, `Codex: ${all.filter((a) => a.bot).length} desks beside ${all.filter((a) => !a.bot).length} Claude desks`);

    // ---- a Codex helper: peek, and the order to copy
    await part("a Codex helper: peek, and the order to copy", async () => {
    ok(await go(botHelper.key) === botHelper.title, 'opened a Codex helper by clicking it');
    await page.waitForFunction(() => /tokens/.test(document.querySelector('#p-facts').textContent), null, { timeout: 10000 }).catch(() => {}); // it may not have used any yet
    ok(/Codex, GPT/.test(await page.textContent('.panel .meta')) && /tokens/.test(await page.textContent('#p-facts')), 'its panel says Codex, the model and the tokens');
    ok((await page.textContent('#p-feed')).length > 40, 'its screen shows what it does');
    await shot('02-codex-helper');
    await page.click('#p-fire'); await page.waitForTimeout(350); await shot('03-codex-order');
    ok(await page.isVisible('#p-order') && !(await page.isVisible('#p-yes')), 'no Fire button that cannot work: an order to copy');
    await page.click('#p-order'); await page.waitForTimeout(100);
    ok((await last()).includes(`"${botHelper.title}"`), 'the order names the helper');
    await page.keyboard.press('Escape'); await page.waitForTimeout(300); await back();
    });

    // ---- a Codex lead: cook, handover, fire with its helpers
    await part("a Codex lead: cook, handover, fire with its helpers", async () => {
    ok(await go(botLead.key) === botLead.title, 'opened a Codex lead');
    await page.click('#p-handover'); ok((await last()).includes('Claude Code can take over'), 'handover to Claude Code copied');
    await page.click('#p-cook'); await page.waitForTimeout(1300); await shot('04-cook');
    let me = (await list()).find((a) => a.key === botLead.key);
    ok(me.hat && me.fire && (await played()).includes('cook'), `mega cook: hat, flames, “${me.line}”`);
    await page.waitForTimeout(12200); me = (await list()).find((a) => a.key === botLead.key);
    ok(!me.hat && !me.fire, 'the stove is off again afterwards');
    await page.click('#p-fire'); await page.waitForTimeout(300); await shot('05-codex-confirm');
    ok(/open it again in Codex/.test(await page.textContent('#p-confirm')), 'the question explains Codex');
    await page.click('#p-yes'); await page.waitForTimeout(1500); await shot('06-codex-fired');
    all = await list();
    ok(all.filter((a) => a.key === botLead.key || a.parent === botLead.key).every((a) => a.status === 'fired'), 'the Codex lead and its helpers are fired');
    await back();
    });

    // ---- fire only the crew of a Claude lead
    await part("fire only the crew of a Claude lead", async () => {
    all = await list();
    const boss = all.find((a) => !a.bot && a.role === 'lead' && all.filter((b) => b.parent === a.key && b.status === 'working').length > 1);
    if (boss) {
      await go(boss.key);
      // a crew fire that fails must come back as the same question, never as "Fire the lead"
      await page.route('**/api/fire', (q) => q.fulfill({ status: 500, contentType: 'application/json', body: '{"ok":false,"error":"Made-up trouble."}' }), { times: 1 });
      await page.click('#p-crewfire'); await page.waitForTimeout(300); await page.click('#p-yes'); await page.waitForTimeout(400);
      await page.click('#p-bonk'); await page.waitForTimeout(2500);
      ok(/whole crew/.test(await page.textContent('#p-confirm-h')) && /Made-up trouble/.test(await page.textContent('#p-confirm-e')), 'a failed crew fire still asks about the crew');
      await page.click('#p-keep'); await page.waitForTimeout(400);
      await page.click('#p-crewfire'); await page.waitForTimeout(300); await shot('07-crew-confirm');
      ok(/whole crew/.test(await page.textContent('#p-confirm-h')), 'asks before it fires a whole crew');
      await page.click('#p-yes'); await page.waitForTimeout(1500); await shot('08-crew-leaving');
      all = await list();
      ok(all.filter((a) => a.parent === boss.key).every((a) => a.status !== 'working') && all.find((a) => a.key === boss.key).status !== 'fired', 'its crew packs up, the lead stays');
    } else ok(false, 'no lead with a working crew');
    if (await page.evaluate(() => document.querySelector('.panel').classList.contains('open'))) await back();
    });

    // ---- burn meter
    await part("burn meter", async () => {
    await page.waitForTimeout(800);
    ok(/^\W*\$\d+\.\d\d a minute$/.test((await page.innerText('#meter')).trim()), 'burn meter: ' + (await page.innerText('#meter')).trim());
    await page.click('#meter'); await page.waitForTimeout(350); await shot('09-burn');
    const burn = await page.innerText('#burn');
    ok(/tokens in the last 5 minutes/.test(burn) && /5-hour limit.*62% used/s.test(burn) && /7-day limit.*85% used/s.test(burn), 'it shows the chats and the Codex plan');
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    ok(!(await page.evaluate(() => window.__office.meter.isOpen)), 'Esc closes it');
    });

    // ---- the megaphone
    await part("the megaphone", async () => {
    await page.click('#horn'); await page.waitForTimeout(500); await shot('10-horn');
    ok((await played()).includes('horn') && await page.isDisabled('#horn'), 'back to work: the horn sounds, then rests a moment');
    });

    // ---- the swarm window
    await part("the swarm window", async () => {
    await page.keyboard.type('swarm', { delay: 40 }); await page.waitForTimeout(500);
    ok(await page.evaluate(() => window.__office.swarm.isOpen && !window.__office.sounds.muted), 'typing "swarm" opens the window (and M does not mute)');
    ok(await page.evaluate(() => document.activeElement.id === 'swarm-task' && document.activeElement.value === ''), 'ready to type, still empty');
    await page.click('#swarm-copy'); await page.waitForTimeout(100);
    ok(/Write down/.test(await page.textContent('#swarm-msg')), 'an empty job is refused in words');
    await page.keyboard.type('Build the harbour "level" & the boats');
    await page.click('.size:nth-child(2)');
    ok(await page.textContent('#swarm-count') === '53 helpers', 'Mega swarm is 53');
    await page.click('#swarm-copy'); await page.waitForTimeout(300);
    ok(/Swarm this: Build the harbour "level" & the boats/.test(await last()) && /up to 53 helpers/.test(await last()), 'the prompt is copied');
    await shot('11-window');
    await page.click('[name=swarm-tool][value=both]'); await page.waitForTimeout(100);
    ok(await page.isDisabled('#swarm-go') && /Codex isn't installed/.test(await page.textContent('#swarm-missing')), 'without Codex: says so, real start is off');
    await shot('12-no-codex');
    await page.click('[name=swarm-tool][value=claude]');
    await page.click('#swarm-go'); await page.waitForTimeout(350); await shot('13-confirm');
    ok(await page.evaluate(() => document.activeElement.id === 'swarm-no'), 'a real start asks first, and the safe button has focus');
    await page.keyboard.press('Escape'); await page.waitForTimeout(300);
    ok(await page.evaluate(() => window.__office.swarm.isOpen && !document.querySelector('#swarm-ask').classList.contains('open')), 'Esc closes only the question');
    await page.click('#swarm-go'); await page.waitForTimeout(300); await page.click('#swarm-yes'); await page.waitForTimeout(500);
    ok(/demo office/.test(await page.textContent('#swarm-msg')), 'the demo starts nothing real, and says so');
    });

    // ---- rehearsals
    await part("rehearsals", async () => {
    const sample = (secs) => page.evaluate(async (secs) => {
      const ts = []; await new Promise((r) => { const f = (t) => { ts.push(t); ts.length < 90 ? requestAnimationFrame(f) : r(); }; requestAnimationFrame(f); });
      const g = ts.slice(1).map((t, i) => t - ts[i]).sort((a, b) => a - b), p = window.__office.perf, long = [];
      const po = new PerformanceObserver((l) => l.getEntries().forEach((e) => long.push(Math.round(e.duration)))); po.observe({ type: 'longtask' });
      p.reset(); await new Promise((r) => setTimeout(r, secs * 1000)); po.disconnect();
      return `${window.__office.cubicles.size} desks: ${Math.round((p.frames - 1) / secs)} fps on a ${Math.round(1000 / g[g.length >> 1])} Hz screen, average ${(p.sum / Math.max(1, p.frames - 1)).toFixed(1)} ms, worst ${p.worst.toFixed(0)} ms, long tasks [${long.join(' ')}]`;
    }, secs);
    console.log('  ...  before:', await sample(3));
    if (!(await page.evaluate(() => window.__office.swarm.isOpen))) { await page.click('#swarm-btn'); await page.waitForTimeout(300); }
    await page.click('.size:nth-child(2)'); await page.click('[name=swarm-tool][value=claude]');
    await page.click('#swarm-rehearse');
    console.log('  ...  arriving, 53:', await sample(8));
    await page.waitForFunction(() => document.querySelector('#banner').classList.contains('mega'), null, { timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(300); await shot('14-mega');
    all = await list();
    ok(all.filter((a) => a.rehearsal && a.role === 'helper').length === 53, '53 helpers arrived');
    ok((await played()).includes('swarm') && all.find((a) => a.rehearsal && a.role === 'lead').hat, 'the siren went and the lead wears the hat');
    console.log('  ...  at work, 53:', await sample(4));
    const one = all.filter((a) => a.rehearsal && a.role === 'helper')[6];
    await go(one.key); await shot('15-rehearsal-peek');
    ok(/Rehearsal/.test(await page.textContent('#p-facts')), 'a peek says it is only a rehearsal');
    if (await page.evaluate(() => document.querySelector('.panel').classList.contains('open'))) await back();
    await page.click('#rehearsal-end'); await page.waitForTimeout(4500);
    ok(!(await list()).some((a) => a.rehearsal), 'End it: they are gone');

    await page.click('#swarm-btn'); await page.waitForTimeout(300); await page.$eval('#swarm-n', (e) => { e.value = 128; e.dispatchEvent(new Event('input', { bubbles: true })); }); await page.click('[name=swarm-tool][value=both]'); await page.click('#swarm-rehearse');
    console.log('  ...  arriving, 128:', await sample(9));
    await shot('16-max');
    all = await list();
    ok(all.filter((a) => a.rehearsal && a.role === 'helper').length === 128 && all.filter((a) => a.rehearsal && a.bot).length === 65, '128 helpers, half of them Codex');
    ok(all.some((a) => a.k < 1), 'late arrivals use small screens');
    console.log('  ...  at work, 128:', await sample(4));
    await page.evaluate(() => window.__office.setLight('night')); await page.waitForTimeout(1500); await shot('17-max-night');
    const late = all.filter((a) => a.k < 1 && a.rehearsal)[0];
    await go(late.key); await shot('18-late-peek');
    ok((await list()).some((a) => a.key === late.key ? a.k === 1 : false) || (await page.textContent('#p-title')) !== late.title, 'a small screen turns sharp when you come and look');
    await page.context().close();
    });

    // ---- zerging
    await part('zerg', async () => {
    const page = await open({ viewport: { width: 1440, height: 860 } });
    await page.keyboard.type('zerg'); await page.waitForTimeout(400);
    ok(await page.evaluate(() => document.querySelector('#swarm').classList.contains('zerg') && document.querySelector('#swarm-h').textContent === 'Zerg it' && document.querySelector('#swarm-count').textContent === '80 helpers' && document.querySelector('#swarm-task').value === ''), 'typing zerg opens the window at 80');
    await shot('20-zerg-window', page);
    await page.click('.size:nth-child(1)');
    ok(await page.evaluate(() => !document.querySelector('#swarm').classList.contains('zerg') && document.querySelector('#swarm-zerg').textContent === ''), 'and 8 is a plain swarm again');
    await page.click('.size:nth-child(3)'); await page.click('[name=swarm-tool][value=claude]');
    await page.evaluate(() => { window.__eggs = new Set(); window.__long = []; window.__ts = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(Math.round(e.duration)))).observe({ type: 'longtask' }); (function look() { window.__ts.push(performance.now()); for (const c of window.__office.cubicles.values()) if (c.egg) window.__eggs.add(c.key); requestAnimationFrame(look); })(); });
    const programs = await page.evaluate(() => window.__office.renderer.info.programs.length);
    await page.click('#swarm-rehearse'); await page.waitForTimeout(11000); // no picture meanwhile: it would hold up the frames we count
    const z = await page.evaluate(() => { const o = window.__office, all = [...o.cubicles.values()].filter((c) => c.agent.rehearsal), g = window.__ts.slice(1).map((t, i) => t - window.__ts[i]); return { programs: o.renderer.info.programs.length, n: all.length, eggs: window.__eggs.size, left: all.filter((c) => c.egg || c.size !== 1).length, feelers: all.filter((c) => c.feelerSize === 1).length, core: all.find((c) => c.lead).coreSize, banner: document.querySelector('#banner').textContent, fps: Math.round(g.length / g.reduce((a, b) => a + b, 0) * 1000), worst: Math.round(Math.max(...g)), long: window.__long.join(' ') }; });
    await shot('22-zerg-all', page);
    ok(z.programs === programs, 'the goo was prepared beforehand: nothing left to compile (' + programs + ' -> ' + z.programs + ')');
    console.log('  ...  zerg arriving:', z.fps, 'fps, worst', z.worst, 'ms, long tasks [' + z.long + ']');
    ok(z.n === 81 && z.eggs > 60 && z.left === 0, `80 helpers, ${z.eggs} seen in an egg, all hatched`);
    ok(z.feelers === 81 && z.core === 1 && /Zerg rush/.test(z.banner), 'feelers on everyone, a hive core, and the banner');
    await page.click('#rehearsal-end'); await page.waitForTimeout(4500);
    ok(await page.evaluate(() => ![...window.__office.cubicles.values()].some((c) => c.agent.rehearsal || c.egg || c.feelerSize)), 'End it: no goo, eggs or feelers left behind');
    const lead = await page.evaluate(() => [...window.__office.cubicles.values()].find((c) => c.lead).key);
    await go(lead, page); await page.click('#p-zerg'); await page.waitForTimeout(200);
    ok(await page.textContent('#p-zerg .l') === 'Now paste it' && await page.evaluate(() => !!document.querySelector('#p-zerg svg')), 'Zerg it copies an order and keeps its picture');
    await page.waitForTimeout(2300);
    ok(await page.textContent('#p-zerg .l') === 'Zerg it', 'and its name comes back');
    await page.context().close();
    });

    // ---- what you say in the chat itself
    await part('said in the chat', async () => {
    const { Chat } = require('./say.js');
    for (const tool of ['claude', 'codex']) {
      const page = await open({ viewport: { width: 1440, height: 860 } });
      const chat = new Chat(ROOT, tool), lead = tool === 'codex' ? 's_codex-' + chat.id : 's_' + chat.id, kid = (h) => (tool === 'codex' ? 'a_codex-' : 'a_') + h.id;
      const see = () => page.evaluate((lead) => { const o = window.__office, c = o.cubicles.get(lead), crew = [...o.cubicles.values()].filter((x) => x.agent.parent === lead); return { hat: !!(c && c.swarming), feelers: crew.filter((x) => x.feelerSize > 0.5).length, crew: crew.map((x) => [x.key, x.dest, x.agent.status, !!x.box]), banner: document.querySelector('#banner').textContent }; }, lead);
      chat.hire('swarm that thing', 3); await page.waitForTimeout(3500);
      let s = await see();
      await shot('30-' + tool + '-swarm', page);
      ok(s.hat && s.crew.length === 3 && s.feelers === 0 && /^Swarm3 helpers and counting/.test(s.banner), tool + ': "swarm that thing" swarms: ' + s.banner);
      chat.hire('zerg it', 3); await page.waitForTimeout(4500);
      s = await see();
      await shot('31-' + tool + '-zerg', page);
      ok(s.crew.length === 6 && s.feelers === 6 && /^Zerg rush/.test(s.banner), tool + ': "zerg it" zergs: ' + s.banner);
      const gone = kid(chat.crew[0]);
      chat.fire('fire that agent'); await page.waitForTimeout(2600);
      s = await see();
      await shot('32-' + tool + '-fired', page);
      const f = s.crew.find((c) => c[0] === gone);
      ok(f && f[1] === 'out' && f[2] === 'fired' && f[3], tool + ': "fire that agent": it packs its box and walks');
      ok(s.crew.filter((c) => c[2] === 'working').length === 5, tool + ': the others stay at work');
      await page.waitForTimeout(16000);
      ok(!(await see()).crew.some((c) => c[0] === gone), tool + ': and it is gone');
      await page.context().close();
    }
    });

    // ---- half width and phone
    await part("half width and phone", async () => {
    await fetch(`http://127.0.0.1:${PORT}/api/swarm`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'rehearse', count: 53, tool: 'both' }) }); await new Promise((r) => setTimeout(r, 4000)); // with the rehearsal bar in view
    for (const [name, width, height] of [['half', 760, 860], ['phone', 400, 800]]) {
      const p = await open({ viewport: { width, height }, reducedMotion: name === 'phone' ? 'reduce' : 'no-preference' });
      await shot(name + '-1-office', p);
      const fit = () => p.evaluate(() => { const now = document.querySelector("#counts .now-n"); if (now) { document.querySelectorAll("#counts .now-n + .now-n").forEach((e) => e.remove()); now.querySelector("b").textContent = "128"; const two = now.cloneNode(true); two.querySelector("b").textContent = "12"; two.querySelector(".w").textContent = " your turn"; now.after(two); } document.querySelector("#meter b").textContent = "$12.34"; const b = [...document.querySelectorAll('.hud > *, .hud .tools > *')].filter((e) => e.offsetWidth).map((e) => e.getBoundingClientRect().right); const n = document.querySelector('#counts'); return n.scrollWidth <= n.clientWidth && document.documentElement.scrollWidth <= innerWidth && Math.max(...b) <= document.querySelector('.hud').getBoundingClientRect().right; });
      const cut = []; for (const w of name === 'half' ? [1401, 1211, 1131, 1001, 951, 771, 761, 641] : [640, 451, 400, 391, 360]) { await p.setViewportSize({ width: w, height }); await p.waitForTimeout(150); if (!(await fit())) cut.push(w); }
      ok(!cut.length, 'the top bar fits at every width' + (cut.length ? ', except ' + cut : ''));
      await p.setViewportSize({ width, height }); await p.waitForTimeout(300);
      await p.click('#meter'); await p.waitForTimeout(300); await shot(name + '-2-burn', p); await p.keyboard.press('Escape');
      await p.click('#swarm-btn'); await p.waitForTimeout(400); await shot(name + '-3-window', p);
      ok(await p.evaluate(() => { const b = document.querySelector('#swarm'); return b.scrollWidth <= b.clientWidth && b.getBoundingClientRect().right <= innerWidth; }), `${width} px: the swarm window fits`);
      await p.keyboard.press('Escape'); await p.waitForTimeout(400);
      ok(await p.evaluate(() => { const o = window.__office, bar = document.querySelector('#rehearsal'); if (!bar.classList.contains('open')) return true; const b = bar.getBoundingClientRect(); return [...o.cubicles.values()].every((c) => { const v = c.target.clone().project(o.camera); return (1 - v.y) / 2 * innerHeight < b.top; }); }), `${width} px: no desk behind the rehearsal bar`);
      const k = await p.evaluate(() => { const o = window.__office, c = [...o.cubicles.values()].find((c) => c.bot && c.agent.kind === 'session'); return c && c.key; });
      if (k) { await go(k, p); await shot(name + '-4-panel', p); ok(await p.evaluate(() => { const b = document.querySelector('.panel'); return b.classList.contains('open') && b.scrollWidth <= b.clientWidth; }), `${width} px: the panel fits its six buttons`); }
      await p.context().close();
    }
    });

  } catch (e) { bad.push(e.message); console.error(e); }
  finally { if (browser) await browser.close(); srv.kill(); for (const d of [ROOT, ROOT + '-codex']) fs.rmSync(d, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  console.log(bad.length ? `\n${bad.length} problem(s):\n- ${[...new Set(bad)].join('\n- ')}` : '\nall good');
  process.exit(bad.length ? 1 : 0);
})();
