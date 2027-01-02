// 3.19.1: the pace card shows the whole phase next to the last 3 weeks, and only flags a gap that scale swings do not explain.
const {chromium, devices} = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const REPO = path.resolve(__dirname, '..');
const srv = http.createServer((q, s) => {
  const f = path.join(REPO, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); }
  s.writeHead(200, {'content-type': {'.html':'text/html', '.js':'text/javascript', '.json':'application/json'}[path.extname(f)] || 'application/octet-stream'}); fs.createReadStream(f).pipe(s);
});
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
// made-up scale swings, the same every run
const SW = [0.9, -0.4, 1.1, -1.2, 0.2, -0.8, 1.3, 0.1, -1.0, 0.6, -0.2, 0.8, -1.3, 0.4, -0.6, 1.0, -0.9, 0.3, 0.7, -0.7, -0.1];
(async () => {
  await new Promise(r => srv.listen(8833, r));
  const b = await chromium.launch(), c = await b.newContext({...devices['Pixel 7'], deviceScaleFactor: 1, serviceWorkers: 'block'});
  const p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8833/'); await p.waitForTimeout(700); await p.click('text=Start a basic 5/3/1 program'); await p.waitForTimeout(300);
  // perWeek lb over `days` days, in a phase that began `weeks` ago
  const card = async (type, weeks, perWeek, days, swing = 1) => {
    await p.evaluate(([type, weeks, perWeek, days, swing, SW]) => {
      const s = CI.state, t = dnum(todayStr());
      s.settings.askBackup = false; s.sessions = []; s.live = null; s.body.bfManual = null; s.settings.phaseSeen = {};
      s.body.phases = [{type, start: dstr(t - weeks * 7), pace: type === 'cut' ? 0.005 : null}];
      s.body.weights = Array.from({length: days}, (_, i) => ({d: dstr(t - days + 1 + i), lb: 215 + perWeek * (i - days) / 7 + swing * SW[i % SW.length]}));
      save(true); render();
    }, [type, weeks, perWeek, days, swing, SW]);
    await p.click('nav >> text=Workout'); await p.click('nav >> text=Body'); await p.waitForTimeout(200);
    return p.evaluate(() => { const x = [...document.querySelectorAll('.card')].find(x => /lb trend/i.test(x.innerText)); return {tag: ((x.querySelector('.tag') || {}).innerText || '').toLowerCase(), text: x.innerText}; });
  };
  let r = await card('cut', 5, -0.9, 60);
  ok(r.tag === 'on pace', 'on plan: on pace (' + r.tag + ')');
  ok(/Last 3 weeks: -[\d.]+ lb\/week/.test(r.text) && /Since \w+ \d+: -[\d.]+ lb\/week/.test(r.text), 'shows the 3 weeks and the whole phase');
  r = await card('cut', 3, -0.2, 21, 1.5);
  ok(r.tag === 'too close to call' && /Change nothing yet/.test(r.text), 'a small gap with big swings is not flagged (' + r.tag + ')');
  ok(!/Since/.test(r.text), 'no whole phase average in the first 4 weeks');
  r = await card('cut', 10, -0.45, 70); ok(r.tag === 'too slow' && /Trim about 150/.test(r.text), 'a small gap that lasts is flagged (' + r.tag + ')');
  r = await card('cut', 8, 0, 50); ok(r.tag === 'too slow', 'a stall is flagged (' + r.tag + ')');
  r = await card('cut', 8, -3, 50); ok(r.tag === 'too fast', 'losing 3 lb a week is flagged (' + r.tag + ')');
  r = await card('gain', 8, 1.2, 50); ok(r.tag === 'too fast' && /Gaining faster/.test(r.text), 'gaining fast says too fast, not too slow (' + r.tag + ')');
  r = await card('gain', 8, -1, 50); ok(r.tag === 'too slow', 'a gain that is not gaining says too slow (' + r.tag + ')');
  r = await card('maintain', 8, 1.5, 50); ok(r.tag === 'creeping up', 'holding but going up (' + r.tag + ')');
  r = await card('cut', 1, -1, 3); ok(true, 'three weigh-ins do not break the card') ;
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); srv.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL ' + e.message); process.exit(1); });
