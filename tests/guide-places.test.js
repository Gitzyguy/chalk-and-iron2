// 99 Ranch Market, Golden Chick Nashville Hot and La Hacienda Ranch show up in the app.
const {chromium, devices} = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const REPO = require('path').resolve(__dirname, '..');
const srv = http.createServer((q, s) => {
  const f = path.join(REPO, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); }
  s.writeHead(200, {'content-type': {'.html':'text/html', '.js':'text/javascript', '.json':'application/json'}[path.extname(f)] || 'application/octet-stream'}); fs.createReadStream(f).pipe(s);
});
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
(async () => {
  await new Promise(r => srv.listen(8804, r));
  const b = await chromium.launch(), c = await b.newContext({...devices['Pixel 7'], deviceScaleFactor: 1, serviceWorkers: 'block'});
  const p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8804/'); await p.waitForTimeout(600);
  await p.click('nav >> text=Body'); await p.waitForTimeout(800);
  const nPlaces = require(path.join(REPO, 'eatout.json')).restaurants.length;
  ok((await p.textContent('.eatBar')).includes(nPlaces + ' places'), nPlaces + ' places');
  await p.click('[data-act=eatOpen]'); await p.waitForTimeout(400);
  await p.click('[data-eat=rest][data-v="99 Ranch Market"]'); await p.waitForTimeout(300);
  const t = await p.$$eval('#eatRes .eatList', ls => ls.map(l => l.querySelectorAll('.eatItem').length));
  ok(t[0] >= 3 && t[1] >= 13, '99 Ranch: at least 3 meals and 13 items (' + t + ')');
  ok(/sashimi packs are in the refrigerated case/.test(await p.textContent('#eatRes')), 'tip says where the sashimi is');
  await p.click('[data-eat=back]'); await p.waitForTimeout(200);
  await p.click('[data-eat=rest][data-v="Golden Chick"]'); await p.waitForTimeout(300);
  const g = await p.textContent('#eatRes');
  ok(/3 Nashville Hot tenders \+ green beans/.test(g) && /Nashville Hot Tender \(1\)/.test(g), 'Golden Chick Nashville Hot meals and item');
  await p.click('[data-eat=back]'); await p.waitForTimeout(200);
  await p.fill('#eatQ', 'hacienda'); await p.waitForTimeout(400);
  const h = await p.textContent('#eatRes');
  ok(/La Hacienda Ranch/.test(h) && /fajitas/i.test(h), 'search "hacienda" finds La Hacienda Ranch fajitas');
  await p.fill('#eatQ', 'shrimp fajitas'); await p.waitForTimeout(400);
  ok(/La Hacienda Ranch/.test(await p.textContent('#eatRes')), 'search "shrimp fajitas" finds La Hacienda Ranch');
  ok(!errs.length, 'no page errors ' + errs.join('; '));
  await b.close(); srv.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
