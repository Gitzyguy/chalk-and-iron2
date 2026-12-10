// Data safety: log a real workout, back up from Settings, erase everything, restore the file, and get the same data back.
// Also: a merge restore into a phone that already has data adds only what is missing.
const {chromium, devices} = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const REPO = path.resolve(__dirname, '..');
const srv = http.createServer((q, s) => {
  const f = path.join(REPO, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); }
  s.writeHead(200, {'content-type': {'.html':'text/html', '.js':'text/javascript', '.json':'application/json'}[path.extname(f)] || 'application/octet-stream'}); fs.createReadStream(f).pipe(s);
});
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
(async () => {
  await new Promise(r => srv.listen(8809, r));
  const b = await chromium.launch(), c = await b.newContext({...devices['Pixel 7'], serviceWorkers: 'block', acceptDownloads: true});
  const p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8809/'); await p.waitForTimeout(600);
  await p.click('text=Start a basic 5/3/1 program'); await p.waitForTimeout(300);
  for (const i of await p.$$('input[data-in=tm]')) await i.fill('200');
  await p.evaluate(() => { CI.state.settings.askBackup = false; CI.state.settings.focus = false; CI.state.body.weights.push({d: '2026-12-01', lb: 204.2}); save(true); });
  // log a real workout through the screen
  await p.click('nav >> text=Workout'); await p.waitForTimeout(300);
  for (let k = 0; k < 3; k++) await p.click('[data-act=check] >> nth=' + k);
  await p.click('[data-act=finish]'); await p.waitForTimeout(150); await p.click('[data-act=saveWorkout]'); await p.waitForTimeout(500);
  const key = () => p.evaluate(() => JSON.stringify({s: CI.state.sessions, pr: CI.state.programs, ex: CI.state.exercises, pos: CI.state.pos, w: CI.state.body.weights, tm: CI.state.programs[CI.state.active].tm}));
  const before = await key();
  ok(await p.evaluate(() => CI.state.sessions.length === 1 && CI.state.sessions[0].ex[0].sets.length === 3), 'a workout with 3 sets is logged');
  // back up from Settings (headless Chrome cannot share, so it downloads)
  await p.click('nav >> text=Settings'); await p.waitForTimeout(300);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('.grid2 [data-act=backup]')]);
  const file = path.join(os.tmpdir(), 'ci-backup-test.json'); await dl.saveAs(file);
  const j = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok(j.app === 'chalk-and-iron' && j.sessions.length === 1 && j.body.weights.length === 1, 'backup file has the workout and the weigh-in');
  ok(await p.evaluate(() => CI.state.settings.lastBackup > 0 && CI.state.dirtySinceBackup === 0), 'backup clears the not-backed-up count');
  // erase everything, then restore
  await p.click('text=Erase all data on this phone'); await p.waitForTimeout(500);
  ok(await p.evaluate(() => CI.state.sessions.length === 0), 'erase leaves no workouts');
  const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('[data-act=restorePick] >> nth=0')]);
  await fc.setFiles(file); await p.waitForTimeout(800);
  ok(await key() === before, 'restore brings back exactly the same workouts, programs, exercises, position and weigh-ins');
  await p.reload(); await p.waitForTimeout(1000);
  ok(await key() === before, 'and it is still there after reloading the app');
  // merge into a phone with data: add one more workout here, restore the old file with Merge
  await p.evaluate(() => { const s = CI.state; s.sessions.unshift(Object.assign({}, s.sessions[0], {id: 'extra', date: Date.now() + 1000})); save(true); render(); });
  await p.click('nav >> text=Settings'); await p.waitForTimeout(300);
  const [fc2] = await Promise.all([p.waitForEvent('filechooser'), p.click('.grid2 [data-act=restorePick]')]);
  await fc2.setFiles(file); await p.waitForTimeout(500);
  await p.click('#imMerge'); await p.waitForTimeout(500);
  ok(await p.evaluate(() => CI.state.sessions.length === 2 && CI.state.sessions.some(s => s.id === 'extra')), 'merge keeps the newer workout and adds nothing twice');
  ok(!errs.length, 'no page errors ' + errs.join('; '));
  await b.close(); srv.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
