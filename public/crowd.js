// From the list of agents to the office: who gets a desk, where, and who packs up.

import { Cubicle } from './desk/desk.js';
import { layoutOffice } from './logic/layout.js';
import { STATUS } from './logic/look.js';
import { roleOf, capOf } from './logic/roles.js';
import { room, kit, confetti } from './scene/effects.js';
import { employeeOfTheDay } from './scene/fun.js';
import { warmUp } from './scene/hive.js';
import { lounge } from './scene/lounge.js';
import { Pod } from './scene/pod.js';
import { shadowsChanged, scene, kick, renderer, camera, sun } from './scene/stage.js';
import { rehearsalEl, freeRect, selectedPose, flyIfChanged, flyOverview } from './scene/view.js';
import { office, cubicles, pods } from './state.js';
import { banner } from './ui/banner.js';
import { meter } from './ui/burn-meter.js';
import { $ } from './ui/page.js';
import { closePanel, refreshPanel } from './ui/panel.js';
import { setHover } from './ui/pointer.js';

const DONE_LINGER_MS = 10 * 60e3; // finished helpers pack up after this
room.set(office.bounds, office.walkX);
export let lastState = null;
let windowMs = Number(localStorage.getItem('agentOffice2.window')) || 1800000;
$('#window').value = String(windowMs);

function visibleAgents(state) {
  const now = Date.now();
  const recent = (a) => a.status === 'working' || now - a.lastActive < (a.status === 'done' ? Math.min(DONE_LINGER_MS, windowMs) : windowMs);
  const subs = state.agents.filter((a) => a.parent && recent(a));
  const withSubs = new Set(subs.map((a) => a.parent));
  const leads = state.agents.filter((a) => !a.parent && (recent(a) || withSubs.has(a.key)));
  const leadKeys = new Set(leads.map((a) => a.key));
  return [...leads, ...subs.filter((a) => leadKeys.has(a.parent))];
}
// New desks come in a few at a time, so a big swarm doesn't make the page stutter.
const arrivals = [];
export function seatSome(dt) {
  if (!arrivals.length) return false;
  for (let n = Math.min(3, Math.max(1, Math.ceil((arrivals.length * dt) / 0.6))); n && arrivals.length; n--) seatAgent(arrivals.shift());
  shadowsChanged();
  return true;
}
let seats = new Map();
let firstLook = true; // whoever was here before you came doesn't hatch again

function seatAgent(a) {
  let cub = cubicles.get(a.key);
  // hired back after being fired: a fresh worker at the same desk
  if (cub && cub.dest === 'out' && a.status !== 'fired') {
    cub.dispose();
    cubicles.delete(a.key);
    if (office.hovered === cub) setHover(null);
    cub = null;
  }
  // its role or cap colour changed: build it again where it stands (after any walk it's on)
  if (cub && !cub.leaving && !cub.path && (cub.role !== roleOf(a) || (cub.role === 'helper' && capOf(cub.model) !== capOf(a.model)))) {
    const old = cub;
    const { x, z } = old.target;
    const spot = old.where === 'lounge' ? old.spot : null;
    cub = new Cubicle(a);
    if (spot) spot.owner = cub; // keeps its place in the lounge
    old.spot = null;
    old.dispose();
    if (office.hovered === old) setHover(null);
    cub.target.set(x, 0, z);
    cub.appear = 1;
    cub.fresh = false;
    cubicles.set(a.key, cub);
    scene.add(cub.group);
    if (spot || a.status !== 'working') { cub.statusSince = -1e9; cub.placeInLounge(spot); }
    shadowsChanged();
  }
  if (!cub || cub.leaving) {
    if (cub) { cub.dispose(); }
    cub = new Cubicle(a);
    cubicles.set(a.key, cub);
    scene.add(cub.group);
  } else cub.update(a);
  if (cub.fresh && !firstLook && a.status === 'working' && office.hive.has(a.parent)) cub.layEgg();
  cub.swarming = office.cooking.has(a.key);
  const [sx, sz] = seats.get(a.key);
  cub.target.set(sx, 0, sz);
  if (cub.fresh) {
    cub.fresh = false;
    // already on a break when it first shows up: start it in the lounge
    if (a.status !== 'working' && a.status !== 'fired') { cub.statusSince = -1e9; cub.placeInLounge(); }
  }
}

export function applyState(state) {
  lastState = state;
  const agents = visibleAgents(state);
  const byKey = new Map(agents.map((a) => [a.key, a]));
  const rehearsing = state.agents.some((a) => a.rehearsal); // first, because the bar takes room from the office
  rehearsalEl.classList.toggle('open', rehearsing);
  rehearsalEl.inert = !rehearsing;
  const free = freeRect(false);
  const plan = layoutOffice(agents, (free.right - free.left) / Math.max(1, free.bottom - free.top));
  seats = plan.seat;
  office.order = plan.order;
  office.walkX = plan.walkX;
  lounge.set(plan.lounge.x, plan.lounge.z);
  office.bounds = plan.bounds;
  room.set(office.bounds, office.walkX);
  const star = employeeOfTheDay(state.agents);
  if (lounge.portrait.set(star, star && { role: roleOf(star), cap: capOf(star.model).color, bot: star.tool === 'codex' })) kick();

  ({ hives: office.hive, cooking: office.cooking } = banner.set(state.agents));
  meter.set(state.agents, state.limits);
  arrivals.length = 0;
  for (const a of agents) { const c = cubicles.get(a.key); if (c && !c.leaving) seatAgent(a); else arrivals.push(a); }
  for (const [key, cub] of cubicles) if (!byKey.has(key) && !cub.leaving) { cub.leaving = true; if (office.hovered === cub) setHover(null); }

  for (const [key, info] of plan.pods) {
    let pod = pods.get(key);
    if (!pod || pod.leaving) {
      if (pod) pod.dispose();
      pod = new Pod(key);
      pods.set(key, pod);
      scene.add(pod.group);
    }
    pod.set(info);
  }
  for (const [key, pod] of pods) if (!plan.pods.has(key)) pod.leaving = true;

  updateShadowCamera();
  shadowsChanged();
  if (firstLook) setTimeout(() => { firstLook = false; warmUp(kit, renderer, camera, scene, [confetti.mesh]); }, 1500);
  updateHud(agents);
  if (office.selected) {
    if (!byKey.has(office.selected)) closePanel();
    else {
      refreshPanel(byKey.get(office.selected));
      if (!office.userMoved) { const [p, t] = selectedPose(); flyIfChanged(p, t, 600); }
    }
  } else if (office.mode === 'overview' && !office.userMoved) flyOverview();
  kick();
}

function updateShadowCamera() {
  const cx = (office.bounds.minX + office.bounds.maxX) / 2, cz = (office.bounds.minZ + office.bounds.maxZ) / 2;
  const r = Math.max(office.bounds.maxX - office.bounds.minX, office.bounds.maxZ - office.bounds.minZ) / 2 + 4;
  sun.target.position.set(cx, 0, cz);
  sun.position.set(cx + 12, 26, cz + 16);
  const cam = sun.shadow.camera;
  cam.left = -r * 1.3; cam.right = r * 1.3; cam.top = r * 1.3; cam.bottom = -r * 1.3;
  cam.near = 1; cam.far = 80;
  cam.updateProjectionMatrix();
}

function updateHud(agents) {
  const working = agents.filter((a) => a.status === 'working').length;
  const waiting = agents.filter((a) => a.status === 'waiting').length;
  const n = { lead: 0, helper: 0, advisor: 0 };
  for (const a of agents) n[roleOf(a)]++;
  const plural = (k, word) => `<b>${k}</b> ${word}${k === 1 ? '' : 's'}`;
  $('#counts').innerHTML = agents.length
    ? `<span class="now-n"><i class="dot" style="background:${STATUS.working.css}"></i><b>${working}</b><span class="w"> working</span></span>${waiting ? `<span class="now-n"><i class="dot" style="background:${STATUS.waiting.css}"></i><b>${waiting}</b><span class="w"> your turn</span></span>` : ''}<span class="crew-n">${[plural(n.lead, 'lead'), n.helper && plural(n.helper, 'helper'), n.advisor && plural(n.advisor, 'advisor')].filter(Boolean).join(', ')}</span>`
    : 'The office is empty';
  $('#empty').hidden = agents.length > 0;
}
$('#window').addEventListener('change', (e) => {
  windowMs = Number(e.target.value);
  localStorage.setItem('agentOffice2.window', String(windowMs));
  if (lastState) applyState(lastState);
});
