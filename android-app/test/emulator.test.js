/* Uses the installed Timer Test app on an Android emulator the way a person would: taps its buttons, opens
   another app, locks the phone. It also listens to the emulator's speaker, so a beep only counts if it sounded.
   .github/workflows/android.yml starts the emulator and the recording, then runs:
     node test/emulator.test.js speaker.raw */
const {execFileSync} = require('child_process'), fs = require('fs');
const APP = 'io.github.gitzyguy.chalkandiron.timertest', RAW = process.argv[2], RATE = 44100;
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + m); return c; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sh = (...a) => { try { return execFileSync('adb', ['shell', ...a], {encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe']}).trim(); } catch (e) { return (e.stdout || '') + (e.stderr || ''); } };
const shot = name => fs.writeFileSync('shot-' + name + '.png', execFileSync('adb', ['exec-out', 'screencap', '-p'], {maxBuffer: 1 << 26}));
const api = +sh('getprop', 'ro.build.version.sdk');

/* ---------- the screen, as a screen reader sees it ---------- */
function screen() { sh('uiautomator', 'dump', '/sdcard/ui.xml'); return sh('cat', '/sdcard/ui.xml'); }
async function find(text, tries = 12) {      // tries = 1: just look
  for (let i = 0; i < tries; i++) {
    const m = screen().match(new RegExp('text="' + text + '"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"'));
    if (m) return {x: (+m[1] + +m[3]) >> 1, y: (+m[2] + +m[4]) >> 1};
    await sleep(700);
  }
  if (tries > 1) shot('not-found');
  throw new Error('"' + text + '" is not on the screen');
}
const tapAt = p => sh('input', 'tap', p.x, p.y);
const pid = () => sh('pidof', APP);
async function waitFor(f, secs) {
  for (const end = Date.now() + secs * 1000; Date.now() < end; await sleep(400)) { try { if (await f()) return true; } catch (e) {} }
  return false;
}
async function until(what, f, secs = 20) {
  if (await waitFor(f, secs)) return true;
  shot('stuck'); throw new Error('waited ' + secs + ' s for ' + what);
}
/* Asks the app's page a question, the way Chrome's remote debugging does (test builds allow it). */
async function page(js) {
  execFileSync('adb', ['forward', 'tcp:9333', 'localabstract:webview_devtools_remote_' + pid()]);
  const tab = (await (await fetch('http://127.0.0.1:9333/json')).json())[0], ws = new WebSocket(tab.webSocketDebuggerUrl);
  return new Promise((done, fail) => {
    ws.onopen = () => ws.send(JSON.stringify({id: 1, method: 'Runtime.evaluate', params: {expression: js, returnByValue: true}}));
    ws.onmessage = m => { ws.close(); done(JSON.parse(m.data).result.result.value); };
    ws.onerror = () => fail(new Error('no answer from the page'));
  });
}
const spots = {};      // where the buttons are; they do not move
/* Taps until something comes of it: a tap can get lost while the screen is still changing. Returns when it was tapped. */
async function tapFor(spot, what, came) {
  for (let i = 0; i < 4; i++) { const t = Date.now(); tapAt(spot); if (await waitFor(came, 5)) return t; }
  shot('stuck'); throw new Error('tapped 4 times for ' + what);
}
const openApp = async () => {
  sh('input', 'keyevent', 'KEYCODE_WAKEUP'); sh('wm', 'dismiss-keyguard');
  let asked = 0;
  await until('the start buttons', () => {
    // Again if nothing came of it: on its first boot an emulator can throw the home screen in front.
    if (Date.now() - asked > 6000) { asked = Date.now(); sh('am', 'start', '-n', APP + '/io.github.gitzyguy.chalkandiron.MainActivity'); }
    return page("!document.hidden && !document.getElementById('starts').hidden && !!document.querySelector('.check')");
  }, 40);
  await sleep(500);
};

/* ---------- what the phone and the app say ---------- */
const COUNTDOWN = '|' + APP + '|1|', REST_DONE = '|' + APP + '|2|';
const notes = () => sh('cmd', 'notification', 'list');       // the ones showing now
const alarmSet = () => new RegExp('Alarm\\{[^\\n]*' + APP).test(sh('dumpsys', 'alarm'));
const results = () => sh('logcat', '-d', '-s', 'RestTimer:I').split('\n').map(l => l.match(/done (\{.*\})/)).filter(Boolean).map(m => JSON.parse(m[1]));

/* ---------- the speaker ---------- */
/* When the rest beep was playing in the last `ms`. Looks at 10 ms at a time: is it loud, and is most of it the beep's
   own tone (1320 Hz)? So other sounds, such as the phone's lock click, do not count. */
function beeps(ms) {
  const size = fs.statSync(RAW).size & ~1, bytes = Math.min(size, Math.round(ms / 1000 * RATE) * 2), fd = fs.openSync(RAW, 'r'), buf = Buffer.alloc(bytes);
  fs.readSync(fd, buf, 0, bytes, size - bytes); fs.closeSync(fd);
  const x = new Int16Array(buf.buffer, buf.byteOffset, bytes >> 1), step = RATE / 100, out = [];
  let cur = null;
  for (let i = 0; i + step <= x.length; i += step) {
    let all = 0, sin = 0, cos = 0;
    for (let j = 0; j < step; j++) { const v = x[i + j], a = 2 * Math.PI * 1320 * j / RATE; all += v * v; sin += v * Math.sin(a); cos += v * Math.cos(a); }
    if (Math.sqrt(all / step) < 300 || 2 * (sin * sin + cos * cos) / step < all / 2) continue;
    if (cur && i - cur.end <= 4 * step) cur.end = i + step;       // a busy emulator can drop a few hundredths of a second
    else out.push(cur = {at: i, end: i + step});
  }
  return out.map(b => ({at: +(b.at / RATE).toFixed(2), ms: Math.round((b.end - b.at) / RATE * 1000)}));
}
/* Did both beeps sound, at the right moment? `since` is when the button was tapped.
   With the screen on, the emulator is busy drawing and its make-believe sound card loses pieces of any sound (its own log
   says so). Then one of the two is enough, and Android's log has to show that nothing muted the other. */
function heardIt(since, secs, name, screenOn) {
  const b = beeps(Date.now() - since), total = b.reduce((sum, t) => sum + t.ms, 0), log = audioLog();
  const onTime = b.length > 0 && b[0].at > secs - .1 && b[0].at < secs + 1.5;
  const whole = b.length === 2 && b.every(t => t.ms > 150 && t.ms < 280) && Math.abs(b[1].at - b[0].at - .3) < .04;
  ok(onTime && (whole || screenOn && total > 120), name + ': the speaker played ' + (whole ? 'both beeps in full' : JSON.stringify(b)) + (b.length ? ', ' + b[0].at + ' s after the tap' : ''));
  ok(log.player.length && !log.player.some(l => /duck|fading|muting|source:\s*(?!none)\S/.test(l)), name + ': Android did not mute, lower or fade it');
  if (!whole) console.log([...log.player, '-- the emulator\'s sound card', ...log.card].map(l => '     ' + l.trim().slice(0, 200)).join('\n'));
}
/* What Android itself noted about the last beep, and about its sound card. */
function audioLog() {
  const uid = (sh('pm', 'list', 'packages', '-U', APP).match(/uid:(\d+)/) || [])[1], audio = sh('dumpsys', 'audio').split('\n');
  const id = (audio.filter(l => l.includes('new player') && l.includes('uid/pid:' + uid + '/')).pop() || '').match(/piid:(\d+)/);
  const player = id ? audio.filter(l => new RegExp('piid:' + id[1] + '\\b').test(l)) : [];
  const began = ((player[0] || '').match(/\d\d-\d\d \d\d:\d\d:\d\d/) || ['99'])[0];
  const card = sh('logcat', '-d').split('\n').filter(l => /AudioFlinger|hardware\.audio/.test(l) && /pcm_|underrun|xrun|throttle/i.test(l) && l.slice(0, 14) >= began).slice(0, 8);
  return {player, card};
}

/* ---------- one rest ---------- */
async function rest(name, secs, where, meanwhile) {
  await openApp();
  const before = results().length, t0 = await tapFor(spots[secs], 'a rest of ' + secs + ' s', () => notes().includes(COUNTDOWN));
  if (meanwhile) await meanwhile(spots[secs]);
  while (Date.now() < t0 + secs * 1000 + 1500) await sleep(100);
  if (where) shot(name.replace(/\W+/g, '-'));
  await sleep(1500);
  const got = results().slice(before);
  if (!where) return got;
  const r = got[0] || {};
  ok(got.length === 1 && r.where === where && !r.error, name + ': beeped once, seen as "' + r.where + '"' + (r.error ? ' ' + r.error : ''));
  ok(r.lateMs >= 0 && r.lateMs < 1000, name + ': ' + r.lateMs + ' ms after 0:00');
  heardIt(t0, secs, name, where !== 'locked');
  return got;
}
const lock = async () => { sh('input', 'keyevent', 'KEYCODE_SLEEP'); await sleep(1500); };

(async () => {
  console.log('Android ' + sh('getprop', 'ro.build.version.release') + ' (API ' + api + '), WebView ' + (sh('dumpsys', 'webviewupdate').match(/Current WebView package[^:]*: \(([^)]*)\)/) || [])[1]);
  sh('logcat', '-G', '16M'); sh('logcat', '-c'); sh('media', 'volume', '--stream', '3', '--set', '10'); sh('dumpsys', 'battery', 'unplug');
  // An emulator draws without a graphics chip. Animations would keep it too busy to play sound properly.
  for (const what of ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale']) sh('settings', 'put', 'global', what, '0');

  await openApp(); spots[15] = await find('0:15'); spots[90] = await find('1:30'); spots[180] = await find('3:00'); shot('first-open');
  if (api >= 33) {
    let allow; await tapFor(spots[15], 'the question about notifications', async () => allow = await find('Allow', 1)); tapAt(allow);
    ok(await until('the countdown', () => notes().includes(COUNTDOWN)), 'first start: asks for notifications, then starts');
    await sleep(17000);
  }

  // The screen-off cases first: just after its first boot an emulator is busy, and can throw the home screen in front.
  await rest('locked and idle', 180, 'locked', async () => {
    await lock();
    console.log('     sleep state: ' + sh('dumpsys', 'deviceidle', 'force-idle', 'deep').replace(/\n/g, ' ') + ' / light ' + sh('dumpsys', 'deviceidle', 'get', 'light') + ', deep ' + sh('dumpsys', 'deviceidle', 'get', 'deep'));
  });
  sh('dumpsys', 'deviceidle', 'unforce');

  await rest('locked and closed by the phone', 15, 'locked', async () => {
    await lock(); const p = pid(); sh('run-as', APP, 'kill', '-9', p); sh('su', '0', 'kill', '-9', p); await sleep(2000);
    ok(p && pid() !== p, 'locked and closed by the phone: the app is gone (was ' + p + ', now ' + (pid() || 'none') + ')');
  });

  await rest('another app', 15, 'other', async () => {
    sh('am', 'start', '-a', 'android.settings.SETTINGS'); await sleep(2000);
    const svc = sh('dumpsys', 'activity', 'services', APP);
    ok(/isForeground=true/.test(svc), 'another app: the timer runs as a foreground service');
    ok(notes().includes(COUNTDOWN) && alarmSet(), 'another app: the countdown is in the notifications and the alarm is set');
  });
  ok(notes().includes(REST_DONE) && !notes().includes(COUNTDOWN), 'another app: "Rest done" replaced the countdown');

  await rest('swiped away', 90, 'other', async () => {
    /* The app's number on the recent list, if it is there. */
    const recent = () => (sh('dumpsys', 'activity', 'recents').match(new RegExp('Recent #\\d+: Task\\{\\w+ #(\\d+)[^\\n]*' + APP)) || [])[1];
    const id = recent();
    sh('input', 'keyevent', 'KEYCODE_HOME'); await sleep(1000);
    sh('am', 'stack', 'remove', id);          // what the recent-apps screen does when you swipe an app away
    ok(id && await waitFor(() => !recent(), 15), 'swiped away: the app is off the recent list');
    sh('am', 'start', '-a', 'android.settings.SETTINGS');
  });

  await rest('app open', 15, 'app');
  ok(await waitFor(async () => /Stay in this app\s+On time/.test(await page('document.body.innerText')), 15), 'app open: the page ticks it off');

  sh('cmd', 'notification', 'set_dnd', 'priority');
  await rest('Do Not Disturb', 15, 'locked', lock);
  sh('cmd', 'notification', 'set_dnd', 'off');

  const t = Date.now(), skipped = await rest('skip', 15, null, async p => { tapAt(p); await sleep(500); });
  ok(!skipped.length && !beeps(Date.now() - t).length, 'skip: no beep after Skip');
  ok(!/isForeground=true/.test(sh('dumpsys', 'activity', 'services', APP)) && !notes().includes(APP) && !alarmSet(), 'skip: no countdown, alarm or service left');

  if (api >= 37) {
    /* Android 17 notes every sound it silences, or would silence in an app made for Android 17 (this one is made for 16):
       "level: partial" = no foreground service, silenced in every app; "level: full" = its service was not started from the screen. */
    const objections = () => sh('logcat', '-d').split('\n').filter(l => l.includes('AudioHardening') && l.includes(APP)).map(l => l.slice(0, 200));
    const before = objections();
    ok(!before.some(l => !l.includes('level: full')), 'Android 17 audio rules: every beep so far was allowed' + before.map(l => '\n     ' + l).join(''));
    sh('cmd', 'audio', 'set-enable-hardening', 'enable');      // and now the rules for apps made for Android 17
    await rest('locked, strict audio rules', 15, 'locked', lock);
    const now = objections().slice(before.length);
    ok(!now.length, 'locked, strict audio rules: Android had no objection' + now.map(l => '\n     ' + l).join(''));
  }

  await openApp(); await sleep(1000); shot('results');
  const crashes = sh('logcat', '-d', '-b', 'crash');
  ok(!crashes.includes(APP), 'no crashes' + (crashes.includes(APP) ? '\n' + crashes : ''));
  console.log(fails ? fails + ' checks FAILED on API ' + api : 'All checks passed on API ' + api);
  process.exit(fails ? 1 : 0);
})().catch(e => {
  const mine = sh('logcat', '-d').split('\n').filter(l => /timertest|RestTimer|AndroidRuntime: (FATAL|Process|java|\sat)/.test(l) && !/AppsFilter/.test(l)).slice(-60).join('\n');
  console.log('FAIL ' + e.stack + (e.cause ? '\n(' + e.cause + ')' : '') + '\n' + mine + '\n--- crashes\n' + sh('logcat', '-d', '-b', 'crash')); process.exit(1);
});
