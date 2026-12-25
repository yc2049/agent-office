// The lines of text on a monitor.

import { foldNotes, mood } from '../logic/lines.js';

// Rows for a screen `cols` wide, newest at the bottom: [text, colour, length of the bold head].
export function screenRows(lines, cols, maxRows) {
  const rows = [];
  // breaks at a space when there is one near the end of the row; wrapped rows are indented
  const wrap = (text, color, limit, head = 0) => {
    const out = [];
    for (const raw of String(text).split('\n')) {
      let s = raw.replace(/\t/g, '  ').trimEnd();
      if (!s.length) { if (out.length && out[out.length - 1][0]) out.push(['', color, 0]); continue; } // one blank row at most
      while (s.length > cols) {
        const at = s.lastIndexOf(' ', cols);
        const cutAt = at > cols * 0.6 ? at : cols;
        out.push([s.slice(0, cutAt), color, 0]);
        s = '  ' + s.slice(cutAt).trimStart();
      }
      out.push([s, color, 0]);
    }
    if (out.length) out[0][2] = head;
    while (out.length && !out[out.length - 1][0]) out.pop();
    if (!limit || out.length <= limit) return out;
    return head ? [...out.slice(0, limit - 1), [out[limit - 1][0].slice(0, cols - 1) + '…', color, 0]] : out.slice(-limit);
  };
  lines = foldNotes(lines);
  for (let i = lines.length - 1; i >= 0 && rows.length < maxRows; i--) {
    const l = lines[i];
    let block;
    if (l.k === 'tool') block = wrap(`❯ ${l.name}  ${String(l.t || '').replace(/\s+/g, ' ')}`, '#d9dce2', 2, l.name.length + 2);
    else if (l.k === 'out' || l.k === 'err') {
      block = wrap(l.t, l.k === 'err' ? '#ff8a80' : '#aeb3bd', 7).map(([t, c, h]) => ['  ' + t.slice(0, cols - 2), l.k === 'err' ? c : { bad: '#ff8a80', ok: '#7ddc8a' }[mood(t)] || c, h]);
    } else if (l.k === 'say') block = wrap('● ' + l.t, '#f1f3f5', 4, 1);
    else if (l.k === 'user') block = wrap('› ' + l.t, '#8fc3ff', 3, 1);
    else if (l.k === 'note') block = [['» ' + l.t, '#c7a6ff', 0]];
    else if (l.k === 'shot') block = [['▪ took a screenshot', '#ffd27a', 0]];
    else continue;
    rows.unshift(...block.slice(-(maxRows - rows.length)));
  }
  return rows;
}

export function latestIsShot(lines) {
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i].k === 'shot') return true;
    if (lines[i].k === 'tool' || lines[i].k === 'say' || lines[i].k === 'user') return false;
  }
  return false;
}
