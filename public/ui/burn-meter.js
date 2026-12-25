// What it all costs, at the top right.

import { burn, money, tokensText } from '../logic/burn.js';
import { $, el } from './page.js';

// ---- burn meter --------------------------------------------------------------------------

export class BurnMeter {
  constructor() {
    this.btn = $('#meter');
    this.box = $('#burn');
    this.btn.addEventListener('click', () => this.toggle());
    addEventListener('pointerdown', (e) => { if (this.isOpen && !this.box.contains(e.target) && !this.btn.contains(e.target)) this.toggle(false); }, true);
  }
  get isOpen() { return this.box.classList.contains('open'); }
  toggle(on = !this.isOpen) {
    this.box.classList.toggle('open', on);
    this.box.inert = !on;
    this.btn.setAttribute('aria-expanded', String(on));
  }
  set(agents, limits) {
    const b = burn(agents);
    const text = money(b.perMin), sum = this.btn.querySelector("b");
    if (sum.textContent !== text) sum.textContent = text;
    this.btn.classList.toggle('hot', b.perMin >= 1);
    const key = JSON.stringify([b, limits]);
    if (key === this.key) return;
    this.key = key;
    const most = Math.max(...b.chats.map((c) => c.cost), 1e-9);
    $('#burn-sum').textContent = b.tokens ? `${money(b.cost)} and ${tokensText(b.tokens)} tokens in the last 5 minutes` : 'Nobody used any tokens in the last 5 minutes';
    $('#burn-list').replaceChildren(...b.chats.slice(0, 6).map((c) => {
      const bar = el('i', { className: 'bar' });
      bar.style.width = `${Math.max(2, (c.cost / most) * 100)}%`;
      return el('li', {}, el('span', { className: 't', textContent: c.title, title: c.title }), el('b', { textContent: c.tool === 'codex' ? tokensText(c.tokens) : money(c.cost) }), bar);
    }));
    const rows = limits ? limits.rows : [];
    $('#burn-codex').hidden = !rows.length;
    $('#burn-limits').replaceChildren(...rows.map((r) => {
      const bar = el('i', { className: 'bar' + (r.used >= 80 ? ' hot' : '') });
      bar.style.width = `${Math.min(100, Math.max(2, r.used))}%`;
      const span = !r.minutes ? 'Limit' : r.minutes >= 1440 ? `${Math.round(r.minutes / 1440)}-day limit` : `${Math.round(r.minutes / 60)}-hour limit`;
      const back = r.resetsAt ? `, resets ${new Date(r.resetsAt).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}` : '';
      return el('li', {}, el('span', { className: 't', textContent: span + back }), el('b', { textContent: `${Math.round(r.used)}% used` }), bar);
    }));
  }
}
export const meter = new BurnMeter();
