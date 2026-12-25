// Sizes and times around a desk.

import * as THREE from 'three';
import { TABLE, CONSULT_SEAT } from '../logic/layout.js';

export const MONITOR_POS = new THREE.Vector3(0.38, 0.75, -1.12);
export const SCREEN = { w: 1.44, h: 0.9, y: 0.74 }; // the desk monitor: 16:10, like most screenshots
export const LAPTOP = { w: 0.62, h: 0.3875, y: 0.215, z: 0.2 };
export const MONITOR_YAW = -0.3;
export const SEAT = new THREE.Vector3(-0.42, 0.39, -0.12);
export const FACE_MONITOR = Math.atan2(MONITOR_POS.x - SEAT.x, MONITOR_POS.z - SEAT.z);
// the advisor's laptop sits to its right, turned toward it, so its face stays in view
export const SIGN_Z_ADVISOR = -1.8;
export const ADVISOR_LAPTOP = new THREE.Vector3(TABLE.x + 0.38, TABLE.h, TABLE.z - 0.27); // centre of the base
// local +z (the lid) points away from the advisor's seat, so the screen faces it
export const ADVISOR_LAPTOP_YAW = Math.atan2(ADVISOR_LAPTOP.x - CONSULT_SEAT.x, ADVISOR_LAPTOP.z - CONSULT_SEAT.z);
export const LOUNGE_DELAY = 2.5; // seconds a worker waits at its desk before going on a break
export const WALK_SPEED = 1.7; // units per second
export const PERK_S = 8; // how long a coffee lasts
export const COOK_S = 12; // how long a mega cook lasts
export const CROWD = 60; // from this many desks on, screens are drawn at half size to save memory
export const HATCH_S = 1.1; // how long an egg lasts, while its lead is zerging
export const RUSH_S = 8; // how long a bonked worker looks busy
export const tmpA = new THREE.Vector3();
export const tmpB = new THREE.Vector3();
