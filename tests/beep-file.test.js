// 3.17.1: the rest beep saved as a WAV file, same tone and timing as the in-app beep.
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
  await new Promise(r => srv.listen(8817, r));
  const b = await chromium.launch(), c = await b.newContext({...devices['Pixel 7'], deviceScaleFactor: 1, serviceWorkers: 'block', acceptDownloads: true});
  const p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  await p.goto('http://localhost:8817/'); await p.waitForTimeout(600);
  await p.click('text=Start a basic 5/3/1 program'); await p.waitForTimeout(300);
  await p.click('nav >> text=Settings'); await p.waitForTimeout(300);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-act=saveBeep]')]);
  ok(dl.suggestedFilename() === 'chalk-iron-rest-beep.wav', 'file name ' + dl.suggestedFilename());
  const buf = fs.readFileSync(await dl.path());
  ok(buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WAVE' && buf.readUInt32LE(24) === 44100, 'valid 44.1 kHz WAV');
  const n = (buf.length - 44) / 2, at = t => { let m = 0; for (let i = Math.round(t * 44100) - 200; i < Math.round(t * 44100) + 200; i++) m = Math.max(m, Math.abs(buf.readInt16LE(44 + i * 2))); return m; };
  ok(Math.abs(n / 44100 - 0.7) < 0.01, 'about 0.7 s long (' + (n / 44100).toFixed(2) + ' s)');
  ok(at(0.15) > 10000 && at(0.45) > 10000, 'two loud beeps, at 0.05 s and 0.35 s');
  ok(at(0.31) < 500 && at(0.65) < 500, 'silent between and after');
  // count zero crossings in the first beep: 1320 Hz
  let z = 0; for (let i = Math.round(0.1 * 44100); i < Math.round(0.2 * 44100); i++) if ((buf.readInt16LE(44 + i * 2) >= 0) !== (buf.readInt16LE(46 + i * 2) >= 0)) z++;
  ok(Math.abs(z / 2 / 0.1 - 1320) < 30, 'tone is 1320 Hz (' + Math.round(z / 2 / 0.1) + ')');
  ok(/Saved to Downloads/.test(await p.textContent('#toast')), 'says where it went');
  ok(!errs.length, 'no page errors ' + errs.join('; '));
  await b.close(); srv.close(); process.exit(fails ? 1 : 0);
})();
