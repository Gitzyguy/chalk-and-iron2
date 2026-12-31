/* Renders the web app's own rest beep (beepWav in index.html, at full volume) into the Android app,
   so both make the same sound. Run it again if the beep in index.html changes:  node tools/render-beep.js */
const {chromium} = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const REPO = path.resolve(__dirname, '../..'), OUT = path.resolve(__dirname, '../android/app/src/main/res/raw/rest_beep.wav');
const srv = http.createServer((q, s) => {
  const f = path.join(REPO, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); }
  s.writeHead(200, {'content-type': f.endsWith('.html') ? 'text/html' : 'application/octet-stream'}); fs.createReadStream(f).pipe(s);
});
(async () => {
  await new Promise(r => srv.listen(8821, r));
  const b = await chromium.launch(), p = await (await b.newContext({serviceWorkers: 'block'})).newPage();
  await p.goto('http://localhost:8821/'); await p.waitForFunction(() => typeof S !== 'undefined' && S.settings);
  const b64 = await p.evaluate(async () => {
    S.settings.volume = 'max';
    const bytes = new Uint8Array(await (await beepWav()).arrayBuffer());
    let s = ''; bytes.forEach(x => s += String.fromCharCode(x)); return btoa(s);
  });
  fs.writeFileSync(OUT, Buffer.from(b64, 'base64'));
  console.log('wrote', path.relative(REPO, OUT), fs.statSync(OUT).size, 'bytes');
  await b.close(); srv.close();
})();
