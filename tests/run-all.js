#!/usr/bin/env node
/* Runs every tests/*.test.js in a headless browser and exits 1 if any fails.
   Needs Node and Playwright with Chromium (already installed in the cloud sessions this repo is worked on in).
   Usage: node tests/run-all.js */
'use strict';
const fs = require('fs'), path = require('path'), {spawnSync} = require('child_process');
const files = fs.readdirSync(__dirname).filter(f => f.endsWith('.test.js')).sort();
let failed = 0;
for (const f of files) {
  const r = spawnSync(process.execPath, [path.join(__dirname, f)], {encoding: 'utf8'});
  const out = (r.stdout || '') + (r.stderr || '');
  const bad = out.split('\n').filter(l => /^FAIL|Error/.test(l));
  console.log(`${r.status === 0 ? 'ok  ' : 'FAIL'} ${f}${bad.length ? '\n  ' + bad.join('\n  ') : ''}`);
  if (r.status !== 0) failed++;
}
console.log(failed ? `${failed} of ${files.length} test files failed` : `All ${files.length} test files passed`);
process.exit(failed ? 1 : 0);
