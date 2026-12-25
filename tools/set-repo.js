'use strict';
// Writes this project's GitHub address into the installers and the README. Run it once, or after a rename:
//   node tools/set-repo.js your-name/agent-office
const fs = require('fs');
const path = require('path');

const repo = process.argv[2] || '', root = path.join(__dirname, '..');
if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) { console.error('For example: node tools/set-repo.js your-name/agent-office'); process.exit(1); }
const now = /repo="([^"]+)"/.exec(fs.readFileSync(path.join(root, 'install', 'install.sh'), 'utf8'))[1];
for (const f of ['README.md', 'install/install.sh', 'install/install.ps1']) {
  const file = path.join(root, f), text = fs.readFileSync(file, 'utf8');
  fs.writeFileSync(file, text.split(now).join(repo));
  console.log(`${f}: ${text.split(now).length - 1} times`);
}
