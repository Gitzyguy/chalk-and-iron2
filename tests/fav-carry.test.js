// A favorite meal saved under old order text moves to the reworded meal when the place has one meal; others stay.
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
  await new Promise(r => srv.listen(8811, r));
  const b = await chromium.launch(), c = await b.newContext({...devices['Pixel 7'], serviceWorkers: 'block'});
  const p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8811/'); await p.waitForTimeout(500);
  const guide = JSON.parse(fs.readFileSync(path.join(REPO, 'eatout.json'), 'utf8'));
  const one = guide.restaurants.map(r => r.name).find(n => guide.meals.filter(m => n === m.restaurant).length === 1);
  const many = guide.restaurants.map(r => r.name).find(n => guide.meals.filter(m => n === m.restaurant).length > 1);
  const item = guide.items[0], itemKey = item.restaurant + '|' + item.item;
  const ren = Object.entries(guide.renamed || {}).find(([k]) => guide.restaurants.some(r => r.name === k.split('|')[0])) || ['Nowhere|Old', 'Old'];
  await p.evaluate(([one, many, itemKey, old]) => { CI.state.settings.eatFav = [one + '|meal|Some old wording.', many + '|meal|Some old wording.', itemKey, old]; save(true); }, [one, many, itemKey, ren[0]]);
  await p.click('nav >> text=Body'); await p.waitForTimeout(900);
  const f = await p.evaluate(() => CI.state.settings.eatFav);
  const target = one + '|meal|' + guide.meals.find(m => m.restaurant === one).order;
  ok(f.includes(target), `favorite at ${one} (one meal) moved to its reworded meal`);
  ok(f.includes(many + '|meal|Some old wording.'), `favorite at ${many} (several meals) is left alone, so the app can offer to remove it`);
  ok(f.includes(itemKey) && f.length === 4, 'item favorites are untouched');
  ok(guide.renamed ? f.includes(ren[0].split('|')[0] + '|' + ren[1]) && !f.includes(ren[0]) : true, 'a starred item that was renamed follows its new name (' + ren[0] + ' to ' + ren[1] + ')');
  ok(!errs.length, 'no page errors ' + errs.join('; '));
  await b.close(); srv.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
