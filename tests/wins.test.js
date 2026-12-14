// 3.10.0: PR tags and notes, "next time goes up" on accessories, more reps than last time, save note.
const {chromium, devices} = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const REPO = path.resolve(__dirname, '..'), SP = require('os').tmpdir();
const srv = http.createServer((q, s) => {
  const f = path.join(REPO, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); }
  s.writeHead(200, {'content-type': {'.html':'text/html', '.js':'text/javascript', '.json':'application/json'}[path.extname(f)] || 'application/octet-stream'}); fs.createReadStream(f).pipe(s);
});
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
(async () => {
  await new Promise(r => srv.listen(8807, r));
  const b = await chromium.launch(), c = await b.newContext({...devices['Pixel 7'], deviceScaleFactor: 1, serviceWorkers: 'block'});
  const p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8807/'); await p.waitForTimeout(600);
  await p.click('text=Start a basic 5/3/1 program'); await p.waitForTimeout(300);
  for (const i of await p.$$('input[data-in=tm]')) await i.fill('200');
  /* day 1 gets two accessories: rows 3 x 8-10 (last time 50 lb, 10/10/9) and curls 3 x 10-12 (last time 30 lb, 10/10/10) */
  await p.evaluate(() => {
    const s = CI.state, pr = s.programs[s.active], ids = Object.keys(s.exercises).filter(k => s.exercises[k].equip === 'dumbbell');
    const row = ids[0], curl = ids[1], D = 864e5, now = Date.now();
    s.exercises[row].inc = 5; s.exercises[curl].inc = 5;
    pr.days[0].items = [{ex:row, sets:3, min:8, max:10}, {ex:curl, sets:3, min:10, max:12}];
    // 7 and 21 days back: always last week and three weeks back, so the streak is 2 whatever day the test runs
    s.sessions = [{id:'a', date:now - 7 * D, program:'5/3/1', programId:s.active, day:'Press', week:0, cycle:1, ex:[
      {ex:row, sets:[{w:50, r:10, t:10}, {w:50, r:10, t:10}, {w:50, r:9, t:10}]},
      {ex:curl, sets:[{w:30, r:10, t:12}, {w:30, r:10, t:12}, {w:30, r:10, t:12}]}]},
      {id:'b', date:now - 21 * D, program:'5/3/1', programId:s.active, day:'Press', week:0, cycle:1, ex:[{ex:row, sets:[{w:45, r:10, t:10}]}]}];
    s.settings.focus = false; s.settings.askBackup = false; s.settings.autoNext = false; s.pos[s.active] = {week:0, day:0, cycle:2}; s.live = null; save(true); render();
    window._ids = {row, curl};
  });
  await p.click('nav >> text=Workout'); await p.waitForTimeout(400);
  const toastTxt = () => p.$eval('#toast', t => t.classList.contains('show') ? t.textContent : '');
  const setReps = async (ei, si, r) => { await p.fill(`input[data-in=r][data-ei="${ei}"][data-si="${si}"]`, String(r)); await p.dispatchEvent(`input[data-in=r][data-ei="${ei}"][data-si="${si}"]`, 'change'); };
  const check = async (ei, si) => { await p.click(`button.chk[data-ei="${ei}"][data-si="${si}"]`); await p.waitForTimeout(150); };
  // rows: first set with 10 reps at 50 is no PR (did 10 at 50 before)
  const ei = await p.evaluate(id => [...document.querySelectorAll('.exname')].findIndex(b => b.dataset.ex === id), await p.evaluate(() => window._ids.row));
  ok(ei >= 0, 'rows card on the workout screen');
  await setReps(ei, 0, 10); await check(ei, 0);
  ok(!(await toastTxt()).includes('PR'), 'matching your best is not a PR');
  await setReps(ei, 1, 11); await check(ei, 1);
  let t = await toastTxt();
  ok(/Rep PR: 50 × 11 \(best was 10\)$/.test(t), 'rep PR note (' + t + ')');
  ok(await p.$eval(`[data-row="${ei}-1"]`, r => /PR/.test(r.querySelector('.tgt').textContent)), 'PR tag on the set');
  ok(await p.$eval(`[data-row="${ei}-0"]`, r => !/PR/.test(r.querySelector('.tgt').textContent)), 'no tag on the plain set');
  await setReps(ei, 2, 10); await check(ei, 2);
  t = await toastTxt();
  ok(/Every set hit 10\. Next time: 55 lb/.test(t), 'every set at the top: next time goes up (' + t.replace(/\n/g, ' / ') + ')');
  await p.screenshot({path: SP + '/s3100_up.png'});
  // curls: weight holds, more reps than last time
  const ci = await p.evaluate(id => [...document.querySelectorAll('.exname')].findIndex(b => b.dataset.ex === id), await p.evaluate(() => window._ids.curl));
  await setReps(ci, 0, 11); await check(ci, 0);
  await setReps(ci, 1, 10); await check(ci, 1);
  await setReps(ci, 2, 10); await check(ci, 2);
  t = await toastTxt();
  ok(/1 more rep than last time at 30 lb\. 12 on every set moves it up/.test(t), 'weight holds: more reps than last time (' + t.replace(/\n/g, ' / ') + ')');
  // uncheck and recheck does not break anything; the finish sheet counts PRs
  await p.click('[data-act=finish]'); await p.waitForTimeout(300);
  const sheet = await p.textContent('.sheet');
  ok(/2 PRs today/.test(sheet), 'finish sheet counts PRs (rows 11 and curls 11)');
  await p.click('[data-act=saveWorkout]'); await p.waitForTimeout(300);
  t = await toastTxt();
  ok(/Workout saved\.\n2 PRs · 2 weeks in a row/.test(t), 'save note: PRs and weeks in a row (' + t.replace(/\n/g, ' / ') + ')');
  // the switch turns the tags off
  await p.evaluate(() => { CI.state.settings.cheer = false; CI.state.sessions[0].ex[0].sets[0].r = 1; CI.state.pos[CI.state.active].day = 0; save(true); render(); document.getElementById('toast').classList.remove('show'); });
  await p.click('nav >> text=Workout'); await p.waitForTimeout(300);
  const ri = await p.evaluate(id => [...document.querySelectorAll('.exname')].findIndex(b => b.dataset.ex === id), await p.evaluate(() => window._ids.row));
  await setReps(ri, 0, 15); await check(ri, 0);
  ok(!(await toastTxt()).includes('PR') && !(await p.$eval(`[data-row="${ri}-0"]`, r => /PR/.test(r.textContent))), 'switch off: no PR note or tag');
  ok(!errs.length, 'no page errors ' + errs.join('; '));
  await b.close(); srv.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log('Error', e); process.exit(1); });
