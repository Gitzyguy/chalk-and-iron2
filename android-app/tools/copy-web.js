/* Fills www/, the folder that gets packed into the Android app, from the web app: the same index.html, with one line added
   that loads native.js, and without viewport-fit=cover, so that nothing scrolls under the clock at the top.
     node tools/copy-web.js            (npm run sync does this)
     node tools/copy-web.js 99.0.0     as if it were that version, for the update test */
const fs = require('fs'), path = require('path');
const REPO = path.resolve(__dirname, '../..');

function copyWeb(out, version) {
  let page = fs.readFileSync(path.join(REPO, 'index.html'), 'utf8');
  const put = (old, now) => {
    if (page.split(old).length !== 2) throw new Error('index.html should have this exactly once: ' + old);
    page = page.replace(old, () => now);
  };
  put('<meta charset="UTF-8">', '<meta charset="UTF-8">\n<script src="native.js"></script>');
  put(', viewport-fit=cover', '');
  if (version) put(page.match(/APP_VERSION = '[^']*'/)[0], `APP_VERSION = '${version}'`);

  fs.rmSync(out, {recursive: true, force: true});
  fs.mkdirSync(out, {recursive: true});
  fs.writeFileSync(path.join(out, 'index.html'), page);
  fs.copyFileSync(path.join(__dirname, '../native.js'), path.join(out, 'native.js'));
  /* The guides here are for the first start without a connection. After that the app reads the newest ones from the web. */
  for (const f of ['eatout.json', 'home.json', 'manifest.webmanifest', 'icon-192.png']) fs.copyFileSync(path.join(REPO, f), path.join(out, f));
}

module.exports = copyWeb;
if (require.main === module) copyWeb(path.resolve(__dirname, '../www'), process.argv[2]);
