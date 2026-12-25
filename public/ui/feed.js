// What is on its screen, as text, in the panel.

import { foldNotes, mood } from '../logic/lines.js';
import { ACTIVITY } from '../logic/look.js';
import { office } from '../state.js';
import { icon } from './icons.js';
import { $, setText } from './page.js';

let detailRev = -1;
let detailBusy = null; // the agent whose details are on their way
const opened = new Set(); // long outputs the user opened up, by line number
let feedFresh = true; // a newly opened agent starts at the end of its feed

const LONG = 9; // lines of output shown before "show all"
function renderFeed(d) {
  const feed = $('#p-feed');
  const stick = feedFresh || feed.scrollHeight - feed.scrollTop - feed.clientHeight < 40;
  const keep = feed.scrollTop;
  feedFresh = false;
  if (feed.contains(document.activeElement)) feed.focus({ preventScroll: true }); // its rows are about to be replaced
  feed.replaceChildren();
  let clock = '';
  for (const l of foldNotes(d.lines)) {
    const li = document.createElement('li');
    if (l.k === 'tool') {
      li.className = 'tool';
      const time = l.ts ? new Date(l.ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
      if (time && time !== clock) { li.append(Object.assign(document.createElement('time'), { textContent: time })); clock = time; }
      li.append(icon((ACTIVITY[l.act] || ACTIVITY.tools)[0]), Object.assign(document.createElement('span'), { className: 'n', textContent: l.name }), ' ' + String(l.t || '').trim());
    } else if (l.k === 'out' || l.k === 'err') {
      li.className = l.k === 'err' ? 'out err' : 'out';
      const all = String(l.t).split('\n').map((x) => x.trimEnd()).filter((x, i, arr) => x || (i && arr[i - 1]));
      const open = opened.has(l.i) || all.length <= LONG + 2;
      if (!open) {
        const more = Object.assign(document.createElement('button'), { className: 'more', textContent: `Show ${all.length - LONG} earlier lines` });
        more.addEventListener('click', () => { opened.add(l.i); renderFeed(d); });
        li.append(more);
      }
      for (const line of open ? all : all.slice(-LONG)) {
        const span = document.createElement('span');
        if (l.k !== 'err') span.className = mood(line);
        span.textContent = line + '\n';
        li.append(span);
      }
    } else {
      li.className = l.k;
      li.textContent = l.k === 'shot' ? 'Took a screenshot' : l.t;
      if (l.k === 'shot' || l.k === 'note') li.prepend(icon(l.k === 'shot' ? 'camera' : 'mail'));
    }
    feed.append(li);
  }
  if (!d.lines.length) feed.append(Object.assign(document.createElement('li'), { className: 'note', textContent: 'Nothing on its screen yet.' }));
  feed.scrollTop = stick ? feed.scrollHeight : keep;
  const shotWrap = $('#p-shot-wrap');
  if (d.shot) {
    const img = $('#p-shot');
    const src = `/shot/${encodeURIComponent(d.key)}?v=${d.shot}`;
    if (img.getAttribute('src') !== src) img.src = src;
    setText('#p-shot-time', d.shotTs ? new Date(d.shotTs).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '');
  }
  shotWrap.hidden = !d.shot;
  setText('#p-task-h', d.kind === 'session' ? 'Your last message' : 'Its brief');
  $('#p-task-wrap').hidden = !d.task;
  setText('#p-task', d.task || '');
  const task = $('#p-task'), whole = $('#p-task-wrap').classList.contains('all');
  $('#p-task-more').hidden = !whole && task.scrollHeight <= task.clientHeight + 2;
  if (stick) feed.scrollTop = feed.scrollHeight; // the sections above it changed its height
}
$('#p-shot').addEventListener('error', () => { $('#p-shot-wrap').hidden = true; });
$('#p-task-more').addEventListener('click', () => {
  const all = $('#p-task-wrap').classList.toggle('all');
  setText('#p-task-more', all ? 'Show less' : 'Show all');
});

// a newly opened agent: nothing unfolded, and at the end of its feed
function freshFeed() { opened.clear(); feedFresh = true; }
export function reloadFeed() { detailRev = -1; }

// Fetches what is on its screen, if that changed since the last time.
export async function loadFeed(a) {
  if (a.rev === detailRev || detailBusy === a.key) return;
  detailBusy = a.key;
  try {
    const res = await fetch(`/api/agent/${encodeURIComponent(a.key)}`, { cache: 'no-store' });
    if (!res.ok || office.selected !== a.key) return;
    const d = await res.json();
    if (office.selected !== a.key) return;
    detailRev = d.rev;
    renderFeed(d);
  } catch { /* server restarting; the next push retries */ } finally {
    if (detailBusy === a.key) detailBusy = null;
  }
}
