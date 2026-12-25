// Copy buttons.

import { el } from './page.js';

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {}
  const t = el('textarea', { value: text });
  t.style.cssText = 'position:fixed;opacity:0';
  (document.querySelector('dialog[open]') || document.body).append(t);
  t.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch {}
  t.remove();
  return ok;
}

// A button that says "Copied" for a moment.
export function copyButton(btn, text, done = 'Copied') {
  const say = btn.querySelector('.l') || btn;
  const was = btn.dataset.label || (btn.dataset.label = say.textContent);
  copyText(text).then((ok) => {
    say.textContent = ok ? done : "Couldn't copy";
    clearTimeout(btn.back);
    btn.back = setTimeout(() => { say.textContent = was; }, 2200);
  });
}
