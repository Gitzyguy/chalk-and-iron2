// 3.19.0: phase alerts pop up when the app opens, stay as a banner, and say what they are waiting for.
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
  await new Promise(r => srv.listen(8831, r));
  const b = await chromium.launch(), c = await b.newContext({...devices['Pixel 7'], deviceScaleFactor: 1, serviceWorkers: 'block'});
  const p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  const load = async () => { await p.goto('http://localhost:8831/'); await p.waitForTimeout(700); };
  const pop = () => p.evaluate(() => { const x = document.querySelector('.sheet-bg h2'); return x ? x.innerText.toLowerCase() : ''; });
  await load(); await p.click('text=Start a basic 5/3/1 program'); await p.waitForTimeout(300);
  // phases: [type, weeks ago]; weight goes from a to b over the last 30 days
  const set = (phases, a, b, bf) => p.evaluate(([phases, a, b, bf]) => {
    const s = CI.state, t = dnum(todayStr());
    s.settings.askBackup = false; s.settings.phaseSeen = {}; s.sessions = []; s.live = null; s.body.bfManual = null;
    s.body.phases = phases.map(([type, w]) => ({type, start: dstr(t - w * 7), pace: type === 'cut' ? 0.005 : null}));
    s.body.weights = Array.from({length: 31}, (_, i) => ({d: dstr(t - 30 + i), lb: a + (b - a) * i / 30, ...(bf ? {bf} : {})}));
    save(true);
  }, [phases, a, b, bf]);
  const body = async () => { await p.click('nav >> text=Body'); await p.waitForTimeout(300); return p.evaluate(() => document.body.innerText); };

  await set([['cut', 5]], 200, 195, 22); await load();
  ok(await pop() === '', 'nothing pops up while the cut is on track');
  ok(/Next alert:.*when your trend reaches 1\d\d lb/s.test(await body()), 'Body tab says what it is waiting for');
  await set([['cut', 5]], 200, 195, null); await load();
  ok(/Without it the app cannot tell when you reach your abs range/.test(await body()), 'says when body fat % is missing');

  await set([['cut', 20], ['cut', 2]], 200, 195, 22); await load();
  ok(/^20 weeks of cutting/.test(await pop()), 'changing the pace does not restart the 12 week clock (' + await pop() + ')');
  await p.click('.sheet-bg [data-act=close]'); await p.waitForTimeout(400);
  ok(await p.$('.banner[data-act=phaseAlert]') !== null, 'stays as a banner on the Workout screen');
  await load(); ok(await pop() === '', 'does not pop up again the next time the app opens');
  await p.evaluate(() => { const s = CI.state.settings.phaseSeen; for (const k in s) s[k] = todayStr(); save(true); }); await load();
  ok(/weeks of cutting/.test(await pop()), 'comes back after 2 weeks');
  await p.click('#paDone'); await p.waitForTimeout(400);
  ok(await p.$('.banner[data-act=phaseAlert]') === null, 'Got it removes the banner'); await load(); ok(await pop() === '', 'and it stays gone');

  await set([['cut', 9]], 178, 172, 14); await load();
  ok(/you reached your abs range/.test(await pop()), 'abs range reached');
  await p.click('#paGo'); await p.waitForTimeout(500);
  ok(await p.evaluate(() => document.querySelector('.sheet-bg .chip.on').innerText.toLowerCase()) === 'maintain', 'the button opens the phase sheet on Maintain');

  await set([['maintain', 5]], 190, 190, 20); await load(); ok(/5 weeks of holding/.test(await pop()), 'maintain ends after 4 weeks');
  await set([['gain', 6]], 190, 192, 19); await load(); ok(/time to end the gaining phase/.test(await pop()), 'gain ends 3 points over the goal');
  await set([['cut', 6]], 190, 190, 20); await load(); ok(/your cut has stalled/.test(await pop()), 'stalled cut');

  await set([['cut', 13]], 200, 195, 22); await p.evaluate(() => { CI.state.live = null; render(); L.started = Date.now(); CI.state.live = L; save(true); }); await load();
  ok(await pop() === '', 'never pops up during a workout');
  const old = await p.evaluate(() => normalize({settings: {}, body: {}}).settings.phaseSeen);
  ok(JSON.stringify(old) === '{}', 'data from an older version opens');
  await set([['cut', 9]], 178, 172, null); await p.evaluate(() => { CI.state.body.weights.pop(); save(true); }); await load();
  await p.click('nav >> text=Body'); await p.waitForTimeout(300);
  await p.fill('#bwLb', '171'); await p.fill('#bwBf', '12'); await p.click('[data-act=bwSave]'); await p.waitForTimeout(500);
  ok(/you reached your abs range/.test(await pop()), 'pops up right after the weigh-in that gets you there');
  await p.screenshot({path: require('os').tmpdir() + '/s319_alert.png'});
  // phases on the Body tab can be edited and deleted
  const ph = () => p.evaluate(() => CI.state.body.phases.map(x => x.type + ' ' + (dnum(todayStr()) - dnum(x.start)) / 7).join(', '));
  const ago13 = () => p.evaluate(() => dstr(dnum(todayStr()) - 13 * 7));
  await set([['cut', 10], ['cut', 4]], 200, 195, 22); await load(); await body();
  await p.click('[data-act=phaseEdit][data-i="0"]'); await p.waitForTimeout(300);
  await p.fill('#phStart', await ago13()); await p.click('#phGo'); await p.waitForTimeout(400);
  ok(await ph() === 'cut 13, cut 4', 'editing the older phase moves its start and keeps the newer one (' + await ph() + ')');
  ok(/cut · week 14/i.test(await body()), 'the week count follows the new start');
  await p.click('[data-act=phaseEdit][data-i="1"]'); await p.waitForTimeout(300);
  await p.fill('#phStart', await ago13()); await p.click('#phGo'); await p.waitForTimeout(300);
  ok(await ph() === 'cut 13, cut 4', 'two phases cannot start on the same day');
  await p.click('.sheet-bg [data-act=close]'); await p.waitForTimeout(400);
  await (await p.$('[data-act=phaseDel]')).scrollIntoViewIfNeeded(); await p.screenshot({path: require('os').tmpdir() + '/s319_phases.png'});
  await p.click('[data-act=phaseDel][data-i="1"]'); await p.waitForTimeout(300);
  ok(await ph() === 'cut 13', 'a phase can be deleted');
  await load(); ok(await ph() === 'cut 13' && /^13 weeks of cutting/.test(await pop()), 'it stays deleted, and the 12 week alert pops up');
  await p.click('#paDone'); await p.waitForTimeout(400); await body();
  await p.click('[data-act=phaseDel][data-i="0"]'); await p.waitForTimeout(300);
  ok(await ph() === '' && await p.$('[data-act=phaseSet]') !== null, 'with every phase deleted you can still set one');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); srv.close(); process.exit(fails ? 1 : 0);
})();
