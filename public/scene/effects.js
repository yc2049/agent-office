// The room, confetti, hearts, rain clouds and sounds, once for the whole office.

import * as THREE from 'three';
import { UI_FONT } from '../logic/look.js';
import { office } from '../state.js';
import { drawIcon } from '../ui/icons.js';
import { Sounds } from '../ui/sound.js';
import { plain } from './characters.js';
import { Confetti, Floaters, Clouds } from './fun.js';
import { part, boxGeo, cylGeo, PLANE, LEAVES, MAT, std, bake, canvasTex, fitText, carpetTexture } from './parts.js';
import { Room } from './room.js';
import { scene, kick } from './stage.js';

export const kit = { THREE, scene, part, boxGeo, cylGeo, PLANE, LEAVES, MAT, std, bake, plain, canvasTex, fitText, UI_FONT, drawIcon, kick: () => kick(), reduced: () => office.reduceMotion, carpet: carpetTexture() };
export const room = new Room(kit);
export const confetti = new Confetti(kit);
export const floaters = new Floaters(kit);
export const clouds = new Clouds(kit);
export const sounds = new Sounds();
