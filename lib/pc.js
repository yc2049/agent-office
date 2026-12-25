'use strict';
// How busy this computer is, for the swarm window.

const os = require('os');
const { execFile } = require('child_process');

// How busy the processor was since the last time this was asked (0 to 1).
let cpuWas = null;
function cpuNow() { let idle = 0, all = 0; for (const c of os.cpus()) { idle += c.times.idle; for (const v of Object.values(c.times)) all += v; } return { idle, all }; }
function cpuLoad() {
  const now = cpuNow(), was = cpuWas || { idle: 0, all: 0 };
  cpuWas = now;
  return now.all > was.all ? Math.round((1 - (now.idle - was.idle) / (now.all - was.all)) * 100) / 100 : 0;
}

// Memory a Mac can hand out at once. It fills spare memory with files it can drop, so what
// os.freemem() calls free is close to nothing even when there is plenty.
function macFree(vmStat) {
  const page = Number((/page size of (\d+)/.exec(vmStat) || [])[1]);
  const pages = (name) => Number((new RegExp(`${name}:\\s+(\\d+)`).exec(vmStat) || [])[1]) || 0;
  return page ? page * (pages('Pages free') + pages('Pages inactive') + pages('Pages speculative') + pages('Pages purgeable')) : 0;
}
const freeMemory = () => new Promise((resolve) => {
  if (process.platform !== 'darwin') { resolve(os.freemem()); return; }
  execFile('/usr/bin/vm_stat', { timeout: 3000 }, (err, out) => resolve(Math.min(os.totalmem(), macFree(String(out || '')) || os.freemem())));
});

module.exports = { cpuLoad, freeMemory, macFree };
