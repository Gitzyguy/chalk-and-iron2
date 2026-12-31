// 3.18.0: the page as the Android app shows it (android-app/tools/copy-web.js), with a stand-in for the phone.
// The real phone side is tested on emulators: android-app/test/emulator.test.js.
const {chromium, devices} = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const WWW = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-www-'));
require('../android-app/tools/copy-web.js')(WWW);
const srv = http.createServer((q, s) => {
  const f = path.join(WWW, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); }
  s.writeHead(200, {'content-type': {'.html':'text/html', '.js':'text/javascript', '.json':'application/json'}[path.extname(f)] || 'application/octet-stream'}); fs.createReadStream(f).pipe(s);
});
let fails = 0; const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
/* The phone: remembers what it was asked. phone.* is what it answers; localStorage keeps what a real phone keeps when the app closes. */
const FAKE = `
  window.asked = []; window.beeped = 0; window.listeners = {};
  window.phone = {volume: 5, refuse: false, sent: true, folderWorks: true, online: true, newest: {version: '3.18.0'}, picks: 'Backups'};
  const keep = (k, v) => v === undefined ? JSON.parse(localStorage.getItem('fake-' + k) || 'null') : localStorage.setItem('fake-' + k, JSON.stringify(v));
  const call = (name, f) => async a => { window.asked.push({...a, asked: name}); return f(a || {}); };
  const no = m => { throw new Error(m); };
  window.Capacitor = {Plugins: {
    RestTimer: {start: call('start', a => { if (phone.refuse) no('refused'); keep('rest', {endAt: a.endAt, seconds: a.seconds}); return {volume: phone.volume}; }), cancel: call('cancel', () => keep('rest', null)), running: call('running', () => keep('rest') || {endAt: 0, seconds: 0})},
    Phone: {share: call('share', () => ({sent: phone.sent})), folder: call('folder', () => ({name: keep('folder')})), pickFolder: call('pickFolder', () => { if (phone.picks) keep('folder', phone.picks); return {name: phone.picks}; }), forgetFolder: call('forgetFolder', () => keep('folder', null)),
      saveToFolder: call('saveToFolder', () => phone.folderWorks ? {} : no('gone')), keepCopy: call('keepCopy', a => keep('copy', a.data)), savedCopy: call('savedCopy', () => ({data: keep('copy')}))},
    Updates: {check: call('check', () => phone.online ? phone.newest : no('offline')), install: call('install', () => { (window.listeners.progress || []).forEach(f => f({percent: 50})); return phone.online ? {} : no('offline'); }), addListener: async (e, f) => { (window.listeners[e] = window.listeners[e] || []).push(f); return {remove: () => { window.listeners[e] = []; }}; }}
  }};`;
(async () => {
  await new Promise(r => srv.listen(8822, r));
  const b = await chromium.launch(), c = await b.newContext({...devices['Pixel 7'], deviceScaleFactor: 1});
  await c.addInitScript(FAKE);
  let site = 'down', got = [];
  await c.route('https://gitzyguy.github.io/**', r => { got.push(r.request().url()); return site === 'down' ? r.abort() : r.fulfill({json: site, headers: {'access-control-allow-origin': '*'}}); });
  const p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('dialog', d => d.accept());
  const open = async () => { await p.goto('http://localhost:8822/'); await p.waitForTimeout(500); await p.evaluate(() => { beep = () => { window.beeped++; }; }); };
  const tick = i => p.click(`[data-act=check][data-ei="0"][data-si="${i}"]`);
  const asked = name => p.evaluate(n => window.asked.filter(x => x.asked === n), name), body = () => p.innerText('body'), toastText = () => p.textContent('#toast');
  await open();
  ok(await p.evaluate(() => !!PHONE && PHONE === window.ChalkPhone), 'the page knows it runs in the Android app');

  // ---- rest timer
  await p.click('text=Start a basic 5/3/1 program'); await p.waitForTimeout(200);
  for (const i of await p.$$('input[data-in=tm]')) await i.fill('200');
  await p.click('nav >> text=Workout'); await p.waitForTimeout(200);
  await tick(0); await p.waitForTimeout(100);
  let s = await asked('start'), now = Date.now();
  ok(s.length === 1 && s[0].seconds === 60 && Math.abs(s[0].endAt - now - 60000) < 1500 && s[0].sound === true && s[0].volume === .6, 'checking a warmup asks the phone for a 1:00 rest, sound on, Loud');
  ok(/^Overhead Press · set W2 · \d+ lb × \d/.test(s[0].next), 'the notification says what is next: ' + s[0].next);
  await p.click('[data-act=restAdd]'); s = await asked('start');
  ok(s.length === 2 && s[1].endAt - s[0].endAt === 30000 && s[1].seconds === 90, '+30 moves the alarm by 30 s');
  await tick(1); await tick(2); await tick(3); await p.waitForTimeout(100);
  const easy = (await asked('start')).pop(); await p.click('#restEff [data-eff=hard]'); const hard = (await asked('start')).pop();
  ok(easy.seconds === 90 && hard.seconds === 180 && hard.endAt - easy.endAt === 90000, 'Easy to Hard moves the alarm from 1:30 to 3:00');
  ok(!(await asked('cancel')).length, 'nothing cancelled so far');
  await p.click('.rx[data-act=restSkip]'); ok((await asked('cancel')).length === 1, 'closing the timer cancels the alarm');

  // a rest that ends while you watch: the phone beeps, not the page, and the page does not cancel the phone's beep
  await p.evaluate(() => { S.settings.rest.main.easy = 1; window.asked = []; }); await tick(4); await p.waitForTimeout(1700);
  ok(await p.evaluate(() => window.beeped === 0) && /Rest done/.test(await toastText()) && !(await asked('cancel')).length, 'rest over: the page leaves the beep to the phone and does not cancel it');
  // changing to an effort whose time has already passed
  await p.evaluate(() => { S.settings.rest.main.easy = 30; startRest('main', L.ex[0].sets[4], 'easy'); rest.start -= 20000; S.settings.rest.main.hard = 10; window.asked = []; setEffort('hard'); });
  s = await asked('start'); ok(s.length === 1 && s[0].endAt < Date.now() && !(await asked('cancel')).length, 'an effort whose time has passed: the phone is told, so it beeps at once');
  // the phone refuses the alarm: the page beeps itself
  await p.evaluate(() => { phone.refuse = true; S.settings.rest.main.easy = 1; startRest('main', L.ex[0].sets[4], 'easy'); }); await p.waitForTimeout(1700);
  ok(await p.evaluate(() => window.beeped === 1), 'if Android refuses the alarm, the page beeps');
  await p.evaluate(() => { phone.refuse = false; S.settings.rest.main.easy = 90; });
  // media volume off
  await p.evaluate(() => { phone.volume = 0; $('#toast').textContent = ''; startRest('main', L.ex[0].sets[4], 'easy'); }); await p.waitForTimeout(150);
  ok(/Media volume is off/.test(await toastText()), 'media volume off: says so when a rest starts');
  await p.evaluate(() => { $('#toast').textContent = ''; startRest('main', L.ex[0].sets[4], 'easy'); }); await p.waitForTimeout(150);
  ok(await toastText() === '', 'and only once while it stays off');
  await p.evaluate(() => { phone.volume = 5; S.settings.sound = false; startRest('main', L.ex[0].sets[4], 'easy'); }); ok((await asked('start')).pop().sound === false, 'beep turned off in Settings: the phone only buzzes');
  await p.evaluate(() => { S.settings.sound = true; startRest('main', L.ex[0].sets[4], 'easy'); save(true); }); await p.waitForTimeout(1300);

  // ---- the phone closed the app during a rest
  await open();
  const t = await p.textContent('#restTime'); ok(await p.isVisible('#rest') && /^1:2\d$/.test(t) && !(await asked('start')).length, 'opened again during a rest: the same countdown goes on (' + t + ')');
  await p.click('.rx[data-act=restSkip]'); ok((await asked('cancel')).length === 1, 'and it can still be closed');

  // ---- back button
  await p.click('.top [data-act=help]'); await p.waitForTimeout(150);
  ok(await p.evaluate(() => chalkBack()) === true && !await p.$('.sheet-bg'), 'back closes an open sheet'); await p.waitForTimeout(150);
  ok(await p.evaluate(() => chalkBack()) === false, 'back with nothing open leaves the app');

  // ---- settings, backup folder, share
  await p.click('nav >> text=Settings'); await p.waitForTimeout(200);
  let txt = await body(); ok(!/Notify me in other apps|Same beep in other apps/.test(txt) && /3\.18\.\d+ for Android/.test(txt) && /Works with the screen off/.test(txt), 'Settings has no web-only choices and says it is the Android app');
  ok(!/Chrome/.test(await p.evaluate(() => INFO.data[1] + INFO.folder[1] + HELP.map(x => x[1]).join('') )), 'the help does not talk about Chrome');
  await p.evaluate(() => { phone.sent = false; }); await p.click('.grid2 [data-act=backup]'); await p.waitForTimeout(200);
  let sh = await asked('share'); ok(sh.length === 1 && /^chalk-and-iron-backup-\d{4}-\d\d-\d\d\.json$/.test(sh[0].name) && JSON.parse(sh[0].data).app === 'chalk-and-iron' && await p.evaluate(() => !S.settings.lastBackup), 'share menu closed without sharing: not counted as a backup');
  await p.evaluate(() => { phone.sent = true; }); await p.click('.grid2 [data-act=backup]'); await p.waitForTimeout(200);
  ok(await p.evaluate(() => S.settings.lastBackup > 0), 'shared: counted as a backup');
  await p.evaluate(() => { phone.picks = undefined; }); await p.click('[data-act=pickFolder]'); await p.waitForTimeout(150); ok(/Pick a folder once/.test(await body()), 'folder picker closed: nothing changes');
  await p.evaluate(() => { phone.picks = 'Backups'; }); await p.click('[data-act=pickFolder]'); await p.waitForTimeout(150); ok(/save straight to Backups/.test(await body()), 'folder picked');
  await p.evaluate(() => save(true)); await p.waitForTimeout(200); await open(); await p.click('nav >> text=Settings'); await p.waitForTimeout(150);
  ok(/save straight to Backups/.test(await body()), 'folder still known after opening the app again');
  await p.click('.grid2 [data-act=backup]'); await p.waitForTimeout(200); const sv = await asked('saveToFolder');
  ok(sv.length === 1 && JSON.parse(sv[0].data).programs && !(await asked('share')).length && /Backup saved to Backups/.test(await toastText()), 'backup goes to the folder, no menu');
  await p.evaluate(() => { phone.folderWorks = false; }); await p.click('.grid2 [data-act=backup]'); await p.waitForTimeout(200); ok((await asked('share')).length === 1, 'folder gone: share menu instead');
  await p.click('[data-act=forgetFolder]'); await p.waitForTimeout(150); ok(/Pick a folder once/.test(await body()) && await p.evaluate(() => localStorage.getItem('fake-folder') === 'null'), 'stop using the folder');

  // ---- updates
  const upd = async () => { await p.click('[data-act=checkUpdate]'); await p.waitForTimeout(300); return p.textContent('#updInfo'); };
  const version = await p.evaluate(() => APP_VERSION); await p.evaluate(v => { phone.newest = {version: v}; }, version);
  ok(/up to date/.test(await upd()), 'same version: up to date');
  await p.evaluate(() => { phone.newest = {version: '3.9.9', url: 'u'}; }); ok(/up to date/.test(await upd()), 'an older version is never offered (3.9.9 is older than 3.18.0)');
  await p.evaluate(() => { phone.newest = {version: '3.100.0', url: 'u', sha256: 'x', size: 9}; }); txt = await upd();
  ok(/3\.100\.0 is ready/.test(txt) && (await asked('install')).pop().url === 'u', 'a newer version is downloaded and handed to Android');
  await p.evaluate(() => { phone.online = false; }); ok(/Could not reach GitHub/.test(await upd()), 'offline: says so');

  // ---- guides: from the web, else the last saved, else the one in the app
  const guide = f => p.evaluate(async x => { const r = await PHONE.guide(x); const d = await r.json(); return d.updated + ' ' + (d.items || []).length; }, f);
  const own = JSON.parse(fs.readFileSync(path.join(WWW, 'home.json')));
  ok(await guide('home.json') === own.updated + ' ' + own.items.length, 'first start offline: the guide that came with the app');
  site = {schema: 1, updated: '2099-01-01', items: [1]}; ok(await guide('home.json') === '2099-01-01 1' && got.pop() === 'https://gitzyguy.github.io/chalk-and-iron2/home.json', 'online: the newest guide from the web');
  site = 'down'; ok(await guide('home.json') === '2099-01-01 1', 'offline again: the last one saved');
  site = {schema: 1, updated: '2001-01-01', items: []}; await guide('home.json'); site = 'down'; ok(await guide('home.json') === own.updated + ' ' + own.items.length, 'the one in the app wins when it is newer than the saved one');
  ok(await p.evaluate(() => foodLink()) === 'https://gitzyguy.github.io/chalk-and-iron2/?food', 'the Food mode link points to the web version');

  // ---- second copy of the data
  await p.evaluate(() => { S.sessions.push({id: 'w1', date: Date.now(), program: 'x', day: 'Press', week: 0, cycle: 1, ex: [{ex: Object.keys(S.exercises)[0], sets: [{w: 100, r: 5, t: 5}]}]}); window.asked = []; save(true); });
  await p.waitForTimeout(5400); const kc = await asked('keepCopy'); ok(kc.length === 1 && JSON.parse(kc[0].data).sessions.length === 1, 'a change is copied to the app\'s own file within seconds, once');
  /* Empties everything the browser part keeps, so that only the phone's copy is left (or a broken one). */
  const loseData = broken => p.evaluate(async b => {
    store.set = async () => true;
    if (b) { PHONE.keepCopy = () => {}; localStorage.setItem('fake-copy', JSON.stringify(b)); }
    Object.keys(localStorage).filter(k => k.startsWith(DB_NAME)).forEach(k => localStorage.removeItem(k));
    store.db.close(); await new Promise(r => { const d = indexedDB.deleteDatabase(DB_NAME); d.onsuccess = d.onerror = d.onblocked = r; });
  }, broken);
  await loseData(); await open(); ok((await asked('savedCopy')).length === 1 && await p.evaluate(() => S.sessions.length === 1 && !!S.active), 'database lost: everything comes back from the copy'); await p.waitForTimeout(300);
  await p.evaluate(() => localStorage.setItem('fake-copy', 'null')); await open(); ok(await p.evaluate(() => S.sessions.length === 1), 'and is back in the database');
  await loseData('{broken');
  await open(); ok((await asked('savedCopy')).length === 1 && await p.isVisible('text=Start a basic 5/3/1 program'), 'an unreadable copy is ignored: the start screen opens');

  ok(await p.evaluate(async () => !(await navigator.serviceWorker.getRegistration())), 'no service worker in the app');
  ok(!errs.length, 'no page errors ' + errs.join('; '));
  await b.close(); srv.close(); fs.rmSync(WWW, {recursive: true}); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL Error ' + e.stack); process.exit(1); });
