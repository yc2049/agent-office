// Agent Office v2: starts everything, moves it on for each picture, and listens to the server.

import { seatSome, lastState, applyState } from './crowd.js';
import { paintSome } from './desk/painting.js';
import { room, sounds, confetti, clouds, floaters } from './scene/effects.js';
import { mallet } from './scene/hammer.js';
import { setLight, tickLight } from './scene/light.js';
import { lounge } from './scene/lounge.js';
import { perf, renderer, camera, controls, shadowsChanged, onFrame, kick } from './scene/stage.js';
import './scene/chatter.js';
import { updateCamera, followWorker, snapView } from './scene/view.js';
import { cubicles, office, pods } from './state.js';
import { banner } from './ui/banner.js';
import { meter } from './ui/burn-meter.js';
import { fillIcons } from './ui/icons.js';
import { $ } from './ui/page.js';
import './ui/keys.js';
import { party } from './ui/party.js';
import './ui/shot-window.js';
import './ui/sound-button.js';
import { swarm } from './ui/swarm-window.js';

fillIcons(document);

// for the checks in tools/
window.__office = { swarm, meter, banner, perf, cubicles, renderer, camera, controls, lounge, mallet, room, sounds, confetti, clouds, floaters, party, setLight, light: () => office.night };

// Moves everything on by dt seconds. True while something still moves.
function moveAll(now, dt) {
  const t = now / 1000;
  let busy = updateCamera(now);
  const far = innerHeight / (2 * camera.position.distanceTo(controls.target) * Math.tan(camera.fov * Math.PI / 360)) < 18; // px per metre
  for (const [key, c] of cubicles) {
    if (c.tick(t, dt)) busy = true;
    c.detail(far);
    if (c.gone) { c.dispose(); cubicles.delete(key); shadowsChanged(); }
  }
  if (seatSome(dt)) busy = true;
  if (paintSome(dt)) busy = true;
  if (mallet.tick(dt)) busy = true;
  if (followWorker(now)) busy = true;
  if (lounge.tick(dt)) busy = true;
  if (tickLight(dt)) busy = true;
  if (room.tick(dt)) { busy = true; shadowsChanged(); }
  if (confetti.tick(dt)) busy = true;
  if (floaters.tick(dt)) busy = true;
  if (clouds.tick(dt)) busy = true;
  for (const [key, p] of pods) {
    if (p.tick(dt)) busy = true;
    if (p.gone) { p.dispose(); pods.delete(key); }
  }
  return busy;
}
onFrame(moveAll);

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  if (lastState) applyState(lastState); // the row width follows the window shape
  snapView();
  kick();
}
addEventListener('resize', resize);
resize();

const conn = $('#conn');
let connected = false;
function connect() {
  const es = new EventSource('/events');
  es.onopen = () => { connected = true; conn.hidden = true; };
  es.onmessage = (e) => {
    connected = true;
    conn.hidden = true;
    try { applyState(JSON.parse(e.data)); } catch (err) { console.error(err); }
  };
  es.onerror = () => { connected = false; setTimeout(() => { if (!connected) conn.hidden = false; }, 2500); };
}
connect();
// time moves on even when no log changes: re-check who is still in the office
setInterval(() => { if (lastState) applyState(lastState); }, 30000);
