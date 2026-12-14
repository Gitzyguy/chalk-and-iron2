// 3.11.0: plateau check and milestones.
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
  const ids = await p.evaluate(() => {
    const s = CI.state, pr = s.programs[s.active], D = 864e5, now = Date.now();
    const id = n => pr.days.find(d => exName(d.main) === n).main;
    const bench = id('Bench Press'), squat = id('Squat'), dead = id('Deadlift'), ohp = id('Overhead Press');
    pr.tm[bench] = 215; pr.tm[squat] = 240; pr.tm[dead] = 300; pr.tm[ohp] = 100;
    const ses = [];
    const add = (ex, days, w, r, t) => ses.push({id: 's' + ses.length, date: now - days * D, program: '5/3/1', programId: s.active, day: 'x', week: 0, cycle: 1, ex: [{ex, sets: [{w: w * .8, r: 5, t: 5}, {w, r, t, amrap: true}]}]});
    // bench: flat around 245-248 e1RM, barely beating targets -> stalled, TM 215 = ~87%
    [[10, 205, 6, 3], [30, 195, 8, 5], [45, 215, 3, 1], [70, 200, 7, 3], [90, 190, 9, 5], [105, 210, 4, 1]].forEach(a => add(bench, ...a));
    // squat: climbing
    [[10, 260, 6, 3], [30, 250, 8, 5], [70, 230, 6, 3], [90, 220, 8, 5]].forEach(a => add(squat, ...a));
    // deadlift: missed targets -> reset
    [[10, 285, 2, 3], [30, 270, 4, 5], [70, 270, 5, 3], [90, 255, 8, 5]].forEach(a => add(dead, ...a));
    s.sessions = ses.sort((a, b) => b.date - a.date);
    s.settings.focus = false; s.settings.askBackup = false; s.live = null; save(true); render();
    return {bench, squat, dead, ohp};
  });
  const rep = await p.evaluate(() => Object.fromEntries(plateauReport(prog()).map(r => [r.name, r.verdict])));
  console.log('  verdicts:', JSON.stringify(rep));
  ok(rep['Bench Press'] === 'stall', 'bench is stalled');
  ok(rep['Squat'] === 'up', 'squat is climbing');
  ok(rep['Deadlift'] === 'reset', 'deadlift needs a reset');
  ok(rep['Overhead Press'] === 'few', 'press has no data');
  await p.click('nav >> text=Workout'); await p.waitForTimeout(300);
  const ban = await p.$eval('[data-act=plateau]', e => e.innerText);
  ok(/Deadlift and Bench Press need a change/.test(ban), 'Workout banner names the lifts (' + ban.trim() + ')');
  await p.click('[data-act=plateau]'); await p.waitForTimeout(400);
  const txt = await p.$eval('.sheet-bg:last-child', e => e.innerText);
  ok(/First Set Last 5x5/.test(txt) && /twice a week/.test(txt), 'suggests FSL and twice a week for bench');
  await p.screenshot({path: SP + '/s310_plateau.png', fullPage: true});
  const dlBtn = await p.$(`[data-act=plSetTm][data-ex="${ids.dead}"]`);
  ok(!!dlBtn, 'offers a deadlift TM reset button');
  await dlBtn.click(); await p.waitForTimeout(300);
  ok(await p.evaluate(d => prog().tm[d], ids.dead) === 260, "deadlift TM reset to 85% of the 306 e1RM (270x4) -> 260");
  // First Set Last on Plan B v2: swap mode removes one accessory per day, remove brings it back
  await p.evaluate(() => { document.querySelectorAll('.sheet-bg').forEach(x => x.remove()); const t = MY_PROGRAMS.find(t => t.id === 'my_planb'), pr = installTemplate(t); const s = CI.state; Object.assign(pr.tm, prog().tm); s.active = pr.id; save(true); render(); });
  await p.click('nav >> text=Program'); await p.waitForTimeout(300);
  ok(/First Set Last: off/.test(await p.$eval('[data-act=fsl]', e => e.innerText)), 'Program screen shows First Set Last off');
  // one day only: Chest & Shoulders, recommended swap
  await p.click('[data-act=fsl]'); await p.waitForTimeout(300);
  const dflt = await p.$$eval('[data-fday]', ss => ss.map(x => x.value));
  ok(dflt.every(v => v === 'none'), 'every day starts with no First Set Last');
  const benchOpts = await p.$eval('[data-fday="2"]', x => [...x.options].map(o => o.text));
  ok(benchOpts[1] === 'Add, replacing Cable Fly (recommended)', 'recommended swap listed first (' + benchOpts[1] + ')');
  await p.selectOption('[data-fday="2"]', {index: 1}); await p.waitForTimeout(150);
  await p.click('[data-fn="3"]'); await p.waitForTimeout(100);
  ok(await p.$eval('[data-fday="2"]', x => x.value) !== 'none', 'choice survives changing sets');
  await p.screenshot({path: SP + '/s310_fsl.png'});
  await p.click('#fslGo'); await p.waitForTimeout(300);
  const one = await p.evaluate(() => prog().days.map(d => d.items.map(i => exName(i.ex) + (i.type === 'fsl' ? ' FSL' + i.sets : '')).join('|')));
  ok(one[2] === 'Bench Press FSL3|Rear Delt DB Raise|Skull Crushers|Dips' && !one[0].includes('FSL') && !one[1].includes('FSL') && !one[3].includes('FSL'), 'only the chosen day changed (' + one[2] + ')');
  ok(/on for 1 of 4 days/.test(await p.$eval('[data-act=fsl]', e => e.innerText)), 'Program screen shows 1 of 4 days');
  // every day, recommended
  await p.click('[data-act=fsl]'); await p.waitForTimeout(300);
  await p.click('#fslAll'); await p.waitForTimeout(150);
  await p.click('#fslGo'); await p.waitForTimeout(300);
  const after = await p.evaluate(() => prog().days.map(d => d.items.map(i => exName(i.ex) + (i.type === 'fsl' ? ' FSL' + i.sets : '')).join('|')));
  ok(after.every(d => / FSL3$/.test(d.split('|')[0])), 'FSL 3x5 first on every day');
  ok(!after[0].includes('Arnold Press') && !after[1].includes('Cable Pull-Through') && !after[2].includes('Cable Fly') && !after[3].includes('Bulgarian') && after[1].includes('Cable Row'), 'recommended accessories removed (' + after[1] + ')');
  // remove from all days: accessories come back in place
  await p.click('[data-act=fsl]'); await p.waitForTimeout(300);
  for (const di of [0, 1, 2, 3]) { await p.selectOption(`[data-fday="${di}"]`, 'off'); await p.waitForTimeout(100); }
  await p.click('#fslGo'); await p.waitForTimeout(300);
  const back = await p.evaluate(() => prog().days.map(d => d.items.map(i => exName(i.ex)).join('|')));
  ok(back[0].startsWith('Arnold Press') && back[1] === 'Cable Row|Chinups|Cable Pull-Through|Ab Wheel' && back[2] === 'Cable Fly|Rear Delt DB Raise|Skull Crushers|Dips' && !back.join().includes('FSL'), 'removing restores the accessories in place');

  // milestones
  const ms = await p.evaluate(b => {
    const r = [];
    const e = {ex: b}, mk = w => ({w, r: 1, t: 1, done: true});
    r.push(newMilestone(e, mk(220)), newMilestone(e, mk(225)), newMilestone(e, mk(275)));
    return r;
  }, ids.bench);
  ok(ms[0] === null && ms[1] === 225 && ms[2] === 275, 'milestone fires only past the heaviest so far (215): ' + JSON.stringify(ms));
  await p.evaluate(b => openExercise(b), ids.bench); await p.waitForTimeout(400);
  const row = await p.$eval('.sheet-bg:last-child', e => e.innerText);
  ok(/Milestones/.test(row) && /✓ 185/.test(row) && /next 225 \(2 plates\), 10 lb to go/.test(row), 'history page lists milestones and the next one');
  await p.screenshot({path: SP + '/s310_ms.png'});
  // cycle review holds on a cut
  const rv = await p.evaluate(b => {
    const pr = prog(), s = CI.state;
    s.sessions.unshift({id: 'cyc', date: Date.now(), program: '5/3/1', programId: pr.id, day: 'x', week: 2, cycle: 7, ex: [{ex: b, sets: [{w: 200, r: 3, t: 1, amrap: true}]}]});
    const was = pr.tm[b];
    s.body.phases = [{type: 'cut', start: '2026-10-01', pace: .005}]; tmReviewSheet(pr, 7);
    const cutV = +document.querySelector(`[data-tmnew="${b}"]`).value, txt = document.querySelector('.sheet-bg:last-child').innerText;
    closeSheet(); s.body.phases = [{type: 'maintain', start: '2026-10-01'}]; tmReviewSheet(pr, 7);
    const mV = +document.querySelector(`[data-tmnew="${b}"]`).value; closeSheet();
    return {was, cutV, mV, note: /You are in a cut/.test(txt)};
  }, ids.bench);
  ok(rv.cutV === rv.was && rv.note, 'cut: hitting target by less than 3 reps holds the TM');
  ok(rv.mV === rv.was + 5, 'maintain: cycle review still adds 5');
  // missed AMRAP: offered a 10% drop right after saving
  await p.evaluate(() => document.querySelectorAll('.sheet-bg').forEach(x => x.remove()));
  await p.evaluate(() => { const pr = prog(), s = CI.state; s.body.phases = []; s.pos[pr.id] = {week: 0, day: pr.days.findIndex(d => exName(d.main) === 'Bench Press'), cycle: 8}; s.live = null; s.settings.askBackup = false; save(true); render(); });
  await p.click('nav >> text=Workout'); await p.waitForTimeout(300);
  await p.evaluate(b => { const e = L.ex.find(x => x.ex === b); e.sets.forEach(x => { x.done = true; x.w = x.tw; x.r = x.amrap ? 3 : x.tr; }); L.started = Date.now(); save(true); }, ids.bench);
  const tmB = await p.evaluate(b => prog().tm[b], ids.bench);
  await p.evaluate(() => saveWorkout()); await p.waitForTimeout(800);
  ok(/Missed the target/.test(await p.$eval('.sheet-bg:last-child', e => e.innerText)), 'missed AMRAP opens the training max question');
  await p.click('#msLower'); await p.waitForTimeout(300);
  const tmA = await p.evaluate(b => prog().tm[b], ids.bench); ok(tmA <= Math.round(tmB * .9 / 5) * 5 && tmA >= 150, 'Lower drops it at least 10% (' + tmB + ' -> ' + tmA + ')');
  ok(!errs.length, 'no page errors ' + errs.join('; '));
  await b.close(); srv.close(); process.exit(fails ? 1 : 0);
})();
