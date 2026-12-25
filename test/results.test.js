'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { testResult, tidyPaths } = require('../lib/logs/results');
const { AgentLog, classify } = require('../lib/logs/transcript');

test('test runs: passed, failed, or nothing to say', () => {
  const r = (t, e) => { const v = testResult(t, e); return v && [v.ok, v.pass, v.fail]; };
  assert.deepEqual(r('ℹ tests 38\nℹ pass 38\nℹ fail 0'), [true, 38, 0]);
  assert.deepEqual(r('# pass 5\n# fail 2'), [false, 5, 2]);
  assert.deepEqual(r('ℹ pass 5\nℹ fail 0\nℹ pass 23\nℹ fail 0'), [true, 28, 0], 'two runs in one command');
  assert.deepEqual(r('Test Suites: 1 failed, 2 passed, 3 total\nTests:       1 failed, 41 passed, 42 total', true), [false, 41, 1]);
  assert.deepEqual(r(' Test Files  3 passed (3)\n      Tests  12 passed (12)'), [true, 12, null]);
  assert.deepEqual(r('===== 7 passed, 1 warning in 0.32s ====='), [true, 7, null]);
  assert.deepEqual(r('  14 passing (2s)\n  1 failing'), [false, 14, 1]);
  assert.deepEqual(r('\u001b[32m  3 passed\u001b[39m (4.1s)'), [true, 3, null]);
  assert.deepEqual(r('src/a.ts(3,1): error TS2304', true), [false, null, null]);
  assert.equal(r("The user doesn't want to proceed with this tool use. The tool use was rejected.", true), null, 'never ran');
  assert.equal(r('Command timed out after 2m 0.0s\nError: it took too long', true), null);
  assert.equal(r('npm error Missing script: "test"', true), null);
  assert.equal(r('Exit code 1', true), null, 'no word about tests');
  assert.equal(r('Command running in background'), null);
  assert.equal(r('ℹ pass 0\nℹ fail 0'), null);
});

test('only a command that runs the tests counts as testing', () => {
  const c = (command) => classify('Bash', { command }) === 'testing';
  for (const s of ['jest', 'pytest -q', 'cd app && pytest tests/', 'CI=1 vitest run', 'python -m pytest', 'uv run pytest', './node_modules/.bin/jest --ci', 'npx jest', 'npm test', 'ls; mocha', 'go test ./...']) assert.ok(c(s), s);
  for (const s of ['grep jest package.json', 'pip install pytest', 'cat vitest.config.ts', 'ls tests', 'vitest.config.ts', 'echo hi > jest.log']) assert.ok(!c(s), s);
});

test('a log remembers its last test run, and how many tools it used today', () => {
  const L = new AgentLog(), now = Date.now(), old = now - 2 * 86400e3;
  const use = (id, command, ts) => L.feed({ type: 'assistant', timestamp: new Date(ts).toISOString(), message: { content: [{ type: 'tool_use', id, name: 'Bash', input: { command } }] } });
  const out = (id, content, ts) => L.feed({ type: 'user', timestamp: new Date(ts).toISOString(), message: { content: [{ type: 'tool_result', tool_use_id: id, content }] } });
  use('0', 'ls', old); out('0', '4 passed', old);
  assert.equal(L.tests, null, 'not a test command');
  use('1', 'npm test', now); out('1', '# pass 3\n# fail 0', now);
  assert.deepEqual([L.tests.ok, L.tests.pass, L.tests.ts > 0], [true, 3, true]);
  const v = L.tests.ver;
  use('2', 'npm test', now); out('2', '# pass 2\n# fail 1', now);
  assert.ok(!L.tests.ok && L.tests.ver > v);
  assert.equal(L.toolCount, 3);
  assert.equal(L.toolsOn(now), 2);
  assert.equal(L.toolsOn(old), 0, 'only the newest day is kept');
});

test('paths lose the folder the agent works in', () => {
  const cwd = 'R:\\My projects\\App', home = 'C:\\Users\\me';
  const t = (s) => tidyPaths(s, cwd, home);
  assert.equal(t('R:\\My projects\\App\\src\\a.js'), 'src\\a.js');
  assert.equal(t('cd "/r/My projects/App" && ls'), 'cd "." && ls');
  assert.equal(t('cat r:/my projects/app/src/a.js'), 'cat src/a.js');
  assert.equal(t('R:\\My projects\\App2\\x'), 'R:\\My projects\\App2\\x', 'a longer name is another folder');
  assert.equal(t('C:\\Users\\me\\notes.txt'), '~\\notes.txt');
  assert.equal(t('nothing here'), 'nothing here');
  assert.equal(tidyPaths('/a/b', '', ''), '/a/b');
});
