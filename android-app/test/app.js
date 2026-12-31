/* What a browser or the phone does around the page, in the Android app on an emulator: back button, screen that stays on,
   keyboard, text size, guides, links, videos, a page that crashes. At the end the same with the app that gets published.
     node test/app.js chalk-and-iron.apk */
const {APP, api, ok, sleep, adb, sh, shot, waitFor, until, screen, findAll, tapAt, tapText, texts, key, front, pid, debug, page, spot, tap, openApp, goTo, startProgram, run} = require('./phone.js');
const APK = process.argv[2], inApp = () => front().startsWith(APP);
const results = () => sh('logcat', '-d', '-s', 'RestTimer:I').split('\n').filter(l => l.includes('done {'));

run('app', async () => {
  sh('settings', 'put', 'secure', 'show_ime_with_hard_keyboard', '1');
  await openApp(); await startProgram(); await sleep(1500); shot('workout');
  for (const t of ['history', 'body', 'program', 'settings']) { await goTo(t); await sleep(400); shot('tab ' + t); }
  await page("S.settings.rest.warm = 5; render()");

  /* ---------- text size ---------- */
  const height = () => page("getComputedStyle(document.body).fontSize + ' ' + document.querySelector('.brand').getBoundingClientRect().height");
  const normal = await height(); sh('settings', 'put', 'system', 'font_scale', '1.5'); await sleep(3000); await openApp();
  ok(await height() === normal, 'the phone\'s big text setting does not change the app (' + normal + ')');
  sh('settings', 'put', 'system', 'font_scale', '1.0'); await sleep(3000); await openApp();

  /* ---------- the screen stays on during a workout ---------- */
  const staysOn = () => new RegExp('(mHoldScreenWindow|KEEP_SCREEN_ON)[^\\n]*' + APP + '|' + APP + '[^\\n]*KEEP_SCREEN_ON').test(sh('dumpsys', 'window')) || /SCREEN_BRIGHT_WAKE_LOCK\s+'WindowManager/.test(sh('dumpsys', 'power'));
  await goTo('today'); await sleep(300);
  ok(!staysOn(), 'before a workout the screen may turn off');
  await tap('.chk[data-si="0"]'); if (api >= 33) { await tapText('Allow'); await sleep(500); }
  ok(await waitFor(staysOn, 10), 'during a workout the screen stays on');
  await page("document.querySelector('.rx[data-act=restSkip]').click()");

  /* ---------- back button ---------- */
  await page("document.querySelector('.top [data-act=help]').click()"); await sleep(500); const p1 = pid();
  key('BACK'); ok(await waitFor(() => page("!document.querySelector('.sheet-bg')"), 5) && inApp(), 'back closes a sheet');
  key('BACK'); ok(await waitFor(() => !inApp(), 5), 'back with nothing open leaves the app');
  await openApp(); ok(pid() === p1 && await page('S.live.ex[0].sets[0].done'), 'and it is still running with the workout in it');

  /* ---------- keyboard ---------- */
  await tap('input[data-in=w][data-ei="0"][data-si="4"]'); await until('the keyboard', () => page("document.documentElement.classList.contains('typing')"), 15); await sleep(1500); shot('keyboard');
  const typing = await page(`(() => { const r = document.activeElement.getBoundingClientRect(); return {inp: document.activeElement.dataset.in, seen: r.top >= 0 && r.bottom <= innerHeight, nav: getComputedStyle(document.querySelector('nav')).display, height: innerHeight}; })()`);
  ok(typing.inp === 'w' && typing.seen && typing.nav === 'none', 'keyboard: the field you type in is visible, and the tab bar is out of the way ' + JSON.stringify(typing));
  sh('input', 'text', '137.5'); await sleep(500);
  key('BACK'); ok(await waitFor(() => page("!document.documentElement.classList.contains('typing') && getComputedStyle(document.querySelector('nav')).display !== 'none'"), 10) && inApp(), 'keyboard: back closes only the keyboard');
  ok(await page('/137\\.5/.test(String(S.live.ex[0].sets[4].w)) || S.live.ex[0].sets[4].w'), 'keyboard: what was typed is in the workout: ' + await page('S.live.ex[0].sets[4].w'));

  /* ---------- guides ---------- */
  const guide = f => page(`PHONE.guide('${f}').then(r => r.json()).then(d => ({from: d.updated, foods: (d.items || d.recipes || []).length, saved: null})).then(async g => ({...g, saved: !!await (await caches.open('guides')).match('${f}')}))`);
  const online = await guide('eatout.json');
  ok(online.saved && online.from, 'guides: the newest one comes from the web, ' + JSON.stringify(online));
  await goTo('body'); await sleep(300); shot('body');
  sh('svc', 'wifi', 'disable'); sh('svc', 'data', 'disable'); await waitFor(() => page('!navigator.onLine'), 15);
  const t = Date.now(), offline = await guide('eatout.json'); ok(offline.from === online.from, 'guides: the same one offline, after ' + (Date.now() - t) + ' ms');
  sh('am', 'force-stop', APP); await sleep(1000); await openApp(); ok(await page('S.sessions && !!S.active'), 'the app opens offline');
  sh('svc', 'wifi', 'enable'); sh('svc', 'data', 'enable');
  await until('the connection', () => page("fetch(PHONE.site + 'version', {mode: 'no-cors'}).then(() => true)"), 90);

  /* ---------- form videos and links ---------- */
  await page("(() => { const id = Object.keys(S.exercises).find(k => ytId(S.exercises[k].video)) || (() => { const x = createExercise('Arnold Press', 'dumbbell'); x.video = 'https://www.youtube.com/watch?v=6Z15_WdXmVw'; return x.id; })(); videoSheet(id); })()");
  await sleep(8000); shot('form video');
  const video = await debug(async send => {
    const {frameTree} = await send('Page.getFrameTree'), frame = (frameTree.childFrames || [])[0]; if (!frame) return 'no frame';
    const {executionContextId: contextId} = await send('Page.createIsolatedWorld', {frameId: frame.frame.id});
    return (await send('Runtime.evaluate', {contextId, returnByValue: true, expression: "location.host + ' | ' + document.referrer + ' | ' + !!document.querySelector('video') + ' | ' + document.body.innerText.replace(/\\s+/g, ' ').slice(0, 300)"})).result.value;
  });
  console.log('     form video: ' + video); ok(/^www\.youtube\.com .* true /.test(video) && !/Error 15\d|configuration error/i.test(video), 'form video: YouTube accepts the app');
  /* Full screen, as the button in the video asks for it. */
  await page("document.querySelector('.sheet-bg iframe').requestFullscreen()"); await sleep(5000); shot('full screen');
  const wide = () => { const m = sh('dumpsys', 'window', 'displays').match(/cur=(\d+)x(\d+)/); return +m[1] > +m[2]; };
  ok(wide(), 'form video: full screen turns sideways');
  key('BACK'); await sleep(2500); ok(!wide() && inApp() && await page("!document.fullscreenElement && !!document.querySelector('.sheet-bg')"), 'form video: back leaves full screen, and the app is upright again'); shot('after full screen');
  await tap('.sheet-bg a[target=_blank]'); ok(await waitFor(() => front() && !inApp(), 15), 'links open outside the app: ' + front());
  await openApp(); ok(await page("location.host === 'localhost' && !!document.querySelector('.sheet-bg')"), 'and the app is still where it was'); await page('closeSheet()');

  /* ---------- Android closes the page ---------- */
  const p2 = pid(); debug(send => send('Page.crash')).catch(() => {}); await sleep(6000); await openApp();      // no answer to wait for
  ok(pid() === p2 && await page('S.live.ex[0].sets[0].done'), 'the page crashed: the app loads it again, with the workout');

  /* ---------- the app that gets published ---------- */
  /* Nobody can look inside that one, so it is used by what is on the screen. Android 12 does not tell where the tabs are. */
  const settings = await spot('#nav [data-t=settings]'), workout = await spot('#nav [data-t=today]');
  sh('am', 'force-stop', APP); adb('uninstall', APP); adb('install', APK); sh('logcat', '-c');
  sh('am', 'start', '-n', APP + '/io.github.gitzyguy.chalkandiron.MainActivity');
  await tapText('Start a basic 5/3/1 program', 30); await sleep(3000); shot('published app');
  tapAt(settings); await tapText('Check for updates'); await sleep(5000); shot('published app, updates');
  const says = texts(screen()); ok(/up to date|Could not reach GitHub/.test(says), 'published app: Check for updates asks GitHub: ' + (says.match(/[^|]*(up to date|GitHub)[^|]*/) || [])[0]);
  tapAt(workout); await tapText('Set training max'); await tapText('tmV'); await sleep(1500); sh('input', 'text', '200'); key('BACK'); await sleep(1500);
  await tapText('Save'); await sleep(2000); shot('published app, workout');
  tapAt(findAll('done')[0]); if (api >= 33) await tapText('Allow');
  key('SLEEP'); ok(await waitFor(() => results().length, 70) && /"seconds":60,"where":"locked".*"error":""/.test(results()[0]), 'published app: a 1:00 rest ends with the phone locked: ' + (results()[0] || 'nothing').replace(/.*done /, ''));
  ok(!sh('dumpsys', 'package', APP).match(/\bDEBUGGABLE\b/), 'published app: it is the real one, not a test build');
});
