// Sound on or off.

import { sounds } from '../scene/effects.js';
import { setIcon } from './icons.js';
import { $ } from './page.js';

// ---- sound, light, cat, party ------------------------------------------------------
const muteBtn = $('#mute');
function showMute() {
  setIcon(muteBtn, sounds.muted ? 'muted' : 'sound');
  muteBtn.setAttribute('aria-pressed', String(sounds.muted));
  muteBtn.title = sounds.muted ? 'Sound is off (M)' : 'Sound is on (M)';
}
export function toggleMute() { sounds.setMuted(!sounds.muted); showMute(); if (!sounds.muted) sounds.play('open'); }
muteBtn.addEventListener('click', toggleMute);
showMute();
