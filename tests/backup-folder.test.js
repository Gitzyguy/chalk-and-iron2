// 3.12.0: backup folder. The real picker needs a person, so it is replaced with an in-memory folder.
const {chromium, devices} = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const REPO = path.resolve(__dirname, '..');
const srv = http.createServer((q, s) => {
  const f = path.join(REPO, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); }
  s.writeHead(200, {'content-type': {'.html':'text/html', '.js':'text/javascript', '.json':'application/json'}[path.extname(f)] || 'application/octet-stream'}); fs.createReadStream(f).pipe(s);
});
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
const FAKE = `
  window.__files = {}; window.__perm = 'granted'; window.__picks = 0;
  window.showDirectoryPicker = async () => { window.__picks++; return {kind: 'directory', name: 'Backups',
    queryPermission: async () => window.__perm, requestPermission: async () => (window.__perm = window.__grant || 'denied'),
    getFileHandle: async (n) => ({createWritable: async () => { let b = ''; return {write: async d => { b += d; }, close: async () => { window.__files[n] = b; }}; }})}; };
  window.__shared = 0; navigator.canShare = () => true; navigator.share = async () => { window.__shared++; };`;
(async () => {
  await new Promise(r => srv.listen(8811, r));
  const b = await chromium.launch(), c = await b.newContext({...devices['Pixel 7'], deviceScaleFactor: 1, serviceWorkers: 'block'});
  await c.addInitScript(FAKE);
  const p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8811/'); await p.waitForTimeout(600);
  await p.click('text=Start a basic 5/3/1 program'); await p.waitForTimeout(300);
  await p.click('nav >> text=Settings'); await p.waitForTimeout(300);
  ok(/Pick a folder once/.test(await p.textContent('body')), 'Settings offers a backup folder');
  await p.click('[data-act=pickFolder]'); await p.waitForTimeout(400);
  ok(/save straight to Backups/.test(await p.textContent('body')), 'folder shown after picking');
  await p.click('[data-act=backup] >> nth=0'); await p.waitForTimeout(400);
  const files = await p.evaluate(() => Object.keys(window.__files));
  ok(files.length === 1 && /^chalk-and-iron-backup-\d{4}-\d\d-\d\d\.json$/.test(files[0]), 'backup written to the folder (' + files.join() + ')');
  ok(await p.evaluate(() => JSON.parse(Object.values(window.__files)[0]).app === 'chalk-and-iron' && window.__shared === 0), 'file is a real backup and no share menu opened');
  // folder is remembered after reopening the app
  // A real folder handle survives in IndexedDB across restarts; this fake one cannot (it has functions),
  // so check the app stored it, then hand the reloaded app a live fake as Chrome would.
  ok(await p.evaluate(async () => { const h = await store.get('backupDir'); return !!h && h.name === 'Backups'; }), 'folder stored for next time');
  await p.reload(); await p.waitForTimeout(800);
  ok(await p.evaluate(() => backupDir === null), 'a stored folder that cannot be used is ignored, not trusted');
  await p.evaluate(async () => { backupDir = await window.showDirectoryPicker(); window.__picks--; render(); });
  await p.click('nav >> text=Settings'); await p.waitForTimeout(300);
  ok(/save straight to Backups/.test(await p.textContent('body')), 'folder shown after reopening');
  await p.evaluate(() => { window.__files = {}; }); await p.click('[data-act=backup] >> nth=0'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => Object.keys(window.__files).length === 1 && window.__picks === 0), 'backs up again without picking again');
  // permission lost and refused: falls back to the share menu
  await p.evaluate(() => { window.__perm = 'prompt'; window.__grant = 'denied'; window.__files = {}; });
  await p.click('[data-act=backup] >> nth=0'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => window.__shared === 1 && !Object.keys(window.__files).length), 'refused permission: share menu instead');
  // permission asked again and allowed
  await p.evaluate(() => { window.__perm = 'prompt'; window.__grant = 'granted'; });
  await p.click('[data-act=backup] >> nth=0'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => Object.keys(window.__files).length === 1), 'allowed again: saves to the folder');
  await p.click('[data-act=forgetFolder]'); await p.waitForTimeout(300);
  ok(/Pick a folder once/.test(await p.textContent('body')), 'stop using the folder');
  ok(!errs.length, 'no page errors ' + errs.join('; '));
  await b.close(); srv.close(); process.exit(fails ? 1 : 0);
})();
