// The buttons of the panel: hammer, coffee, cook, and Fire with its question.

import { RUSH_S, PERK_S, COOK_S } from '../desk/measures.js';
import { crewOrder, stopOrder, handover, zergOrder } from '../logic/orders.js';
import { sounds } from '../scene/effects.js';
import { mallet } from '../scene/hammer.js';
import { lookAtWorker } from '../scene/view.js';
import { cubicles, office, emit } from '../state.js';
import { copyButton } from './copy.js';
import { $, setText } from './page.js';

// ---- bonk and fire -------------------------------------------------------------
export let confirming = false;
export const fireBusy = new Map(); // agents whose Fire is on its way -> 'one' or 'crew'
const fireErrors = new Map(); // agent -> { what, text }: why it, or its crew, couldn't be fired
const confirmEl = $('#p-confirm');
let firing = 'one'; // what the question is about: 'one' or 'crew'
const crewOf = (key) => [...cubicles.values()].filter((c) => c.agent.parent === key && c.agent.status === 'working' && !c.agent.firing).length;
// Codex gives nobody outside a way to stop one helper: then you get the words to say instead
const onlyByAsking = (a) => a.tool === 'codex' && !a.rehearsal && (a.kind === 'sub' || firing === 'crew');
const isDone = (a) => a.status === 'done' || a.status === 'fired' || a.firing;

export function refreshActions(a) {
  const fireBtn = $('#p-fire');
  fireBtn.disabled = isDone(a);
  setText('#p-fire .l', a.firing ? 'Packing up…' : a.status === 'fired' ? 'Fired' : 'Fire');
  fireBtn.title = a.firing ? 'It stops at its next step' : a.status === 'fired' ? 'Already on its way out' : a.status === 'done' ? 'It already finished, so there is nothing to stop' : 'Really stops this agent (asks first)';
  $('#p-bonk').disabled = $('#p-coffee').disabled = $('#p-cook').disabled = a.status === 'fired';
  const crew = crewOf(a.key), lead = a.kind === 'session' && !a.rehearsal;
  $('#p-crewfire').hidden = !lead || crew < 2;
  $('#p-crewfire').disabled = isDone(a);
  $('#p-zerg').hidden = !lead;
  $('#p-zerg').disabled = a.status === 'fired';
  $('#p-handover').hidden = !lead;
  $('#p-handover').disabled = a.status === 'fired';
  $('#p-handover').title = `Copies a message for this chat: write a handover for ${a.tool === 'codex' ? 'Claude Code' : 'Codex'}`;
  if (isDone(a)) fireErrors.delete(a.key);
  if (confirming && isDone(a) && !fireBusy.has(a.key)) closeConfirm();
  else if (!confirming && (fireBusy.has(a.key) || fireErrors.has(a.key))) openConfirm(fireBusy.get(a.key) || fireErrors.get(a.key).what); // came back to it: the same question
}

function syncConfirm() {
  const busy = fireBusy.has(office.selected);
  $('#p-yes').disabled = $('#p-keep').disabled = busy;
  $('#p-yes').textContent = busy ? 'Firing…' : 'Fire it';
  const wrong = fireErrors.get(office.selected), error = wrong && wrong.what === firing ? wrong.text : '';
  setText('#p-confirm-e', error);
  const cub = cubicles.get(office.selected), ask = !!cub && onlyByAsking(cub.agent);
  const stuck = !!cub && cub.agent.tool === 'codex' && !!error;
  $('#p-yes').hidden = ask;
  $('#p-order').hidden = !(ask || stuck);
}

function confirmText(cub, helpers) {
  const a = cub.agent, bot = a.tool === 'codex';
  if (a.rehearsal) return 'This one is only rehearsing, so firing it stops nothing real.';
  if (bot && onlyByAsking(a)) return `Codex has no way to stop ${firing === 'crew' ? 'only the helpers' : 'one helper'} from outside. Its lead can do it: copy the order and paste it into the lead's chat. Firing the lead stops them all.`;
  if (firing === 'crew') return `This really stops all ${helpers} working helpers, each at its next step. The lead keeps working. To reach them, the office adds a small hook to your Claude Code settings and takes it out again once they have stopped.`;
  const team = helpers ? `, with its ${helpers} working helper${helpers > 1 ? 's' : ''}` : '';
  if (cub.role !== 'lead') return 'This really stops it, at its next step. Its lead keeps working. To reach it, the office adds a small hook to your Claude Code settings and takes it out again once it has stopped.';
  return `This really stops the chat, right now${team} and any commands or servers it is running. Files it changed stay as they are. The chat is kept: ${bot ? 'open it again in Codex to hire it back. If it runs inside the Codex app, that app may need a restart' : 'message it to hire it back'}.`;
}

function openConfirm(what = 'one') {
  const cub = cubicles.get(office.selected);
  if (!cub || isDone(cub.agent)) return;
  const a = cub.agent;
  firing = what;
  setText('#p-confirm-h', firing === 'crew' ? `Fire the whole crew of “${a.title}”?` : `Fire “${a.title}”?`);
  setText('#p-confirm-t', confirmText(cub, crewOf(a.key)));
  syncConfirm();
  confirming = true;
  confirmEl.inert = false;
  confirmEl.classList.add('open');
  $('#p-keep').focus({ preventScroll: true });
}

export function closeConfirm(refocus) {
  if (!confirming) return;
  if (refocus) fireErrors.delete(office.selected); // read and dismissed
  confirming = false;
  confirmEl.inert = true;
  confirmEl.classList.remove('open');
  if (refocus) $('#p-fire').focus({ preventScroll: true });
}

async function fireSelected() {
  const key = office.selected;
  if (!key || fireBusy.has(key)) return;
  const what = firing, crew = what === 'crew';
  fireBusy.set(key, what);
  fireErrors.delete(key);
  syncConfirm();
  let error = '';
  try {
    const res = await fetch('/api/fire', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ key, crew }) });
    const r = await res.json().catch(() => ({}));
    if (!r.ok) error = r.error || 'That didn’t work. If you just updated the office, close it and open it again.';
  } catch { error = 'Can’t reach the office server. Close the office and open it again.'; }
  fireBusy.delete(key);
  if (error) fireErrors.set(key, { what, text: error });
  if (office.selected !== key) { if (confirming) syncConfirm(); return; }
  syncConfirm();
  if (error) { $('#p-keep').focus({ preventScroll: true }); return; }
  closeConfirm();
  const cub = cubicles.get(key);
  if (crew) { emit('close-panel'); return; } // watch them all go
  if (cub) { lookAtWorker(cub, 12); refreshActions(cub.agent); }
}

function bonkSelected() {
  const cub = cubicles.get(office.selected);
  if (!cub || cub.agent.status === 'fired' || cub.dest === 'out') return;
  closeConfirm();
  lookAtWorker(cub, RUSH_S);
  mallet.swing(cub);
}

$('#p-bonk').addEventListener('click', bonkSelected);
$('#p-coffee').addEventListener('click', () => {
  const cub = cubicles.get(office.selected);
  if (!cub || cub.agent.status === 'fired' || cub.dest === 'out') return;
  closeConfirm();
  lookAtWorker(cub, PERK_S);
  sounds.play('coffee', 0.4);
  cub.coffee();
});
const askFire = (what) => { if (confirming && fireBusy.has(office.selected)) return; const again = confirming && firing === what; if (confirming) closeConfirm(again); if (!again) openConfirm(what); };
$('#p-fire').addEventListener('click', () => askFire('one'));
$('#p-crewfire').addEventListener('click', () => askFire('crew'));
$('#p-order').addEventListener('click', (e) => { const cub = cubicles.get(office.selected); if (cub) copyButton(e.currentTarget, firing === 'crew' || cub.role === 'lead' ? crewOrder() : stopOrder(cub.agent)); });
$('#p-handover').addEventListener('click', (e) => { const cub = cubicles.get(office.selected); if (cub) copyButton(e.currentTarget, handover(cub.agent)); });
$('#p-zerg').addEventListener('click', (e) => { if (cubicles.has(office.selected)) copyButton(e.currentTarget, zergOrder(), 'Now paste it'); });
$('#p-cook').addEventListener('click', () => {
  const cub = cubicles.get(office.selected);
  if (!cub || cub.agent.status === 'fired' || cub.dest === 'out') return;
  closeConfirm();
  lookAtWorker(cub, COOK_S);
  sounds.play('cook', 0.4);
  cub.cook();
});
$('#p-keep').addEventListener('click', () => closeConfirm(true));
$('#p-yes').addEventListener('click', fireSelected);
