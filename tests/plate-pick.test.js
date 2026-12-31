// 3.17.0: tap a set's plates to choose another loading; later sets plan from it.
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
  await new Promise(r => srv.listen(8815, r));
  const b = await chromium.launch(), c = await b.newContext({...devices['Pixel 7'], deviceScaleFactor: 1, serviceWorkers: 'block'});
  const p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8815/'); await p.waitForTimeout(600);
  await p.click('text=Start a basic 5/3/1 program'); await p.waitForTimeout(300);
  // squat, training max 220, week 1: 145 / 165 / 185
  await p.evaluate(() => {
    const s = CI.state, pr = installTemplate(MY_PROGRAMS.find(t => t.id === 'my_planb'));
    s.active = pr.id; const di = pr.days.findIndex(d => exName(d.main) === 'Squat');
    pr.tm[pr.days[di].main] = 220; s.pos[pr.id] = {week: 0, day: di, cycle: 1}; s.settings.focus = false; s.settings.warmups = false; s.live = null; save(true); render();
  });
  await p.click('nav >> text=Workout'); await p.waitForTimeout(300);
  const plates = () => p.evaluate(() => plateChainAt(0).filter(Boolean).map(c => fmtW(c.total) + ': ' + plateFmt(c)));
  const before = await plates(); console.log('  auto:  ', before.join(' | '));
  await p.click('[data-row="0-0"] [data-act=platePick]'); await p.waitForTimeout(300);
  const opts = await p.$$eval('[data-plk]', bs => bs.map(b => b.innerText.replace(/\s+/g, ' ').trim()));
  console.log('  options for 145:', opts.join(' / '));
  ok(opts.some(o => /^45 · 5 \/side/.test(o)), '145 offers 45 · 5');
  await p.click('[data-plk="45,5"]'); await p.waitForTimeout(300);
  const after = await plates(); console.log('  picked:', after.join(' | '));
  ok(/^145: 45 · 5 \/side/.test(after[0]), 'first set now 45 · 5');
  ok(after.slice(1).every(x => / 45 · /.test(' ' + x.split(': ')[1])), 'later sets keep the 45 on');
  ok(await p.evaluate(() => CI.state.live && CI.state.live.ex[0].sets[0].pl === '45,5'), 'choice saved with the workout');
  ok(/45 · 5/.test(await p.textContent('[data-row="0-0"] .pt')), 'set row shows the picked plates');
  // back to automatic
  await p.click('[data-row="0-0"] [data-act=platePick]'); await p.waitForTimeout(300);
  await p.click('[data-plk=""]'); await p.waitForTimeout(300);
  ok((await plates()).join() === before.join(), 'back to automatic restores the plan');
  // automatic keeps a 45 on the bottom; picking the 35s instead is honored
  ok(before.every(x => / 45 · /.test(' ' + x.split(': ')[1])), 'automatic keeps a 45 on the bottom (' + before.join(' | ') + ')');
  await p.click('[data-row="0-0"] [data-act=platePick]'); await p.waitForTimeout(300);
  await p.click('[data-plk="35,10,5"]'); await p.waitForTimeout(300);
  const alt = await plates();
  ok(/^145: 35 · 10 · 5/.test(alt[0]), 'picked 35 · 10 · 5 sticks (' + alt.join(' | ') + ')');
  ok(!errs.length, 'no page errors ' + errs.join('; '));
  await b.close(); srv.close(); process.exit(fails ? 1 : 0);
})();
