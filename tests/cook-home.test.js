// 3.13.0 Cook at home: bar, filters, details, favorites saved across reloads; home.json numbers add up.
const {chromium, devices} = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const REPO = path.resolve(__dirname, '..'), H = require(path.join(REPO, 'home.json'));
const srv = http.createServer((q, s) => {
  const f = path.join(REPO, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); }
  s.writeHead(200, {'content-type': {'.html':'text/html', '.js':'text/javascript', '.json':'application/json'}[path.extname(f)] || 'application/octet-stream'}); fs.createReadStream(f).pipe(s);
});
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
(async () => {
  const all = H.items.concat(H.recipes);
  ok(all.every(x => Math.abs(4 * x.p + 4 * (x.c - (x.fib || 0)) + 9 * x.f - x.kcal) <= Math.max(25, 0.1 * x.kcal)), 'every entry: macros add up to its kcal (fiber and sugar alcohol in a bar not counted)');
  ok(H.items.every(x => x.label || x.ingredients.length) && H.items.filter(x => x.label).length >= 9, 'store-bought items say whose label the numbers come from');
  const cans = H.recipes.filter(r => r.kind === 'recipe').flatMap(r => r.ingredients.filter(i => /beans/.test(i.name) && !/^Green/.test(i.name)).map(i => ({r: r.name, g: i.g, t: r.steps.join(' ')})));
  ok(cans.every(x => /drained and rinsed|Drain|drains to/.test(x.t) && (x.g <= 344 || /two 15 oz cans/.test(x.t))), 'beans are the drained weight and the steps say how much (' + cans.length + ' recipes)');
  const own = H.recipes.filter(x => x.kind === 'recipe'), plan = H.recipes.filter(x => x.kind === 'plan');
  ok(own.every(x => x.steps.length && x.ingredients.length && x.serves >= 1 && x.ingredients.every(i => i.mine > 0)), 'every recipe has ingredients with your-serving weights, steps and servings');
  ok(plan.length === 13 && plan.every(x => x.plates.length >= 3 && x.household.length && x.steps.length), '13 dinners from the two-week plan, each with plates');
  ok(!/[\u2013\u2014]/.test(JSON.stringify(H)), 'no dashes in home.json');
  await new Promise(r => srv.listen(8813, r));
  const b = await chromium.launch(), c = await b.newContext({...devices['Pixel 7'], deviceScaleFactor: 1, serviceWorkers: 'block'});
  const p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8813/'); await p.waitForTimeout(600);
  await p.click('nav >> text=Body'); await p.waitForTimeout(900);
  ok((await p.textContent('body')).includes(H.recipes.length + ' recipes'), 'Body tab shows the Cook at home bar');
  await p.click('[data-act=cookOpen]'); await p.waitForTimeout(500);
  const names = () => p.$$eval('#cookRes .eatItem .eatName', x => x.map(e => e.textContent));
  ok((await names()).length === all.length, 'Everything lists all ' + all.length);
  await p.click('[data-cook=cat][data-v="Family dinner"]'); await p.waitForTimeout(200);
  ok((await names()).length === all.filter(x => x.cat === 'Family dinner').length, 'Family dinner filter');
  await p.click('[data-cook=cat][data-v="all"]'); await p.click('[data-cook=gear][data-v="Smoker"]'); await p.waitForTimeout(200);
  const sm = await names();
  ok(sm.length > 0 && sm.every(n => H.recipes.find(r => r.name === n && r.gear.includes('Smoker'))), 'Smoker filter (' + sm.join(', ') + ')');
  await p.click('[data-cook=gear][data-v="all"]'); await p.fill('#cookQ', 'shrimp'); await p.waitForTimeout(200);
  ok((await names()).length >= 3, 'search finds shrimp recipes and the shrimp cocktail');
  await p.fill('#cookQ', ''); await p.waitForTimeout(200);
  await p.click('#cookRes .eatItem .eatHead'); await p.waitForTimeout(300);
  const det = await p.$eval('#cookRes .eatDetail:not([hidden])', e => e.innerText);
  ok(/Lean score/i.test(det) && /Data/i.test(det), 'details open');
  const first = await p.$eval('#cookRes .eatItem .eatStar', e => e.dataset.v);
  await p.click('#cookRes .eatItem .eatStar'); await p.waitForTimeout(300);
  ok((await p.$$eval('#cookRes h3', x => x.map(e => e.textContent))).includes('Favorites'), 'starring shows Favorites');
  await p.reload(); await p.waitForTimeout(900);
  await p.click('nav >> text=Body'); await p.waitForTimeout(700); await p.click('[data-act=cookOpen]'); await p.waitForTimeout(400);
  await p.click('[data-cook=cat][data-v="Your 2-week plan"]'); await p.waitForTimeout(200);
  ok(new Set(await names()).size === 13, 'Your 2-week plan lists 13 dinners');   // a starred one also shows under Favorites
  await p.click('#cookRes .eatItem .eatHead'); await p.waitForTimeout(300);
  ok(/Mom/.test(await p.$eval('#cookRes .eatDetail:not([hidden])', e => e.innerText)), 'a plan dinner shows the plates for you, Mom and the kids');
  await c.grantPermissions(['clipboard-read', 'clipboard-write']);
  await p.click('#cookRes .eatDetail:not([hidden]) [data-cook=copy]'); await p.waitForTimeout(300);
  const clip = await p.evaluate(() => navigator.clipboard.readText());
  ok(/Plates:/.test(clip) && /Steps:/.test(clip), 'Copy recipe puts the full recipe on the clipboard');
  const saved = await p.evaluate(() => S.settings.cookFav);
  ok(saved.includes(first), 'favorite kept after reload');
  /* 3.16.3: the recipe screen has an Ingredients list with everything in it, seasonings and amounts included */
  const SPICE = ['salt', 'garlic', 'cumin', 'paprika', 'chili powder', 'oregano', 'cinnamon', 'ginger', 'dill', 'thyme', 'broth', 'dijon', 'mustard', 'taco seasoning', 'cajun', 'lemon', 'vanilla'];
  const gaps = own.flatMap(r => { const st = r.steps.join(' ').toLowerCase(), have = (r.season || []).concat(r.ingredients.map(i => i.name)).join(' ').toLowerCase(); return SPICE.filter(w => st.includes(w) && !have.includes(w)).map(w => r.name + ': ' + w); });
  ok(!gaps.length, 'every seasoning named in the steps is in the ingredient list ' + gaps.join(', '));
  const scr = await p.evaluate(() => { const bad = [], a = document.createElement('div'); HOME.recipes.forEach((x, i) => { a.innerHTML = cookRow(x, i); const s = [...a.querySelectorAll('.eatSec')].find(e => /^Ingredients/.test(e.textContent)), t = cookText(x);
    if (!s || ![].concat((x.ingredients || x.household).map(g => g.name), x.season || []).every(w => s.textContent.includes(w) && t.includes(w))) bad.push(x.name); }); return bad; });
  ok(!scr.length, 'every recipe shows and shares its full ingredient list ' + scr.join(', '));
  /* 3.16.2: with one card open, opening the next lands on its top, not its Share button. Recipes, then Eating out. */
  const below = [];
  for (const [open, pre] of [['cookOpen', 'cookI'], ['eatOpen', 'eatI']]) {
    await p.reload(); await p.waitForTimeout(900);
    await p.evaluate(f => ({cookOpen, eatOpen})[f](), open); await p.waitForTimeout(800);
    for (let i = 0; i < 4; i++) {
      await p.click(`#${pre}${i} .eatHead`); await p.waitForTimeout(800);
      const r = await p.$eval('#' + pre + i, e => { const r = e.getBoundingClientRect(); return {top: r.top, vh: innerHeight}; });
      if (r.top < -1 || r.top > r.vh * 0.8) below.push(pre + i + ' at ' + Math.round(r.top));
    }
  }
  ok(!below.length, 'opening one card after another always shows the top of the new one ' + below.join(', '));
  ok(!errs.length, 'no page errors ' + errs.join(' | '));
  await b.close(); srv.close();
  if (fails) { console.log(fails + ' failed'); process.exit(1); }
})();
