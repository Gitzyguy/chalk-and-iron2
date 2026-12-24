// 3.9.3: last full week after a deload, bests line, Eat Out cost and map.
const {chromium, devices} = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const REPO = require('path').resolve(__dirname, '..'), SP = require('os').tmpdir();
const srv = http.createServer((q, s) => {
  const f = path.join(REPO, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); }
  s.writeHead(200, {'content-type': {'.html':'text/html', '.js':'text/javascript', '.json':'application/json'}[path.extname(f)] || 'application/octet-stream'}); fs.createReadStream(f).pipe(s);
});
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
(async () => {
  await new Promise(r => srv.listen(8803, r));
  const b = await chromium.launch(), c = await b.newContext({...devices['Pixel 7'], deviceScaleFactor: 1, serviceWorkers: 'block'});
  const p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8803/'); await p.waitForTimeout(600);
  await p.click('text=Start a basic 5/3/1 program'); await p.waitForTimeout(300);
  for (const i of await p.$$('input[data-in=tm]')) await i.fill('200');
  const main = await p.evaluate(() => {
    const s = CI.state, pr = s.programs[s.active], m = pr.days[0].main || pr.days[0].items[0].ex, D = 864e5, now = Date.now();
    const ses = (id, days, week, sets, extra) => Object.assign({id, date: now - days * D, program: '5/3/1', programId: s.active, day: 'Press', week, cycle: 1, ex: [{ex: m, sets}]}, extra || {});
    s.sessions = [
      ses('dl', 2, 3, [{w: 80, r: 5, t: 5}, {w: 100, r: 5, t: 5}, {w: 120, r: 5, t: 5}], {deload: true}),
      ses('w3', 9, 2, [{w: 150, r: 5, t: 5}, {w: 170, r: 3, t: 3}, {w: 190, r: 4, t: 1, amrap: true}]),
      ses('w2', 16, 1, [{w: 140, r: 3, t: 3}, {w: 160, r: 3, t: 3}, {w: 180, r: 7, t: 3, amrap: true}]),
      ses('old', 120, 2, [{w: 205, r: 2, t: 1}, {w: 160, r: 12, t: 5, amrap: true}])];
    s.settings.focus = false; s.settings.askBackup = false; s.pos[s.active] = {week: 0, day: 0, cycle: 2}; s.live = null; save(true); render();
    return m;
  });
  await p.click('nav >> text=Workout'); await p.waitForTimeout(400);
  const blk = await p.evaluate(m => { const card = [...document.querySelectorAll('.lastblk')][0]; return card ? card.innerText.replace(/\s+/g, ' ') : ''; }, main);
  console.log('  card:', blk);
  ok(/Last full week/i.test(blk) && /190×4/.test(blk) && !/120×5/.test(blk), 'shows the last full week, not the deload');
  ok(/Deload .* not counted/.test(blk), 'notes the deload');
  ok(/Best AMRAP, 8 wk 180×7/.test(blk), 'best AMRAP in 8 weeks by estimated max (180×7 beats 190×4; 160×12 is too old)');
  ok(/Heaviest 205×2/.test(blk), 'heaviest set ever');
  ok(/To beat it today 170×10/.test(blk), 'reps to beat the 8-week best on today\'s AMRAP (170 lb needs 10 to pass 180×7)');
  await p.screenshot({path: SP + '/s393_card.png', clip: {x: 0, y: 0, width: 412, height: 700}});
  // no deload: plain Last
  await p.evaluate(() => { CI.state.sessions.shift(); save(true); render(); });
  const blk2 = await p.$eval('.lastblk', e => e.innerText.replace(/\s+/g, ' '));
  ok(/^Last ·/i.test(blk2) && !/not counted/.test(blk2), 'no deload: plain Last line');

  // Eat Out
  await p.click('nav >> text=Body'); await p.waitForTimeout(800);
  const nPlaces = require(path.join(REPO, 'eatout.json')).restaurants.length;
  ok((await p.textContent('.eatBar')).includes(nPlaces + ' places'), 'guide loads (' + nPlaces + ' places)');
  await p.click('[data-act=eatOpen]'); await p.waitForTimeout(400);
  /* 3.12.0: some places publish no prices, so check rows with a price, not just the first row. */
  const leans = await p.$$eval('#eatRes .eatItem .eatLean', x => x.map(e => e.innerText));
  const priced = leans.filter(t => /\$\d/.test(t)), first = priced[0] || '';
  ok(priced.length > 0 && priced.every(t => /\$+ \$\d+/.test(t)), 'rows with a price show a cost tier and range (' + first.replace(/\s+/g, ' ') + ')');
  await p.click('[data-eat=sort][data-v=cost] >> nth=0'); await p.waitForTimeout(200);
  const prices = await p.$$eval('#eatRes .eatList', ls => [...ls[ls.length - 1].querySelectorAll('.eatCost')].map(e => e.parentNode.textContent.trim()));
  const mids = prices.map(t => { const m = /\$(\d+)(?:-(\d+))?/.exec(t.split(' ')[1]); return (+m[1] + +(m[2] || m[1])) / 2; });
  ok(mids.length > 3 && mids.every((v, i) => !i || v >= mids[i - 1]), 'Lowest cost sorts cheapest first (' + prices.slice(0, 4).join(', ') + ')');
  await p.click(`[data-eat=rest][data-v="Chipotle"]`); await p.waitForTimeout(300);
  const href = await p.$eval('#eatRes a.btn', a => a.href);
  ok(href.includes('google.com/maps/search') && decodeURIComponent(href).includes('Chipotle near Main St and Preston Rd, Frisco, TX'), 'Map button opens Chipotle near Main & Preston');
  await p.click('#eatRes [data-eat=item] >> nth=0'); await p.waitForTimeout(300);
  const det = await p.$eval('#eatRes .eatDetail:not([hidden])', e => e.innerText);
  ok(/About \$14-16 before tax and tip \(\$\$\)/.test(det) && /Nearest Chipotle to Main & Preston/.test(det), 'details show cost and where');
  await p.screenshot({path: SP + '/s393_eat.png'});
  await p.click('[data-eat=back]'); await p.waitForTimeout(200);
  await p.click(`[data-eat=rest][data-v="Golden Chick"]`); await p.waitForTimeout(300);
  ok(/Tested meals/.test(await p.textContent('#eatRes')), 'Golden Chick now has a tested meal');
  ok(errs.length === 0, 'no page errors ' + errs.join('; '));
  const swv = /chalk-iron-([\d.]+)/.exec(fs.readFileSync(path.join(REPO, 'sw.js'), 'utf8'))[1];
  ok(await p.evaluate(() => APP_VERSION) === swv, 'app version matches the service worker cache (' + swv + ')');
  await b.close(); srv.close();
  console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
