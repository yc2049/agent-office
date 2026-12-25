'use strict';
// Fetches another version of three.js into public/vendor/three, with npm:
//   node tools/update-three.js 0.187.0
// Afterwards look at the office and run the checks: it is drawn with it.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execSync } = require('child_process');

const version = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(version || '')) { console.error('Which version? For example: node tools/update-three.js 0.187.0'); process.exit(1); }
const to = path.join(__dirname, '..', 'public', 'vendor', 'three');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-office2-three-'));
try {
  execSync(`npm install --ignore-scripts --no-save --prefix . three@${version}`, { cwd: tmp, stdio: 'inherit' });
  const from = path.join(tmp, 'node_modules', 'three');
  for (const [a, b] of [['build/three.module.js', 'three.module.js'], ['build/three.core.js', 'three.core.js'], ['LICENSE', 'LICENSE'], ['examples/jsm/controls/OrbitControls.js', 'addons/controls/OrbitControls.js'], ['examples/jsm/utils/BufferGeometryUtils.js', 'addons/utils/BufferGeometryUtils.js']]) {
    fs.mkdirSync(path.dirname(path.join(to, b)), { recursive: true });
    fs.copyFileSync(path.join(from, a), path.join(to, b));
  }
  console.log('three.js is now', version);
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
