// The window that starts a swarm.

import { ZERG_AT, MEGA_AT, TOOL } from '../logic/swarm.js';
import { office } from '../state.js';
import { copyText } from './copy.js';
import { $, el } from './page.js';
import { showOffice } from './panel.js';

// ---- the swarm window ------------------------------------------------------------------

const SIZES = [[8, 'Swarm', 'one crew'], [53, 'Mega swarm', 'several crews'], [80, 'Zerg', 'a swarm times ten']];

// As many little squares as there are helpers.
function squares(n) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), across = 20;
  const h = Math.ceil(n / across) * 6 - 1;
  s.setAttribute('viewBox', `0 0 119 ${h}`);
  s.setAttribute('width', 119);
  s.setAttribute('height', h);
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('fill', 'currentColor');
  p.setAttribute('d', Array.from({ length: n }, (_, i) => `M${(i % across) * 6} ${Math.floor(i / across) * 6}h5v5h-5z`).join(''));
  s.append(p);
  return s;
}

export class SwarmWindow {
  constructor(kit) {
    this.kit = kit;
    this.box = $('#swarm');
    this.form = $('#swarm-form');
    this.tool = 'claude';
    this.setup = null;
    this.busy = false;
    $('#swarm-btn').addEventListener('click', () => this.open());
    $('#swarm-x').addEventListener('click', () => this.close());
    this.box.addEventListener('cancel', (e) => { e.preventDefault(); if (this.asking) this.ask(false); else this.close(); });
    this.box.addEventListener('pointerdown', (e) => { const b = this.box.getBoundingClientRect(); if (e.target === this.box && (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)) this.close(); });
    this.form.addEventListener('submit', (e) => e.preventDefault());
    for (const r of this.form.querySelectorAll('[name=swarm-tool]')) r.addEventListener('change', () => { this.tool = r.value; this.show(); });
    $('#swarm-n').addEventListener('input', () => this.show());
    const sizes = $('#swarm-sizes');
    for (const [n, name, what] of SIZES) {
      const b = el('button', { type: 'button', className: 'btn size' }, el('b', { textContent: `${name}, ${n}` }), el('span', { textContent: what }), squares(n));
      b.dataset.n = n;
      b.addEventListener('click', () => { $('#swarm-n').value = n; this.show(); });
      sizes.append(b);
    }
    $('#swarm-rehearse').addEventListener('click', () => this.rehearse());
    $('#swarm-copy').addEventListener('click', () => this.copy());
    $('#swarm-go').addEventListener('click', () => { if (this.ready()) this.ask(true); });
    $('#swarm-no').addEventListener('click', () => this.ask(false));
    $('#swarm-yes').addEventListener('click', () => this.launch());
    $('#rehearsal-end').addEventListener('click', () => this.post({ mode: 'stop' }));
  }

  get count() { return Number($('#swarm-n').value); }
  get isOpen() { return this.box.open; }

  // count: start at this size, when you asked for one
  open(count) {
    if (count) $('#swarm-n').value = count;
    if (this.box.open) { this.show(); return; }
    this.message('');
    this.ask(false);
    this.box.showModal();
    this.show();
    $('#swarm-task').focus();
    fetch('/api/setup').then((r) => r.json()).then((s) => {
      this.setup = s;
      $('#swarm-folders').replaceChildren(...s.folders.map((f) => el('option', { value: f })));
      if (!$('#swarm-folder').value && s.folders[0]) $('#swarm-folder').value = s.folders[0];
      this.show();
    }).catch(() => this.message("Can't reach the office server.", true));
  }

  close() {
    if (!this.box.open || this.box.classList.contains('closing')) return;
    this.box.classList.add('closing');
    setTimeout(() => { this.box.classList.remove('closing'); this.box.close(); }, this.kit.reduced() ? 0 : 150);
  }

  show() {
    const n = this.count, s = this.setup;
    const zerg = n >= ZERG_AT;
    $('#swarm-count').textContent = `${n} helpers`;
    this.box.classList.toggle('zerg', zerg);
    $('#swarm-h').textContent = zerg ? 'Zerg it' : n >= MEGA_AT ? 'New mega swarm' : 'New swarm';
    $('#swarm-task').placeholder = zerg ? 'Zerg this: the whole island, every car, all the menus' : 'Swarm this: build the car, the island and the menu';
    $('#swarm-zerg').textContent = zerg ? 'Zerging: every department gets its own base with its own helpers. When they are done, a second wave of fresh helpers checks their work.' : '';
    for (const b of $('#swarm-sizes').children) b.setAttribute('aria-pressed', String(Number(b.dataset.n) === n));
    const missing = s ? (this.tool === 'both' ? ['claude', 'codex'] : [this.tool]).filter((t) => !s[t]) : [];
    $('#swarm-go').disabled = this.busy || !s || missing.length > 0;
    $('#swarm-missing').textContent = missing.length ? `${missing.map((t) => TOOL[t]).join(' and ')} isn't installed on this computer, so a real start is off. You can still rehearse or copy the prompt.` : '';
    const pc = $('#swarm-pc');
    if (s) {
      const gb = (v) => Math.round(v / 2 ** 30);
      const tight = s.pc.free / s.pc.total < 0.25 || s.pc.cpu > 0.7;
      pc.textContent = `This computer: ${gb(s.pc.free)} of ${gb(s.pc.total)} GB memory free, processor ${Math.round(s.pc.cpu * 100)}% busy.${tight ? ` That is tight for ${zerg ? 'zerging' : 'a swarm'}: start smaller.` : n > 50 ? " Around 50 agents at once strained a strong gaming PC." : ''}`;
      pc.classList.toggle('warn', tight);
    }
  }

  message(text, bad) { const m = $('#swarm-msg'); m.textContent = text; m.classList.toggle('error', !!bad); }

  ready() {
    if (!$('#swarm-task').value.trim()) { this.message('Write down what the swarm should do first.', true); $('#swarm-task').focus(); return false; }
    if (!$('#swarm-folder').value.trim()) { this.message('Say which folder the swarm works in.', true); $('#swarm-folder').focus(); return false; }
    this.message('');
    return true;
  }

  ask(on) {
    const was = this.asking;
    this.asking = on;
    const c = $('#swarm-ask');
    c.classList.toggle('open', on);
    c.inert = !on;
    $('#swarm-main').inert = on;
    if (on) {
      const zerg = this.count >= ZERG_AT;
      $('#swarm-ask-h').textContent = zerg ? `Zerg it for real, with up to ${this.count} helpers?` : `Start a real swarm of up to ${this.count} helpers?`;
      $('#swarm-ask-t').textContent = `This opens ${this.tool === 'both' ? 'two terminal windows, one lead each,' : 'a terminal window with a lead'} in ${$('#swarm-folder').value.trim()}. It uses your real ${TOOL[this.tool]} usage, and ${zerg ? 'zerging' : 'a big swarm'} can use up a whole plan fast. It still asks you for permission as usual, and you can fire it here.`;
      $('#swarm-no').focus();
    } else if (was && this.box.open) $('#swarm-go').focus();
  }

  async post(body) {
    try {
      const res = await fetch('/api/swarm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const r = await res.json().catch(() => ({}));
      return r.ok ? r : { ok: false, error: r.error || "That didn't work. Close the office and open it again." };
    } catch { return { ok: false, error: "Can't reach the office server." }; }
  }

  async run(body, done) {
    if (this.busy) return;
    this.busy = true;
    this.show();
    const r = await this.post({ count: this.count, tool: this.tool, task: $('#swarm-task').value, ...body });
    this.busy = false;
    this.show();
    if (r.ok) { done(r); return; }
    if (!this.box.open) this.open(); // closed meanwhile: it still has to be said
    this.message(r.error, true);
  }

  rehearse() { this.run({ mode: 'rehearse' }, () => { this.close(); this.kit.overview(); }); }

  copy() {
    if (!$('#swarm-task').value.trim()) { this.ready(); return; }
    this.run({ mode: 'copy' }, async (r) => {
      const text = r.briefs.length === 1 ? r.briefs[0].text : r.briefs.map((b) => `--- For ${TOOL[b.tool]} ---\n${b.text}`).join('\n\n');
      this.message(await copyText(text) ? `Copied. Paste it into ${this.tool === 'both' ? 'each tool: the two parts are marked' : TOOL[this.tool]}.` : "Couldn't copy it.");
    });
  }

  launch() {
    this.ask(false);
    this.message('Opening the terminal…');
    this.run({ mode: 'launch', folder: $('#swarm-folder').value, confirmed: this.count }, () => { this.message(''); this.close(); this.kit.overview(); });
  }
}
export const swarm = new SwarmWindow({ reduced: () => office.reduceMotion, overview: () => { showOffice(); } });
