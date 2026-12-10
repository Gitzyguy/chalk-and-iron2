// 3.9.4 Find a meal: best meals, budget, search across meals and plural words, place rows.
const {chromium, devices} = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const REPO = require('path').resolve(__dirname, '..'), SP = require('os').tmpdir();
const srv = http.createServer((q, s) => {
  const f = path.join(REPO, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); }
  s.writeHead(200, {'content-type': {'.html':'text/html', '.js':'text/javascript', '.json':'application/json'}[path.extname(f)] || 'application/octet-stream'}); fs.createReadStream(f).pipe(s);
});
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
const hi = t => { const m = /\$(\d+)(?:-(\d+))?/.exec(t); return m ? +(m[2] || m[1]) : null; };
(async () => {
  await new Promise(r => srv.listen(8806, r));
  const b = await chromium.launch(), c = await b.newContext({...devices['Pixel 7'], deviceScaleFactor: 1, serviceWorkers: 'block'});
  const p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('http://localhost:8806/'); await p.waitForTimeout(600);
  await p.click('nav >> text=Body'); await p.waitForTimeout(800);
  await p.click('[data-act=eatOpen]'); await p.waitForTimeout(500);
  const lists = () => p.evaluate(() => { const o = {}; let cur = null; for (const el of document.querySelectorAll('#eatRes > *')) { if (el.tagName === 'H3') cur = el.textContent; else if (el.classList.contains('eatList') && cur) o[cur] = [...el.querySelectorAll('.eatItem')].map(i => ({r: i.querySelector('.eatRest') && i.querySelector('.eatRest').textContent, n: i.querySelector('.eatName').textContent, lean: i.querySelector('.eatLean').innerText})); } return o; });
  let L = await lists();
  ok(L['Best meals'] && L['Best meals'].length === 10, 'Best meals lists 10 complete orders (' + (L['Best meals'] || []).length + ')');
  console.log('  first meals:', L['Best meals'].slice(0, 3).map(x => x.r + ': ' + x.n.slice(0, 50)).join(' | '));
  ok(L['Best single items'] && L['Best single items'].length > 0, 'Best single items still there');
  await p.click('[data-eat=budget][data-v="12"]'); await p.waitForTimeout(300);
  L = await lists();
  ok(L['Best meals'].every(x => hi(x.lean) == null || hi(x.lean) <= 12) && L['Best single items'].every(x => hi(x.lean) == null || hi(x.lean) <= 12), 'Under $12 hides anything that can cost more');
  console.log('  under $12 meals:', L['Best meals'].map(x => x.r).join(', '));
  await p.screenshot({path: SP + '/s394_home.png'});
  await p.click('[data-eat=budget][data-v="0"]'); await p.waitForTimeout(200);
  await p.fill('#eatQ', 'tacos'); await p.waitForTimeout(300);
  const tac = await p.$$eval('#eatRes .eatRest', x => x.map(e => e.textContent));
  ok(tac.includes('Taco Bell') && tac.includes('Taco Cabana'), 'tacos finds Taco Bell and Taco Cabana tacos');
  await p.fill('#eatQ', 'roast duck'); await p.waitForTimeout(300);
  L = await lists();
  ok(L['Tested meals'] && L['Tested meals'].some(x => /duck/i.test(x.n)), 'search finds tested meals too (roast duck)');
  await p.fill('#eatQ', 'sashimi'); await p.waitForTimeout(300);
  ok((await p.$$eval('#eatRes .eatItem', x => x.length)) >= 3, 'sashimi finds items and the meal');
  await p.fill('#eatQ', ''); await p.waitForTimeout(300);
  const row54 = await p.$eval('[data-eat=rest][data-v="54th Street"] .s', e => e.textContent);
  ok(/3 tested meals/.test(row54) && !/add-on/.test(row54), 'place row shows tested meals and a main as best (' + row54 + ')');
  ok(!errs.length, 'no page errors ' + errs.join('; '));
  await b.close(); srv.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
