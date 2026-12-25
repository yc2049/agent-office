'use strict';
// What a Mac's own tools say, read on any computer.
const test = require('node:test');
const assert = require('node:assert');
const { parsePs, parseLsof, familyOf, isInside, processes } = require('../lib/stop/posix');
const { macFree } = require('../lib/pc');

const PS = `    1     0 Mon Dec 21 08:00:01 2026     /sbin/launchd
  500     1 Wed Dec 23 09:15:30 2026     claude
  501   500 Wed Dec 23 09:16:00 2026     /bin/zsh
  502   501 Wed Dec 23 09:16:01 2026     /opt/homebrew/bin/node
  600     1 Sat Dec  5 10:00:00 2026     /Applications/My Apps/Codex.app/Contents/Resources/codex
`;

test('reads the process list', () => {
  const all = parsePs(PS);
  assert.equal(all.size, 5);
  assert.deepEqual(all.get(500), { pid: 500, parent: 1, began: new Date(2026, 11, 23, 9, 15, 30).getTime(), name: 'claude' });
  assert.equal(all.get(600).name, '/Applications/My Apps/Codex.app/Contents/Resources/codex');
  assert.equal(all.get(600).began, new Date(2026, 11, 5, 10).getTime(), 'a one-digit day has two spaces');
});

test('knows what a chat started, and whether this office is part of it', () => {
  const all = parsePs(PS);
  assert.deepEqual(familyOf(500, all), [501, 502]);
  assert.deepEqual(familyOf(600, all), []);
  assert.ok(isInside(502, 500, all));
  assert.ok(!isInside(600, 500, all));
});

test('reads who has a file open, and the free memory', () => {
  assert.deepEqual([...parseLsof('p500\nf12\np600\nf3\nf4\n')], [500, 600]);
  assert.equal(macFree('Mach Virtual Memory Statistics: (page size of 16384 bytes)\nPages free:                               10.\nPages active:                          999.\nPages inactive:                          20.\nPages speculative:                        3.\nPages purgeable:                          7.\n'), 40 * 16384);
  assert.equal(macFree('nonsense'), 0);
});

test('finds itself in the real process list', { skip: process.platform === 'win32' }, async () => {
  const me = (await processes()).get(process.pid);
  assert.ok(me, 'this test is running');
  assert.ok(Math.abs(me.began - (Date.now() - process.uptime() * 1000)) < 5000, 'its start time is right');
});
