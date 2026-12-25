'use strict';
// Reading files that may be gone the next moment.

const fs = require('fs');

function safeStat(p) {
  try { return fs.statSync(p); } catch { return null; }
}
function safeDir(p) {
  try { return fs.readdirSync(p, { withFileTypes: true }); } catch { return []; }
}
function readJson(p) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; }
}

const jsonCache = new Map();
function readJsonCached(p) {
  const st = safeStat(p);
  if (!st) return null;
  const hit = jsonCache.get(p);
  if (hit && hit.m === st.mtimeMs) return hit.v;
  const v = readJson(p);
  jsonCache.set(p, { m: st.mtimeMs, v });
  return v;
}

module.exports = { safeDir, safeStat, readJsonCached, readJson };
