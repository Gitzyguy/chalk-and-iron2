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
  ok(!(await p.isVisible('#food_kcal')), 'targets are tucked away by default');
  ok(/Lean picks with full macros/.test(await p.textContent('#app')), 'no nagging to set targets');
  ok(!(await p.isVisible('[data-act=foodExit]')), 'no full-app link on a phone without workout data');
  await p.click('[data-act=foodTargets]'); await p.waitForTimeout(300);
  await p.fill('#food_kcal', '1800'); await p.fill('#food_p', '130'); await p.fill('#food_f', '60');
  await p.click('[data-act=foodSave]'); await p.waitForTimeout(500);
  await p.reload(); await p.waitForTimeout(900);
  ok(/Daily targets: 1,800 kcal · 130 g protein · 60 g fat/.test(await p.textContent('#app')), 'targets kept after reload');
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
  // 3.16.0: recipes start with dinners in a mixed order, not with shrimp and egg whites
  await p.click('[data-act=cookOpen]'); await p.waitForTimeout(500);
  const rows = () => p.$$eval('#cookRes .eatItem', x => x.map(e => ({n: e.querySelector('.eatName').textContent, c: e.querySelector('.eatRest').textContent, k: +e.querySelector('.eatTile .v').textContent.replace(/[^0-9]/g, '')})));
  let r0 = await rows();
  ok(/dinner|2-week plan/i.test(r0[0].c) && !/shrimp/i.test(r0[0].n) && r0.slice(0, 4).every(x => x.k >= 300), 'recipes open with real dinners (' + r0.slice(0, 4).map(x => x.n).join(', ') + ')');
  const mains = await p.evaluate(() => COOK_SHOWN.list.slice(0, 12).map(cookMain));
  ok(mains.every((m, i) => i < 2 || !(m === mains[i - 1] && m === mains[i - 2])), 'main proteins take turns (' + mains.join(', ') + ')');
  const how = '#cookRes [data-eat=how]'; await p.click(how);
  ok(await p.isVisible('#cookRes .eatHow'), "How it's calculated opens in Cook at home");
  // foods to leave out: shrimp goes from both lists, but not the fajitas with her own shrimp-free pan
  await p.click('#cookRes [data-act=skipEdit]'); await p.waitForTimeout(300);
  await p.click('[data-sk=shrimp]'); await p.fill('#skIn', 'Olives'); await p.click('#skAdd'); await p.waitForTimeout(200);
  await p.fill('#skIn', 'olive'); await p.click('#skAdd'); await p.waitForTimeout(150);
  ok((await p.$$eval('#skChips .chip.on', x => x.map(e => e.textContent))).join() === 'Shrimp,Olives', 'a typed food shows as typed, and its singular does not add it twice');
  await p.click('.sheet-bg:last-of-type .btn.primary'); await p.waitForTimeout(400);
  const r1 = await rows(), left = r1.filter(x => /shrimp/i.test(x.n)).map(x => x.n);
  ok(r1.length > r0.length - 15 && left.length === 1 && /shrimp-free pan for Mom/.test(left[0]), 'shrimp left out, the shrimp-free fajitas stay, olives does not hide olive oil (' + r0.length + ' to ' + r1.length + ')');
  await p.fill('#cookQ', 'shrimp-free'); await p.waitForTimeout(200); await p.click('#cookRes .eatItem .eatHead'); await p.waitForTimeout(300);
  const faj = await p.$eval('#cookRes .eatItem', e => e.innerText);
  ok(/566/.test(faj.split('\n').slice(0, 6).join(' ')) && /You \(adult plate\): 130 g cooked chicken/.test(faj) && /High-protein plate: 250 g shrimp/.test(faj), 'plan dinners show her own plate on a Food mode phone');
  await p.fill('#cookQ', ''); await p.click('.sheet [data-act=close]'); await p.waitForTimeout(300);
  await p.click('[data-act=eatOpen]'); await p.waitForTimeout(500);
  ok(!(await p.$$eval('#eatRes .eatName', x => x.map(e => e.textContent))).some(t => /shrimp/i.test(t)), 'no shrimp in Eating out');
  await p.click('[data-eat=when][data-v=Breakfast]'); await p.waitForTimeout(300);
  const bfm = await p.$$eval('#eatRes .eatList', ls => [...ls[0].querySelectorAll('.eatName')].slice(0, 3).map(e => e.textContent));
  const bfi = await p.evaluate(() => { const names = [...document.querySelectorAll('#eatRes .eatList')][1].querySelectorAll('.eatName'); return [...names].slice(0, 3).map(e => EAT.items.some(x => x.item === e.textContent && x.type === 'Breakfast')); });
  ok(bfm.every(t => /egg|omelet|scrambl|breakfast|bagel|muffin|biscuit|kolache|yogurt|pancake/i.test(t)) && bfi.every(Boolean), 'the Breakfast chip shows breakfast dishes first (' + bfm.join(' | ') + ')');
  await p.click('[data-eat=when][data-v=all]'); await p.waitForTimeout(200);
  await p.fill('#eatQ', 'shrimp'); await p.waitForTimeout(300);
  ok(/Only foods you leave out match/.test(await p.textContent('#eatRes')) && /Leaving out: Shrimp/.test(await p.textContent('#eatRes')), 'searching a left-out food says why it is hidden');
  await p.fill('#eatQ', ''); await p.click('.sheet [data-act=close]'); await p.waitForTimeout(300);
  await p.reload(); await p.waitForTimeout(800);
  ok(/Leaving out: Shrimp, Olives/.test(await p.textContent('#app')), 'left-out foods kept after reload');
  const words = await p.evaluate(() => {
    const keep = S.settings.foodSkip, hit = (w, t) => { S.settings.foodSkip = [skipWord(w)]; return isSkipped({item: t, comes: ''}); };
    const r = {names: ['hummus', 'Fries', 'eggs', 'jalape\u00f1os', 'ok'].map(w => skipWord(w) && skipName(skipWord(w))).join(),
      yes: [['hummus', 'Hummus and veggies'], ['berries', 'Greek Yogurt Berry Bowl'], ['tomatoes', 'Tomato soup'], ['cookies', 'Cookie'], ['jalapeno', 'Jalape\u00f1os (side)'], ['cheese', 'Chicken Cheese Steak'], ['cheese', 'Turkey and Cheddar'], ['fish', 'Ahi Tuna burger']].filter(x => !hit(...x)).join(' / '),
      no: [['cheese', 'Burger, no cheese'], ['beef', 'Chicken Cheese Steak'], ['egg', 'Egg roll in a bowl'], ['pea', 'Peanut butter toast'], ['ham', 'Hamburger'], ['shrimp', 'Fajitas (shrimp-free)']].filter(x => hit(...x)).join(' / ')};
    S.settings.foodSkip = keep; return r;
  });
  ok(words.names === 'Hummus,Fries,Eggs,Jalapenos,' && !words.yes && !words.no, 'typed foods match plurals and accents, not look-alikes ' + JSON.stringify(words));
  ok(await p.evaluate(() => { const n = normalize({settings: {foodSkip: ['shrimp', '([', 7, null]}}); return n.settings.foodSkip.join() === 'shrimp'; }), 'a damaged list from a backup cannot break the filter');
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
  // Android: the installed app and the browser share storage, so opening her link must never turn your own icon into Food mode
  const c5 = await b.newContext({...devices['Pixel 7'], serviceWorkers: 'block'});
  await c5.addInitScript(() => { const mm = matchMedia.bind(window); window.matchMedia = q => /standalone/.test(q) ? {matches: true, media: q, addListener() {}, addEventListener() {}, removeEventListener() {}} : mm(q); });
  const p5 = await c5.newPage(); p5.on('pageerror', e => errs.push(e.message));
  await p5.goto('http://localhost:8817/'); await p5.waitForTimeout(600);
  await p5.evaluate(() => { localStorage.setItem('ci-food-app', '1'); S.programs.x = {id: 'x', name: 'Test', days: []}; return save(true); });   // a phone already marked by 3.15.4
  await p5.goto('http://localhost:8817/?food'); await p5.waitForTimeout(700);
  ok(await p5.isVisible('[data-act=foodExit]'), 'Food mode on a phone with workout data links back to the full app');
  await p5.goto('http://localhost:8817/'); await p5.waitForTimeout(900);
  ok(!/food/.test(p5.url()) && await p5.isVisible('nav'), 'on Android your own icon still opens the full app after her link (' + p5.url() + ')');
  // offline: with the service worker on, Food mode opens with no connection
  const c6 = await b.newContext({...devices['iPhone 13']}), p6 = await c6.newPage(); p6.on('pageerror', e => errs.push(e.message));
  await p6.goto('http://localhost:8817/?food'); await p6.evaluate(() => navigator.serviceWorker.ready.then(() => new Promise(r => setTimeout(r, 900))));
  await c6.setOffline(true); await p6.reload(); await p6.waitForTimeout(900);
  ok(/182 places|\d+ places/.test(await p6.textContent('#app')) && /recipes/.test(await p6.textContent('#app')) && !(await p6.isVisible('nav')), 'Food mode opens offline with the guide and recipes');
  const p4 = await c.newPage(); await p4.goto('http://localhost:8817/'); await p4.waitForTimeout(800);
  ok(!/food/.test(p4.url()) && await p4.isVisible('nav'), 'the full app in Safari is not affected');
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); srv.close();
  if (fails) { console.log(fails + ' failed'); process.exit(1); }
})();
