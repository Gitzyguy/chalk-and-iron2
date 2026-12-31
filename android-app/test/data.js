/* Your data in the Android app, on an emulator: restoring a backup from the web version, the backup folder, the share menu,
   the second copy, an update, and what Android's own backup brings back.
     node test/data.js web-backup.json test-99.apk */
const fs = require('fs'), http = require('http'), crypto = require('crypto'), path = require('path');
const {APP, api, ok, sleep, adb, sh, shot, waitFor, until, screen, find, tapAt, tapText, texts, key, front, page, tap, openApp, goTo, run} = require('./phone.js');
const [BACKUP, APK99] = process.argv.slice(2), web = JSON.parse(fs.readFileSync(BACKUP));

/* What has to survive everything below: each workout with its sets, the training maxes, the place in the program, the weigh-ins. */
const essence = d => JSON.stringify([d.sessions.map(s => [s.date, s.day, s.ex.map(e => [e.ex, e.sets.map(x => [x.w, x.r])])]), d.programs[d.active].tm, d.pos[d.active], d.body.weights.map(w => [w.d, w.lb])]);
const same = async () => await page('JSON.stringify({sessions: S.sessions, programs: S.programs, active: S.active, pos: S.pos, body: S.body})').then(j => essence(JSON.parse(j))) === essence(web);
const toastSays = text => waitFor(() => page(`$('#toast').textContent.includes(${JSON.stringify(text)})`), 15);
const stop = async () => { sh('am', 'force-stop', APP); await sleep(1000); };
const inFolder = () => sh('ls', '/sdcard/Documents').split(/\s+/).filter(f => /^chalk-and-iron-backup/.test(f));
const newest = () => JSON.parse(sh('cat', '/sdcard/Documents/' + inFolder()[0]));

run('data', async () => {
  /* ---------- restore a backup from the web version ---------- */
  const name = 'chalk-and-iron-backup-2026-12-24.json';
  adb('push', BACKUP, '/sdcard/Download/' + name);
  await openApp(); shot('first start');
  await tap('[data-act=restorePick]');
  await until('the file picker', () => /documentsui/.test(front())); await sleep(1500); shot('restore, file picker');
  let file = await find(name.replace('.', '\\.'), 3).catch(() => null);
  if (!file) { await tapText('Show roots'); await sleep(1000); await tapText('Downloads'); file = await find(name.replace('.', '\\.')); shot('restore, downloads'); }
  tapAt(file);
  ok(await waitFor(() => page('S.sessions.length === ' + web.sessions.length), 20), 'restore: ' + web.sessions.length + ' workouts');
  ok(await same(), 'restore: every set, the training maxes, the place in the program and the weigh-in are the same as in the web version');
  await sleep(500); shot('restored');

  /* ---------- backup folder ---------- */
  await goTo('settings'); await sleep(300); shot('settings');
  await tap('[data-act=pickFolder]');
  await until('the folder picker', () => /documentsui/.test(front())); await sleep(1500); shot('folder picker');
  await tapText('Use this folder'); await sleep(1000); shot('folder, allow'); await tapText('Allow');
  ok(await waitFor(() => page("document.body.innerText.includes('save straight to Documents')"), 15), 'folder: picked once, Settings shows its name');
  await tap('.grid2 [data-act=backup]');
  ok(await toastSays('Backup saved to Documents') && inFolder().length === 1 && essence(newest()) === essence(web), 'folder: Back up now puts the whole backup there, no questions');
  await page("S.body.weights.push({d: '2026-12-30', lb: 200}); save(true); $('#toast').textContent = ''");
  await tap('.grid2 [data-act=backup]'); await toastSays('Backup saved');
  ok(inFolder().length === 1 && newest().body.weights.length === 2, 'folder: a second backup on the same day replaces the first (' + inFolder().join(', ') + ')');
  await page("S.body.weights.pop(); save(true)"); await sleep(500);
  sh('rm', '/sdcard/Documents/' + inFolder()[0]); await stop(); await openApp(); await goTo('settings');
  await tap('.grid2 [data-act=backup]'); await toastSays('Backup saved');
  ok(inFolder().length === 1 && essence(newest()) === essence(web), 'folder: still works after the app was closed');

  /* ---------- share menu ---------- */
  await page("document.querySelector('[data-act=forgetFolder]').click()"); await sleep(500);
  const last = await page('S.settings.lastBackup'), inApp = () => front().startsWith(APP);
  await page("$('#toast').textContent = ''"); await tap('.grid2 [data-act=backup]');
  await until('the share menu', () => !inApp()); await sleep(2500); shot('share menu');
  console.log('     share menu: ' + texts(screen())); key('BACK');
  ok(await waitFor(inApp, 10) && !await sleep(1500) && await page("S.settings.lastBackup + $('#toast').textContent") === String(last), 'share menu: closed without sharing does not count as a backup');
  await tap('.grid2 [data-act=backup]'); await until('the share menu', () => !inApp()); await sleep(2000);
  if (api < 33) { sh('input', 'swipe', '360', '1000', '360', '400', '300'); await sleep(1500); }      // the apps are further down there
  await tapText('Drive'); await sleep(5000); shot('shared');
  console.log('     Drive: ' + front() + ': ' + texts(screen())); key('BACK'); await sleep(1500); await openApp();
  ok(await toastSays('Backup saved') && await page('S.settings.lastBackup') > last, 'share menu: an app picked counts as a backup');

  /* ---------- the second copy ---------- */
  await sleep(6000); await stop();
  sh('run-as', APP, 'rm', '-r', 'app_webview'); await openApp();
  ok(await same(), 'the web view\'s storage is gone: everything comes back from the second copy');
  await sleep(1000); await stop(); await openApp(); ok(await same(), 'and it is stored again');

  /* ---------- update ---------- */
  const apk = fs.readFileSync(APK99), sha256 = crypto.createHash('sha256').update(apk).digest('hex');
  let info = {version: '99.0.0', url: 'http://10.0.2.2:8130/' + path.basename(APK99), size: apk.length, sha256: 'wrong'};
  const server = http.createServer((q, s) => q.url === '/version.json' ? s.end(JSON.stringify(info)) : s.end(apk)); await new Promise(r => server.listen(8130, r));
  const said = text => waitFor(() => page(`$('#updInfo').textContent.includes(${JSON.stringify(text)})`), 60);
  await goTo('settings'); await tap('[data-act=checkUpdate]');
  ok(await said('did not finish') && front().startsWith(APP), 'update: a damaged download is not installed');
  info = {...info, sha256};
  await tap('[data-act=checkUpdate]');
  await until('Android\'s question', () => !inApp(), 60); await sleep(2000); shot('update 1');
  /* The first time Android asks to allow it: in one step on Android 17, through a settings page before that. */
  const always = await find('Always allow', 2).catch(() => null);
  if (always) tapAt(always); else { await tapText('Settings'); await sleep(2000); shot('update 2'); await tapText('Allow from this source'); }
  const update = await find('Update'); shot('update 3'); tapAt(update);
  await until('the update', () => /versionName=99\.0\.0/.test(sh('dumpsys', 'package', APP)), 90);
  await sleep(2500); shot('update 4');
  const open = await find('Open', 3).catch(() => null); if (open) tapAt(open); console.log('     Android ' + (open ? 'offers "Open"' : 'shows no "Open"') + ' after the update');
  await openApp();
  ok(await page('APP_VERSION') === '99.0.0' && await same(), 'update: the new version opens with everything in it');
  await goTo('settings'); await tap('[data-act=checkUpdate]'); ok(await said('up to date'), 'update: and says it is up to date');
  server.close();

  /* ---------- Android's own backup: a new phone, or the app removed and installed again ---------- */
  sh('bmgr', 'enable', 'true'); sh('bmgr', 'transport', 'com.android.localtransport/.LocalTransport'); await sleep(1000);
  await page('save(true)'); await sleep(6000);
  const said2 = sh('bmgr', 'backupnow', APP); console.log('     ' + said2.replace(/\n/g, ' / ').slice(0, 300));
  /* The version the backup came from: Android does not bring back the data of a newer version into an older one. */
  await stop(); adb('uninstall', APP); adb('install', APK99); await sleep(3000); await openApp();
  ok(await same(), 'removed and installed again: Android\'s backup brings everything back');
  sh('rm', '/sdcard/Download/' + name, '/sdcard/Documents/' + inFolder()[0]);
});
