'use strict';
// Small readers for tool output: did the tests pass, and paths without the part everyone knows.

const sum = (text, re) => { let n = 0, hit = false; for (const m of text.matchAll(re)) { n += Number(m[1]); hit = true; } return hit ? n : null; };

const COMPLAINS = /\b(?:fail(?:ed|ing|ures?)?|\w*error)\b|not ok|[✗✘✖]/i;
const NEVER_RAN = /doesn't want to proceed|tool use was rejected|permission|interrupted|timed out|blocked by|\bhook\b|command not found|not recognized as|missing script|ENOENT|No module named/i;

// The outcome of a test run from its output: { ok, pass, fail } (counts may be null), or null
// when the output doesn't say.
function testResult(output, isError) {
  const text = String(output || '').replace(/\u001b\[[0-9;]*m/g, '').slice(-20000);
  let pass = null, fail = null;
  const jest = text.match(/^\s*Tests:?\s+(.*(?:passed|failed).*)$/m); // jest, vitest: skip their "Test Suites" line
  const src = jest ? jest[1] : text;
  if (!jest) { pass = sum(text, /^\s*(?:#|ℹ)\s*pass\s+(\d+)/gm); fail = sum(text, /^\s*(?:#|ℹ)\s*fail\s+(\d+)/gm); }
  if (pass === null && fail === null) {
    pass = sum(src, /(\d+)\s+(?:tests?\s+)?(?:passed|passing)\b/gi);
    fail = sum(src, /(\d+)\s+(?:tests?\s+)?(?:failed|failing|failures?)\b/gi);
  }
  // no counts: only a runner that complains is a failure, not a run that never happened
  if (pass === null && fail === null) return isError && COMPLAINS.test(text) && !NEVER_RAN.test(text) ? { ok: false, pass: null, fail: null } : null;
  const ok = !fail && !isError;
  if (ok && !pass) return null; // "0 passed" is nothing to celebrate
  return { ok, pass, fail };
}

// "R:\Work\App\src\a.js" → "src\a.js" for an agent working in R:\Work\App; the user's folder → "~".
function tidyPaths(text, cwd, home) {
  let s = String(text || '');
  const cut = (dir, to) => {
    const d = String(dir || '').replace(/[\\/]+$/, '');
    if (d.length < 4) return;
    const parts = d.split(/[\\/]+/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    let head = parts.join('[\\\\/]+');
    if (/^[a-z]:$/i.test(parts[0])) head = `(?:${parts[0]}|/${parts[0][0]})[\\\\/]+` + parts.slice(1).join('[\\\\/]+');
    s = s.replace(new RegExp(`(?<![\\w\\\\/])${head}(?:([\\\\/]+)(?=[^\\s"'])|(?![\\w.-]))`, 'gi'), (m, sep) => (to ? to + (sep ? sep[0] : '') : sep ? '' : '.'));
  };
  cut(cwd, '');
  cut(home, '~');
  return s;
}

module.exports = { testResult, tidyPaths };
