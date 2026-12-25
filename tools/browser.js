'use strict';
// The test browser for the checks in this folder. The office itself needs no packages; these do:
//   npm install --no-save playwright && npx playwright install chromium
// PLAYWRIGHT can name a copy you already have somewhere else.
// --x <pixels> (or OFFICE_X) puts the window on another monitor: its left edge.

function load() {
  for (const p of [process.env.PLAYWRIGHT, 'playwright'].filter(Boolean)) { try { return require(p); } catch {} }
  console.error('These checks need Playwright:  npm install --no-save playwright && npx playwright install chromium');
  process.exit(1);
}
const i = process.argv.indexOf('--x');

module.exports = { chromium: load().chromium, X: Number(i > 0 ? process.argv[i + 1] : process.env.OFFICE_X) || 0 };
