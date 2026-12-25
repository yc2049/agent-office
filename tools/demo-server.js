'use strict';
// Demo office: fake agents writing fake logs, served like the real thing.
//   node tools/demo-server.js [--port 4528] [--leads 14] [--helpers 4]
const path = require('path');
const os = require('os');

const has = (n) => process.argv.includes(n);
if (!has('--root')) process.argv.push('--root', path.join(os.tmpdir(), 'agent-office2-demo'));
if (!has('--port')) process.argv.push('--port', '4528');
if (!has('--leads')) process.argv.push('--leads', '14');
if (!has('--helpers')) process.argv.push('--helpers', '4');
if (!has('--codex')) process.argv.push('--codex', '3');
process.env.AGENT_OFFICE2_CODEX_HOME = process.argv[process.argv.indexOf('--root') + 1] + '-codex';
process.env.AGENT_OFFICE2_DEMO = '1'; // firing a demo agent only pretends
require('./demo.js');
require('../server.js');
