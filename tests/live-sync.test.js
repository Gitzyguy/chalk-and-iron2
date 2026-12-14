// 3.11.1: program changes reach a workout already in progress, keeping logged sets and today-only changes.
const {chromium, devices} = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const REPO = path.resolve(__dirname, '..');
const srv = http.createServer((q, s) => {
  const f = path.join(REPO, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); }
  s.writeHead(200, {'content-type': {'.html':'text/html', '.js':'text/javascript', '.json':'application/json'}[path.extname(f)] || 'application/octet-stream'}); fs.createReadStream(f).pipe(s);
});
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
(async () => {
  await new Promise(r => srv.listen(8809, r));
  const b = await chromium.launch(), c = await b.newContext({...devices['Pixel 7'], deviceScaleFactor: 1, serviceWorkers: 'block'});
  const p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8809/'); await p.waitForTimeout(600);
  await p.click('text=Start a basic 5/3/1 program'); await p.waitForTimeout(300);
  await p.evaluate(() => {
    const s = CI.state, pr = installTemplate(MY_PROGRAMS.find(t => t.id === 'my_planb'));
    tmLifts(pr).forEach(m => { pr.tm[m] = 200; }); s.active = pr.id; s.pos[pr.id] = {week: 0, day: 2, cycle: 1};
    s.settings.focus = false; s.settings.askBackup = false; s.live = null; save(true); render();
  });
  await p.click('nav >> text=Workout'); await p.waitForTimeout(300);
  const names = () => p.evaluate(() => L.ex.map(e => exName(e.ex) + (e.kind === 'fsl' ? ' FSL' : '')).join('|'));
  ok(await names() === 'Bench Press|Cable Fly|Rear Delt DB Raise|Skull Crushers|Dips', 'Chest day before: ' + await names());
  // log the bench sets, remove Dips for today only
  await p.evaluate(() => { const e = L.ex[0]; e.sets.forEach(x => { x.done = true; x.w = x.tw; x.r = x.amrap ? 8 : x.tr; }); L.ex.splice(4, 1); touchLive(true); render(); });
  // add First Set Last on this day, replacing Cable Fly
  await p.click('nav >> text=Program'); await p.waitForTimeout(300);
  await p.click('[data-act=fsl]'); await p.waitForTimeout(300);
  await p.selectOption('[data-fday="2"]', {index: 1}); await p.waitForTimeout(150);
  await p.click('#fslGo'); await p.waitForTimeout(300);
  await p.click('nav >> text=Workout'); await p.waitForTimeout(300);
  ok(await names() === 'Bench Press|Bench Press FSL|Rear Delt DB Raise|Skull Crushers', 'in-progress workout picks up FSL, drops Cable Fly, keeps Dips removed: ' + await names());
  const bench = await p.evaluate(() => L.ex[0].sets.filter(x => x.done).map(x => x.w + 'x' + x.r).join(' '));
  ok(/x8$/.test(bench) && bench.split(' ').length >= 3, 'logged bench sets kept (' + bench + ')');
  const fsl = await p.evaluate(() => L.ex[1].sets.map(x => x.tw).join(','));
  ok(fsl === '130,130,130', 'FSL 3x5 at 65% of 200 (' + fsl + ')');
  ok(await p.$$eval('.exname', xs => xs.some(x => /Bench Press/.test(x.textContent))), 'workout screen renders');
  // taking FSL off again brings Cable Fly back, logged work untouched
  await p.click('nav >> text=Program'); await p.waitForTimeout(300);
  await p.click('[data-act=fsl]'); await p.waitForTimeout(300);
  await p.selectOption('[data-fday="2"]', 'off'); await p.waitForTimeout(150);
  await p.click('#fslGo'); await p.waitForTimeout(300);
  ok(await names() === 'Bench Press|Cable Fly|Rear Delt DB Raise|Skull Crushers', 'removing FSL restores Cable Fly in the live workout: ' + await names());
  // a workout started on an older version (no plan saved) with FSL added to the program back then:
  // opening it catches up. Shoulders day, OHP logged, Arnold Press replaced by FSL.
  await p.evaluate(() => {
    const s = CI.state, pr = prog(); s.pos[pr.id] = {week: 0, day: 0, cycle: 1}; s.live = null; L = null; render();
    const lv = buildLive(); lv.ex[0].sets.forEach(x => { x.done = true; x.w = x.tw; x.r = x.tr; }); delete lv.plan; lv.started = Date.now(); s.live = lv; L = lv;
    const d = pr.days[0], ri = d.items.findIndex(i => exName(i.ex) === 'Arnold Press');
    d.fslSwap = {it: d.items[ri], ii: ri}; d.items.splice(ri, 1); d.items.unshift({ex: d.main, sets: 3, min: 5, max: 5, type: 'fsl'});
    save(true);
  });
  await p.waitForTimeout(500);   // storage writes are async
  await p.reload(); await p.waitForTimeout(700);
  await p.click('nav >> text=Workout'); await p.waitForTimeout(400);
  ok(await names() === 'Overhead Press|Overhead Press FSL|Cable Lateral Raise|Incline DB Curl|Overhead Tricep Extension (Rope)', 'older workout catches up on open: ' + await names());
  ok(await p.evaluate(() => L.ex[0].sets.every(x => x.done)), 'logged press sets kept');
  ok(await p.evaluate(() => !!CI.state.live.plan), 'plan now saved');
  ok(!errs.length, 'no page errors ' + errs.join('; '));
  await b.close(); srv.close(); process.exit(fails ? 1 : 0);
})();
