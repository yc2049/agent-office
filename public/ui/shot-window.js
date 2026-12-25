// A screenshot at full size.

import { office } from '../state.js';
import { $, setText } from './page.js';

// ---- the screenshot, full size ------------------------------------------------------
export const light = $('#light');
function closeLight() {
  if (!light.open || light.classList.contains('closing')) return;
  light.classList.add('closing');
  setTimeout(() => { light.classList.remove('closing'); light.close(); }, office.reduceMotion ? 0 : 150);
}
light.addEventListener('cancel', (e) => { e.preventDefault(); closeLight(); });
light.addEventListener('click', closeLight);
$('#p-shot-btn').addEventListener('click', () => {
  $('#light-img').src = $('#p-shot').src;
  setText('#light-cap', `${$('#p-title').textContent} ${$('#p-shot-time').textContent}`);
  light.showModal();
});
