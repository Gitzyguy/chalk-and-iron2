// 3.12.0 Eating out: style and meal-time chips filter Places and Top picks; a guide without Style/Meals is guessed from Type.
const {chromium, devices} = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const REPO = path.resolve(__dirname, '..');
const real = JSON.parse(fs.readFileSync(path.join(REPO, 'eatout.json'), 'utf8'));
/* Serve the real guide, or a copy where the first three places carry explicit Style and Meals. */
let guide = real;
const srv = http.createServer((q, s) => {
  const u = decodeURIComponent(q.url.split('?')[0]);
  if (u === '/eatout.json') { s.writeHead(200, {'content-type': 'application/json'}); return s.end(JSON.stringify(guide)); }
  const f = path.join(REPO, u.replace(/\/$/, '/index.html'));
  if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); }
  s.writeHead(200, {'content-type': {'.html':'text/html', '.js':'text/javascript', '.json':'application/json'}[path.extname(f)] || 'application/octet-stream'}); fs.createReadStream(f).pipe(s);
});
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
const styleOf = r => ['Quick eats', 'Fast casual', 'Sit-down', 'Coffee & smoothies'].includes(r.style) ? r.style : (r.type === 'Fast food' ? 'Quick eats' : 'Fast casual');
const whenOf = r => (r.when && r.when.length) ? r.when : ['Lunch', 'Dinner'];
(async () => {
  await new Promise(r => srv.listen(8811, r));
  const b = await chromium.launch();
  for (const mode of ['as published', 'with Style and Meals']) {
    if (mode !== 'as published') {
      guide = JSON.parse(JSON.stringify(real));
      guide.restaurants.forEach((r, i) => { r.style = ['Sit-down', 'Coffee & smoothies', 'Quick eats', 'Fast casual'][i % 4]; r.when = i % 3 ? ['Lunch', 'Dinner'] : ['Breakfast', 'Lunch']; });
    }
    const c = await b.newContext({...devices['Pixel 7'], deviceScaleFactor: 1, serviceWorkers: 'block'});
    const p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
    await p.goto('http://localhost:8811/'); await p.waitForTimeout(600);
    await p.click('nav >> text=Body'); await p.waitForTimeout(800);
    await p.click('[data-act=eatOpen]'); await p.waitForTimeout(500);
    const placeNames = () => p.$$eval('#eatRes [data-eat=rest]', x => x.map(e => e.dataset.v));
    ok((await placeNames()).length === guide.restaurants.length, `${mode}: Any style and Any time list every place (${guide.restaurants.length})`);
    for (const st of ['Quick eats', 'Sit-down', 'Coffee & smoothies']) {
      await p.click(`[data-eat=style][data-v="${st}"]`); await p.waitForTimeout(200);
      const want = guide.restaurants.filter(r => styleOf(r) === st).map(r => r.name).sort(), got = (await placeNames()).sort();
      ok(JSON.stringify(got) === JSON.stringify(want), `${mode}: ${st} lists exactly its ${want.length} places`);
    }
    await p.click('[data-eat=style][data-v="all"]'); await p.click('[data-eat=when][data-v="Breakfast"]'); await p.waitForTimeout(200);
    const wantB = guide.restaurants.filter(r => whenOf(r).includes('Breakfast')).map(r => r.name).sort();
    ok(JSON.stringify((await placeNames()).sort()) === JSON.stringify(wantB), `${mode}: Breakfast lists exactly its ${wantB.length} places`);
    const picks = await p.$$eval('#eatRes .eatItem .eatRest', x => x.map(e => e.textContent));
    ok(picks.every(n => wantB.includes(n)), `${mode}: Top picks under Breakfast come only from breakfast places`);
    await p.click('[data-eat=when][data-v="all"]'); await p.waitForTimeout(200);
    const first = guide.restaurants[0];
    await p.click(`[data-eat=rest][data-v="${first.name.replace(/"/g, '\\"')}"]`); await p.waitForTimeout(300);
    const head = await p.$eval('#eatRes .small', e => e.textContent);
    ok(head.startsWith(styleOf(first) + ' · ' + whenOf(first).join(', ')), `${mode}: place page shows style and times (${head.slice(0, 40)})`);
    ok(!errs.length, `${mode}: no page errors ${errs.join(' | ')}`);
    await c.close();
  }
  await b.close(); srv.close();
  if (fails) { console.log(fails + ' failed'); process.exit(1); }
})();
