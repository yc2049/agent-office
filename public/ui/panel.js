// The panel of the agent you are peeking at.

import { tokensText, money } from '../logic/burn.js';
import { statusOf, activityOf } from '../logic/look.js';
import { roleOf, ROLE, capOf } from '../logic/roles.js';
import { sounds } from '../scene/effects.js';
import { peekPose, flyTo, flyOverview } from '../scene/view.js';
import { cubicles, office, emit, on } from '../state.js';
import { whereText, ago, testText } from './about.js';
import { reloadFeed, loadFeed } from './feed.js';
import { closeConfirm, refreshActions } from './fire.js';
import { icon } from './icons.js';
import { $, setText } from './page.js';

const panel = $('#panel');

export function openPanel(key) {
  const cub = cubicles.get(key);
  if (!cub) return;
  if (key !== office.selected) {
    // nothing of the last agent stays behind while the new one loads
    $('#p-feed').replaceChildren();
    $('#p-shot').removeAttribute('src');
    $('#p-shot-wrap').hidden = true;
    $('#p-task-wrap').hidden = true;
    $('#p-task-wrap').classList.remove('all');
    setText('#p-task-more', 'Show all');
    sounds.play('open');
  }
  office.selected = key;
  cub.sharpen();
  document.body.classList.add('peeking');
  office.mode = 'peek';
  office.peekView = 'screen';
  closeConfirm();
  office.userMoved = false;
  reloadFeed();
  panel.hidden = false;
  requestAnimationFrame(() => panel.classList.add('open'));
  emit('peek');
  const [p, t] = peekPose(cub);
  flyTo(p, t, 800);
  refreshPanel(cub.agent);
}

export function closePanel() {
  if (office.selected) sounds.play('close');
  office.selected = null;
  document.body.classList.remove('peeking');
  office.peekView = 'screen';
  closeConfirm();
  panel.classList.remove('open');
  const done = () => { if (!office.selected) panel.hidden = true; };
  if (office.reduceMotion) done(); else setTimeout(done, 280);
  flyOverview(true);
}

export function refreshPanel(a) {
  refreshActions(a);
  const st = statusOf(a);
  const pill = $('#p-status');
  pill.textContent = st.label;
  pill.style.setProperty('--st', st.css);
  const role = roleOf(a);
  setText('#p-kind', ROLE[role].name.toLowerCase());
  setText('#p-title', a.title);
  const meta = $('#p-meta');
  meta.replaceChildren();
  if (role === 'helper' && a.model) {
    const dot = document.createElement('i');
    dot.className = 'dot';
    dot.style.background = capOf(a.model).color;
    meta.append(dot);
  }
  meta.append([a.tool === 'codex' && 'Codex', a.model, role === 'lead' ? a.project : a.agentType].filter(Boolean).join(', '));
  renderFacts(a);
  renderCrew(a);
  const now = $('#p-now');
  const [pic, label] = activityOf(a);
  const cubNow = cubicles.get(a.key);
  const where = cubNow && whereText(cubNow);
  const what = document.createElement('div');
  what.className = 'what';
  what.append(icon(pic), where && a.status === 'idle' ? where : where ? `${label}. ${where}` : label);
  now.replaceChildren(what);
  if (a.current && a.current.summary) {
    const code = document.createElement('code');
    code.textContent = `${a.current.name}: ${a.current.summary}`;
    now.append(code);
  }
  loadFeed(a);
}

function renderFacts(a) {
  const now = Date.now();
  const facts = [
    a.firstTs && ['Started', now - a.firstTs < 60e3 ? 'just now' : `${ago(now - a.firstTs)} ago`],
    ['Tool calls', `${a.tools}${a.today && a.today !== a.tools ? `, ${a.today} today` : ''}`],
    a.usage && a.usage.tokens > 0 && ['Used', a.tool === 'codex' ? `${tokensText(a.usage.tokens)} tokens` : a.usage.cost ? `${a.usage.partial ? 'over' : 'about'} ${money(a.usage.cost)}` : `${tokensText(a.usage.tokens)} tokens`],
    a.rehearsal && ['For real?', 'Rehearsal'],
    a.tests && ['Tests', testText(a.tests).replace(/ tests? /, ' '), a.tests.ok ? 'good' : 'bad'],
    a.status !== 'working' && a.lastActive && ['Quiet for', ago(now - a.lastActive)],
  ].filter(Boolean);
  const key = facts.join('|');
  const el = $('#p-facts');
  if (el.dataset.key === key) return;
  el.dataset.key = key;
  el.replaceChildren(...facts.map(([name, text, cls]) => {
    const li = document.createElement('li');
    if (cls) li.className = cls;
    li.append(Object.assign(document.createElement('span'), { textContent: name }), text);
    return li;
  }));
}

// Who it works with: a lead's helpers, or a helper's lead. Click one to look over its shoulder.
function renderCrew(a) {
  const mates = a.parent ? [cubicles.get(a.parent)].filter(Boolean) : office.order.map((k) => cubicles.get(k)).filter((c) => c && c.agent.parent === a.key);
  const key = a.key + mates.map((c) => c.key + c.agent.title + c.agent.status + c.agent.firing).join('|');
  const el = $('#p-crew');
  if (el.dataset.key === key) return;
  el.dataset.key = key;
  $('#p-crew-wrap').hidden = !mates.length;
  setText('#p-crew-h', a.parent ? 'Works for' : `Its team, ${mates.length}`);
  const focused = el.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  el.replaceChildren(...mates.map((c) => {
    const b = document.createElement('button');
    b.className = 'btn mate';
    b.dataset.key = c.key;
    b.title = `${c.agent.title} (${statusOf(c.agent).label})`;
    const dot = document.createElement('i');
    dot.className = 'dot';
    dot.style.background = statusOf(c.agent).css;
    b.append(dot, Object.assign(document.createElement('span'), { textContent: c.agent.title }));
    b.addEventListener('click', () => emit('open-panel', c.key));
    return b;
  }));
  if (focused) (el.querySelector(`[data-key="${CSS.escape(focused)}"]`) || el.querySelector('button') || $('#close')).focus({ preventScroll: true });
}

export const showOffice = () => { if (office.selected) closePanel(); else flyOverview(true); };

on('open-panel', openPanel);
on('close-panel', closePanel);
on('desk-changed', (cub) => refreshPanel(cub.agent));
