// 3.15.0 Food mode (?food): only Eating out and Cook at home, own targets, own home-screen name; the full app links to it.
const {chromium, devices} = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const REPO = path.resolve(__dirname, '..');
const srv = http.createServer((q, s) => {
  const f = path.join(REPO, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); }
  s.writeHead(200, {'content-type': {'.html':'text/html', '.js':'text/javascript', '.json':'application/json', '.webmanifest':'application/manifest+json'}[path.extname(f)] || 'application/octet-stream'}); fs.createReadStream(f).pipe(s);
});
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
(async () => {
  await new Promise(r => srv.listen(8817, r));
  const b = await chromium.launch(), c = await b.newContext({...devices['iPhone 13'], serviceWorkers: 'block'});
  const p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8817/?food'); await p.waitForTimeout(900);
  ok(await p.title() === 'C&I Food', 'home-screen title is C&I Food');
  ok((await p.$eval('meta[name=apple-mobile-web-app-title]', e => e.content)) === 'C&I Food', 'iPhone icon name is C&I Food');
  ok((await p.$eval('link[rel=manifest]', e => e.getAttribute('href'))) === 'food.webmanifest', 'uses the food manifest');
  ok(!(await p.isVisible('nav')), 'no workout tabs');
  const txt = await p.textContent('#app');
  ok(/Eating out/.test(txt) && /Cook at home/.test(txt) && !/Workout|5\/3\/1|Restore/.test(txt), 'shows only the food guide');
  await p.click('[data-act=cookOpen]'); await p.waitForTimeout(500);
  const tile = await p.$eval('#cookRes .eatItem .eatTile.p .s2', e => e.textContent);
  ok(tile === '', 'before targets, tiles show no share of a target ("' + tile + '")');
  await p.click('.sheet [data-act=close]'); await p.waitForTimeout(400);
  ok(!(await p.isVisible('#food_kcal')), 'targets are tucked away (collapsed) by default');
  ok(/Lean picks with full macros/.test(await p.textContent('#app')), 'no nagging to set targets');
  await p.click('details summary');
  await p.fill('#food_kcal', '1800'); await p.fill('#food_p', '130'); await p.fill('#food_f', '60');
  await p.click('[data-act=foodSave]'); await p.waitForTimeout(500);
  await p.reload(); await p.waitForTimeout(900);
  ok((await p.inputValue('#food_p')) === '130', 'targets kept after reload');
  ok(/Your day: 1,800 kcal/.test(await p.textContent('#app')), 'Eating out bar uses her calories');
  await p.click('[data-act=eatOpen]'); await p.waitForTimeout(600);
  const t2 = await p.$eval('#eatRes .eatItem .eatTile.p .s2', e => e.textContent);
  ok(/of 130 g/.test(t2), 'Eating out tiles use her 130 g protein (' + t2 + ')');
  await p.click('.sheet [data-act=close]'); await p.waitForTimeout(400);
  await p.click('[data-act=cookOpen]'); await p.waitForTimeout(500);
  ok(/of 130 g/.test(await p.$eval('#cookRes .eatItem .eatTile.p .s2', e => e.textContent)), 'Cook at home tiles use her targets');
  await p.click('.sheet [data-act=close]'); await p.waitForTimeout(300);
  await p.click('[data-act=eatOpen]'); await p.waitForTimeout(600);
  const best = await p.$$eval('#eatRes .eatList', ls => [...ls[0].querySelectorAll('.eatItem')].map(e => ({r: e.querySelector('.eatRest') ? e.querySelector('.eatRest').textContent : '', k: +((e.querySelector('.eatTile .v') || {}).textContent || '0').replace(/[^0-9]/g, '')})));
  ok(best.length >= 5 && new Set(best.map(x => x.r)).size === best.length, 'Recommended best meals: one per place (' + best.slice(0, 4).map(x => x.r).join(', ') + ')');
  ok(best.slice(0, 3).every(x => x.k >= 300), 'top recommended meals are real meal sizes (' + best.slice(0, 3).map(x => x.k).join(', ') + ' kcal)');
  ok(await p.isVisible('[data-eat=sort][data-v=rec].on'), 'Recommended is the default order');
  await p.click('.sheet [data-act=close]'); await p.waitForTimeout(300);
  const st = await p.evaluate(() => CI.state);
  ok(!st.sessions.length && !Object.keys(st.programs).length, 'no workout data created on her phone');
  // the full app links to it
  const p2 = await c.newPage(); await p2.goto('http://localhost:8817/'); await p2.waitForTimeout(800);
  await p2.click('nav >> text=Body'); await p2.waitForTimeout(800);
  ok(await p2.isVisible('[data-act=foodShare]'), 'full app has Share Eating out and Cook at home');
  ok(/Training|Rest/.test(await p2.textContent('.eatBar')), 'full app still uses your own training-day targets');
  ok((await p2.$$('link[rel=manifest]')).length === 1 && (await p2.$eval('link[rel=manifest]', e => e.getAttribute('href'))) === 'manifest.webmanifest', 'full app has exactly one manifest, its own');
  ok((await p.$$('link[rel=manifest]')).length === 1, 'Food mode has exactly one manifest');
  // a home-screen Food icon remembers its mode even if it is started without ?food
  const c3 = await b.newContext({...devices['iPhone 13'], serviceWorkers: 'block'});
  await c3.addInitScript(() => Object.defineProperty(navigator, 'standalone', {get: () => true}));
  const p3 = await c3.newPage(); p3.on('pageerror', e => errs.push(e.message));
  await p3.goto('http://localhost:8817/?food'); await p3.waitForTimeout(700);
  await p3.goto('http://localhost:8817/'); await p3.waitForTimeout(1200);
  ok(/[?]food/.test(p3.url()) && !(await p3.isVisible('nav')), 'Food icon started without ?food still opens Food mode (' + p3.url() + ')');
  const p4 = await c.newPage(); await p4.goto('http://localhost:8817/'); await p4.waitForTimeout(800);
  ok(!/food/.test(p4.url()) && await p4.isVisible('nav'), 'the full app in Safari is not affected');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); srv.close();
  if (fails) { console.log(fails + ' failed'); process.exit(1); }
})();
