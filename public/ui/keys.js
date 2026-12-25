// The keyboard and the buttons that do the same.

import { ZERG_AT } from '../logic/swarm.js';
import { office } from '../state.js';
import { meter } from './burn-meter.js';
import { confirming, fireBusy, closeConfirm } from './fire.js';
import { $ } from './page.js';
import { closePanel, showOffice, openPanel } from './panel.js';
import { light } from './shot-window.js';
import { toggleMute } from './sound-button.js';
import { swarm } from './swarm-window.js';

let typed = '', typedAt = 0;
addEventListener('keydown', (ev) => {
  // the window dropdown keeps arrow keys and letters for itself; Esc still works
  if (ev.target instanceof HTMLSelectElement && ev.key !== 'Escape') return;
  if (light.open || swarm.isOpen) return; // they close themselves
  if (ev.key === 'Escape' && meter.isOpen) { ev.preventDefault(); meter.toggle(false); $('#meter').focus({ preventScroll: true }); return; }
  if (ev.key.length === 1 && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
    typed = (performance.now() - typedAt < 1500 ? typed : '') + ev.key.toLowerCase();
    typedAt = performance.now();
    if (typed.endsWith('zerg')) { typed = ''; ev.preventDefault(); swarm.open(ZERG_AT); return; }
    if (typed.endsWith('swarm')) { typed = ''; ev.preventDefault(); swarm.open(); return; } // before M can mute
  }
  if (ev.key === 'Escape' && confirming) { ev.preventDefault(); if (!fireBusy.has(office.selected)) closeConfirm(true); }
  else if (ev.key === 'Escape' && office.selected) { ev.preventDefault(); closePanel(); }
  else if ((ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') && office.selected && office.order.length) {
    ev.preventDefault();
    step(ev.key === 'ArrowRight' ? 1 : -1);
  } else if ((ev.key === 'm' || ev.key === 'M') && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
    toggleMute();
  } else if ((ev.key === 'o' || ev.key === 'O') && !ev.ctrlKey && !ev.metaKey) {
    showOffice();
  }
});

$('#overview').addEventListener('click', () => { showOffice(); });
$('#close').addEventListener('click', () => closePanel());
$('#prev').addEventListener('click', () => step(-1));
$('#next').addEventListener('click', () => step(1));
function step(by) {
  if (!office.order.length) return;
  openPanel(office.order[(office.order.indexOf(office.selected) + by + office.order.length) % office.order.length]);
}
