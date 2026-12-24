// 3.16.1: First Set Last starts from the plates left on the bar after the main sets.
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
  await new Promise(r => srv.listen(8813, r));
  const b = await chromium.launch(), c = await b.newContext({...devices['Pixel 7'], deviceScaleFactor: 1, serviceWorkers: 'block'});
  const p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8813/'); await p.waitForTimeout(600);
  await p.click('text=Start a basic 5/3/1 program'); await p.waitForTimeout(300);
  await p.evaluate(() => {
    const s = CI.state, pr = installTemplate(MY_PROGRAMS.find(t => t.id === 'my_planb'));
    s.active = pr.id; const di = pr.days.findIndex(d => exName(d.main) === 'Bench Press'), d = pr.days[di];
    pr.tm[d.main] = 255; d.items.unshift({ex: d.main, sets: 3, min: 5, max: 5, type: 'fsl'});
    s.pos[pr.id] = {week: 1, day: di, cycle: 1}; s.settings.focus = false; s.settings.warmups = false; s.live = null; save(true); render();
  });
  await p.click('nav >> text=Workout'); await p.waitForTimeout(300);
  const out2 = await p.evaluate(() => {
    const ei = L.ex.findIndex(e => e.kind === 'fsl');
    const fmt = ch => ch.filter(Boolean).map(c => fmtW(c.total) + ': ' + plateFmt(c));
    return {main: fmt(plateChainAt(ei - 1)), fsl: fmt(plateChainAt(ei)), alone: fmt(plateChain(L.ex[ei], S.exercises[L.ex[ei].ex]))};
  });
  const out = out2;
  console.log('  main:', out.main.join(' | ')); console.log('  fsl: ', out.fsl.join(' | ')); console.log('  fsl planned alone (old):', out.alone[0]);
  const last = out.main[out.main.length - 1].split(': ')[1].split(' · ')[0];
  ok(out.fsl[0].split(': ')[1].startsWith(last), 'FSL keeps the bottom plate from the last main set (' + last + ')');
  ok(out.fsl.every(x => x === out.fsl[0]), 'same plates on every FSL set');
  ok(out.main.every(x => / 45 · /.test(' ' + x.split(': ')[1])), 'main sets keep a 45 on the bottom (no strip from 35s to 45s)');
  ok(!errs.length, 'no page errors ' + errs.join('; '));
  await b.close(); srv.close(); process.exit(fails ? 1 : 0);
})();
