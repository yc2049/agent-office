// Small talk in the lounge.

import { CHATS, SWARM_TALK, SOLO_LINES } from '../logic/lines.js';
import { cubicles } from '../state.js';
import { lounge, chatQueue } from './lounge.js';
import { kick } from './stage.js';

let hushUntil = 0;
let catMovesAt = 40 + Math.random() * 40;
// Every half second: who says something silly, who wanders off. Only wakes the renderer when
// something changes, so a quiet lounge costs nothing.
// With somebody at work the page draws anyway; with everyone on a break the chatter is the only
// thing that moves, so then it is rare and the computer rests in between.
setInterval(() => {
  if (document.hidden) return;
  const now = performance.now() / 1000;
  let changed = false;
  if (now > catMovesAt) { catMovesAt = now + 60 + Math.random() * 90; lounge.cat.hop(); }
  const loungers = [];
  for (const c of cubicles.values()) {
    if (c.speechUntil && now > c.speechUntil) { c.hideSpeech(); c.faceYaw = null; changed = true; }
    if (c.where === 'lounge' && !c.leaving && !c.path) loungers.push(c);
  }
  if (!loungers.length && !chatQueue.length) { if (changed) kick(); return; }
  // replies in the order they were written, even if several are due at once
  chatQueue.sort((a, b) => a.at - b.at);
  while (chatQueue.length && now >= chatQueue[0].at) {
    const q = chatQueue.shift();
    if (q.who.where === 'lounge' && !q.who.leaving) { q.who.say(q.line, q.to); changed = true; }
  }
  const resting = ![...cubicles.values()].some((c) => c.agent.status === 'working');
  for (const c of loungers) {
    if (now < c.nextEventAt || c.speechSprite.visible) continue;
    if (resting && now < hushUntil) break;
    hushUntil = now + 28 + Math.random() * 20;
    c.nextEventAt = now + 7 + Math.random() * 10;
    const r = Math.random();
    const near = loungers
      .filter((o) => o !== c && !o.speechSprite.visible && o.carrier.position.distanceTo(c.carrier.position) < 3.2)
      .sort((a, b) => a.carrier.position.distanceTo(c.carrier.position) - b.carrier.position.distanceTo(c.carrier.position))[0];
    if (r < 0.62) {
      if (near && Math.random() < 0.65) {
        const chat = CHATS[Math.floor(Math.random() * CHATS.length)];
        c.say(chat[0], near);
        chat.slice(1).forEach((line, k) => {
          const who = k % 2 === 0 ? near : c;
          chatQueue.push({ who, to: who === near ? c : near, line, at: now + 2.6 * (k + 1) });
        });
        near.nextEventAt = c.nextEventAt = now + 2.6 * chat.length + 6 + Math.random() * 6;
      } else { const L = Math.random() < 0.2 ? SWARM_TALK : SOLO_LINES; c.say(L[Math.floor(Math.random() * L.length)]); }
      changed = true;
    } else if (r < 0.88) {
      changed = c.wander() || changed;
    }
  }
  if (changed) kick();
}, 500);
