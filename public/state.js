// What the parts of the page share: the desks, what you are looking at, and small announcements.

import { PITCH } from './logic/layout.js';

// what more than one module reads and changes
export const office = {
  reduceMotion: false,
  selected: null, // the agent you are peeking at
  peekView: 'screen', // 'screen' | 'worker'
  hovered: null, // the desk under the mouse
  mode: 'overview', // 'overview' | 'peek'
  userMoved: false, // you took the camera: it stops moving by itself
  camTween: null, // the camera move under way
  hive: new Set(), // leads whose crews are zerging
  cooking: new Set(), // leads whose crews are swarming
  night: -1, // 0 day, 1 night, -1 not known yet
  order: [], // who sits where, one after the other: for the arrow keys
  walkX: -PITCH, // the walkway down the left side of the office
  bounds: { minX: 0, maxX: PITCH, minZ: -PITCH, maxZ: PITCH },
};

// Small announcements, so the desks don't need to know about the panel, or the panel about the mouse.
const listeners = new Map();
export function on(name, fn) { listeners.set(name, [...(listeners.get(name) || []), fn]); }
export function emit(name, value) { for (const fn of listeners.get(name) || []) fn(value); }

export const cubicles = new Map();
export const pods = new Map();
