// A desk, part 2: what is drawn on its screen, sign and speech bubbles.

import { statusOf, UI_FONT, activityOf, MONO } from '../logic/look.js';
import { ROLE, capOf } from '../logic/roles.js';
import { roundRect, fitText, canvasTex } from '../scene/parts.js';
import { kick } from '../scene/stage.js';
import { drawIcon } from '../ui/icons.js';
import { latestIsShot, screenRows } from './screen-text.js';

export const painting = {
  drawSign() {
    const { g, t, c } = this.sign;
    const a = this.agent;
    const st = statusOf(a);
    g.clearRect(0, 0, c.width, c.height);
    roundRect(g, 4, 4, c.width - 8, c.height - 8, 18);
    g.fillStyle = 'rgba(255,255,255,0.97)';
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(20,45,52,0.18)';
    g.stroke();
    roundRect(g, 4, 4, 16, c.height - 8, [18, 0, 0, 18]);
    g.fillStyle = st.css;
    g.fill();
    g.fillStyle = '#1f2a30';
    g.font = `600 40px ${UI_FONT}`;
    g.textBaseline = 'middle';
    g.fillText(fitText(g, a.title, c.width - 70), 40, 48);
    // role chip: LEAD / HELPER / ADVISOR
    const r = ROLE[this.role];
    g.font = `700 22px ${UI_FONT}`;
    const cw = g.measureText(r.label).width + 22;
    roundRect(g, 40, 82, cw, 32, 8);
    g.fillStyle = r.bg;
    g.fill();
    g.fillStyle = r.ink;
    g.fillText(r.label, 51, 99);
    let x = 40 + cw + 14;
    if (this.bot) {
      const w = g.measureText('CODEX').width + 22;
      roundRect(g, x, 82, w, 32, 8);
      g.fillStyle = '#D5EFEA';
      g.fill();
      g.fillStyle = '#0E5B50';
      g.fillText('CODEX', x + 11, 99);
      x += w + 14;
    } else if (this.role === 'helper' && a.model) {
      g.beginPath();
      g.arc(x + 8, 98, 8, 0, Math.PI * 2);
      g.fillStyle = capOf(a.model).color;
      g.fill();
      x += 24;
    }
    g.font = `500 26px ${UI_FONT}`;
    g.fillStyle = '#5f6d73';
    const bits = [a.model, this.lead ? a.project : a.agentType].filter(Boolean);
    g.fillText(fitText(g, bits.join('  ·  '), c.width - x - 200), x, 98);
    g.font = `600 26px ${UI_FONT}`;
    g.fillStyle = st.css;
    g.textAlign = 'right';
    g.fillText(st.label, c.width - 28, 98);
    g.textAlign = 'left';
    t.needsUpdate = true;
  },

  drawBubble() {
    const { g, t, c } = this.bubble;
    const a = this.agent;
    const [pic, label] = activityOf(a);
    const st = statusOf(a);
    g.clearRect(0, 0, c.width, c.height);
    if (this.where === 'lounge') {
      // a crowd stands close together: just the sign, its words are in the tooltip
      roundRect(g, c.width / 2 - 38, 10, 76, 76, 12);
      g.fillStyle = a.status === 'waiting' ? '#eef3fb' : 'rgba(255,255,255,0.97)';
      g.fill();
      g.lineWidth = 4;
      g.strokeStyle = st.css;
      g.stroke();
      drawIcon(g, pic, c.width / 2 - 24, 24, 48, st.css);
      t.needsUpdate = true;
      return;
    }
    g.font = `600 34px ${UI_FONT}`;
    const w = Math.min(c.width - 8, g.measureText(label).width + 84);
    const x = (c.width - w) / 2;
    roundRect(g, x, 8, w, 72, 12);
    g.fillStyle = a.status === 'waiting' ? '#eef3fb' : 'rgba(255,255,255,0.97)';
    g.fill();
    g.lineWidth = 4;
    g.strokeStyle = st.css;
    g.stroke();
    g.textBaseline = 'middle';
    drawIcon(g, pic, x + 20, 28, 32, st.css);
    g.fillStyle = '#1f2a30';
    g.fillText(label, x + 64, 46);
    t.needsUpdate = true;
  },

  // drawn small because of the crowd: full size once you come and look
  sharpen() {
    if (this.screen.k === 1) return;
    this.screen.t.dispose();
    this.screen = canvasTex(768, 480);
    this.screenMesh.material.map = this.screen.t;
    this.drawScreen();
  },

  drawScreen() {
    const { g, t, c } = this.screen;
    const a = this.agent;
    const W = c.width, H = c.height, BAR = 42;
    const st = statusOf(a), off = a.status !== 'working';
    const bottom = H - (off ? 40 : 0);
    g.fillStyle = '#15161a';
    g.fillRect(0, 0, W, H);

    const img = this.shotImage(a);
    const recent = img && Date.now() - a.shotTs < 5 * 60e3;
    if (img && latestIsShot(a.lines)) {
      // the screenshot, whole, over a dim blown-up copy of itself so no odd shape leaves bare bars
      const fit = (k) => { const s = k(W / img.width, (bottom - BAR) / img.height), w = img.width * s, h = img.height * s; return [(W - w) / 2, BAR + (bottom - BAR - h) / 2, w, h]; };
      g.save();
      g.beginPath(); g.rect(0, BAR, W, bottom - BAR); g.clip();
      g.imageSmoothingQuality = 'high';
      g.globalAlpha = 0.22;
      g.drawImage(img, ...fit(Math.max));
      g.globalAlpha = 1;
      g.drawImage(img, ...fit(Math.min));
      g.restore();
    } else {
      g.font = `17px ${MONO}`;
      const cw = g.measureText('M').width || 9.4, lh = 23;
      const cols = Math.max(20, Math.floor((W - 28) / cw));
      const maxRows = Math.floor((bottom - BAR - 14) / lh);
      const rows = screenRows(a.lines || [], cols, maxRows);
      // a short log starts at the top, a full one sticks to the bottom, like a terminal
      let y = rows.length < maxRows ? BAR + 10 + lh / 2 : bottom - 6 - rows.length * lh + lh / 2;
      g.textBaseline = 'middle';
      for (const [text, color, head] of rows) {
        if (head) {
          g.font = `700 17px ${MONO}`;
          g.fillStyle = color === '#d9dce2' ? '#ffcf6b' : color;
          g.fillText(text.slice(0, head), 14, y);
          g.font = `17px ${MONO}`;
        }
        g.fillStyle = color;
        g.fillText(text.slice(head), 14 + head * cw, y);
        y += lh;
      }
      if (!rows.length) { g.fillStyle = '#7d828c'; g.fillText('Starting up…', 14, BAR + 24); }
      if (recent) {
        // its last screenshot stays pinned in the corner while it works on
        const s = Math.min((W * 0.36) / img.width, (H * 0.42) / img.height), w = img.width * s, h = img.height * s;
        const x = W - w - 14, y0 = BAR + 14;
        g.fillStyle = '#15161a';
        g.fillRect(x - 10, y0 - 14, w + 24, h + 24);
        g.imageSmoothingQuality = 'high';
        g.drawImage(img, x, y0, w, h);
        g.strokeStyle = '#ffd27a';
        g.lineWidth = 2;
        g.strokeRect(x, y0, w, h);
      }
    }

    // title bar
    g.fillStyle = '#25272e';
    g.fillRect(0, 0, W, BAR);
    for (const [i, col] of ['#ff5f57', '#febc2e', '#28c840'].entries()) {
      g.beginPath();
      g.arc(20 + i * 20, BAR / 2, 6, 0, Math.PI * 2);
      g.fillStyle = col;
      g.fill();
    }
    g.textBaseline = 'middle';
    g.textAlign = 'right';
    g.font = `500 17px ${UI_FONT}`;
    g.fillStyle = '#a9adb6';
    let right = W - 14;
    g.fillText(a.model || '', right, BAR / 2 + 1);
    right -= g.measureText(a.model || '').width + 14;
    if (a.tests) {
      const txt = a.tests.ok ? `✓ ${a.tests.pass}` : a.tests.fail ? `✗ ${a.tests.fail}` : '✗';
      g.font = `700 16px ${UI_FONT}`;
      const w = g.measureText(txt).width + 18;
      roundRect(g, right - w, 9, w, BAR - 18, 8);
      g.fillStyle = a.tests.ok ? '#1f5a3c' : '#7a2c26';
      g.fill();
      g.fillStyle = a.tests.ok ? '#9df0b3' : '#ffb8b0';
      g.fillText(txt, right - 9, BAR / 2 + 1);
      right -= w + 12;
    }
    g.textAlign = 'left';
    const [pic, label] = activityOf(a);
    drawIcon(g, pic, 88, BAR / 2 - 9, 18, '#ffcf6b');
    g.font = `600 18px ${UI_FONT}`;
    g.fillStyle = '#e6e9ec';
    g.fillText(fitText(g, a.current ? `${label} · ${a.current.name}` : label, right - 118), 118, BAR / 2 + 1);

    if (off) {
      // a slim status line under the work, instead of a label on top of it
      g.fillStyle = st.css;
      g.fillRect(0, bottom, W, H - bottom);
      g.fillStyle = '#fff';
      g.font = `600 20px ${UI_FONT}`;
      g.textAlign = 'center';
      g.fillText({ waiting: 'Finished. Waiting for you', done: 'Task complete', idle: 'Idle', fired: 'Fired' }[a.status] || st.label, W / 2, bottom + 21);
      g.textAlign = 'left';
    }
    t.needsUpdate = true;
  },

  // Its latest screenshot once loaded; asks for it the first time.
  shotImage(a) {
    if (!a.shot) return null;
    if (this.imgVer !== a.shot) {
      this.imgVer = a.shot;
      const img = new Image();
      img.onload = () => { if (this.imgVer === a.shot && !this.gone) { this.img = img; this.drawScreen(); kick(); } };
      img.onerror = () => { if (this.imgVer === a.shot) this.imgVer = 0; }; // retry on the next update
      img.src = `/shot/${encodeURIComponent(a.key)}?v=${a.shot}`;
    }
    return this.img;
  },

  say(text, faceTo, anywhere = false) {
    if (!anywhere && (this.where !== 'lounge' || this.path)) return;
    const { g, c, t } = this.speech;
    g.clearRect(0, 0, c.width, c.height);
    g.font = `600 30px ${UI_FONT}`;
    const words = String(text).split(' ');
    const lines = [];
    let line = '';
    for (const w of words) {
      const test = line ? line + ' ' + w : w;
      if (g.measureText(test).width > 560 && line) { lines.push(line); line = w; } else line = test;
    }
    if (line) lines.push(line);
    lines.splice(3);
    const w = Math.min(c.width - 8, Math.max(...lines.map((l) => g.measureText(l).width)) + 44);
    const h = lines.length * 36 + 26;
    const x = (c.width - w) / 2, y = c.height - h - 24;
    g.fillStyle = '#ffffff';
    g.strokeStyle = 'rgba(20,45,52,0.35)';
    g.lineWidth = 3;
    roundRect(g, x, y, w, h, 22);
    g.fill();
    g.stroke();
    g.beginPath();
    g.moveTo(c.width / 2 - 14, y + h - 1);
    g.lineTo(c.width / 2, c.height - 4);
    g.lineTo(c.width / 2 + 14, y + h - 1);
    g.closePath();
    g.fill();
    g.fillStyle = '#1f2a30';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    lines.forEach((l, i) => g.fillText(l, c.width / 2, y + 13 + 18 + i * 36));
    g.textAlign = 'left';
    t.needsUpdate = true;
    this.speechSprite.visible = true;
    this.speechAppear = 0;
    this.speechUntil = performance.now() / 1000 + 3.4;
    if (faceTo) {
      const p = this.carrier.position, q = faceTo.carrier.position;
      this.faceYaw = Math.atan2(q.x - p.x, q.z - p.z);
    }
    kick();
  },

  hideSpeech() {
    this.speechSprite.visible = false;
    this.speechUntil = 0;
  },
};

export const paintQueue = [];
export function paintSome(dt) {
  let n = Math.min(4, Math.max(1, Math.ceil((paintQueue.length * dt) / 0.5))); // all of it within about half a second
  while (n && paintQueue.length) {
    const [cub, what] = paintQueue.shift();
    cub.due.delete(what);
    if (cub.gone) continue;
    cub[what]();
    n--;
  }
  return paintQueue.length > 0;
}
