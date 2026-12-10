const {chromium} = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const REPO = require('path').resolve(__dirname, '..');
const srv = http.createServer((q, s) => { const f = path.join(REPO, q.url.split('?')[0].replace(/\/$/, '/index.html')); if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, {'content-type': f.endsWith('.html') ? 'text/html' : 'application/octet-stream'}); fs.createReadStream(f).pipe(s); });
(async () => { await new Promise(r => srv.listen(8808, r)); const b = await chromium.launch(); const p = await b.newPage(); await p.goto('http://localhost:8808/'); await p.waitForTimeout(500);
  const r = await p.evaluate(() => [0.5, 0.0075, 0.009, 'x', null, 0.004].map(v => normalize({body: {phases: [{type: 'cut', start: '2026-01-01', pace: v}]}}).body.phases[0].pace));
  const pass = JSON.stringify(r) === '[0.005,0.0075,0.01,0.005,null,0.005]'; console.log((pass ? 'PASS' : 'FAIL') + ' cut pace snaps to a valid choice ' + JSON.stringify(r)); await b.close(); srv.close(); process.exit(pass ? 0 : 1); })();
