'use strict';
// Draws the icon: public/icon.svg for the page, and in install/ icon.ico for Windows, icon.icns for
// Mac and icon.png for Linux.
//   node tools/make-icon.js
const fs = require('fs');
const path = require('path');
const { png } = require('./png');

// 16 x 16 design: one robot, painted for Claude Code on the left and for Codex on the right
const RECTS = [
  [2, 4, 6, 7, '#e07f52'], [0, 7, 2, 2, '#b4532f'], [3, 11, 4, 2, '#5a3426'], [4, 5, 4, 4, '#33201a'], [5, 6, 2, 2, '#fff0d6'],
  [8, 4, 6, 7, '#3a4753'], [14, 7, 2, 2, '#1f9c8b'], [9, 11, 4, 2, '#1f9c8b'], [8, 5, 4, 4, '#12181d'], [9, 6, 2, 2, '#5ff0d5'], [12, 2, 1, 2, '#1f9c8b'],
].map(([x, y, w, h, c]) => ({ x, y, w, h, c, rgba: [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).concat(255) }));
function pixel(x, y) { // in design units
  let c = [0, 0, 0, 0];
  for (const r of RECTS) if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) c = r.rgba;
  return c;
}

function picture(size) {
  return png(size, size, (x, y) => pixel(Math.floor((x * 16) / size), Math.floor((y * 16) / size)));
}

// Windows: a list of sizes and places, then the pictures
function ico(sizes) {
  const images = sizes.map(picture), head = Buffer.alloc(6);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
  let offset = 6 + 16 * sizes.length;
  const list = sizes.map((s, i) => {
    const e = Buffer.alloc(16);
    e[0] = e[1] = s >= 256 ? 0 : s;
    e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
    e.writeUInt32LE(images[i].length, 8); e.writeUInt32LE(offset, 12);
    offset += images[i].length;
    return e;
  });
  return Buffer.concat([head, ...list, ...images]);
}
// Mac: each picture with its own four-letter name
function icns(kinds) {
  const block = (type, data) => { const h = Buffer.alloc(8); h.write(type); h.writeUInt32BE(data.length + 8, 4); return Buffer.concat([h, data]); };
  return block('icns', Buffer.concat(Object.entries(kinds).map(([type, size]) => block(type, picture(size)))));
}

const out = path.join(__dirname, '..', 'install');
fs.writeFileSync(path.join(out, 'icon.ico'), ico([16, 24, 32, 48, 64, 256]));
fs.writeFileSync(path.join(out, 'icon.icns'), icns({ icp4: 16, icp5: 32, ic07: 128, ic08: 256, ic09: 512, ic10: 1024, ic11: 32, ic12: 64, ic13: 256, ic14: 512 }));
fs.writeFileSync(path.join(out, 'icon.png'), picture(256));
fs.writeFileSync(path.join(__dirname, '..', 'public', 'icon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">${RECTS.map((r) => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="${r.c}"/>`).join('')}</svg>\n`);
console.log('wrote icon.svg, icon.ico, icon.icns and icon.png in', out);
