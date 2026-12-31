/* Uses the installed Timer Test app on an Android emulator the way a person would: taps its buttons, opens
   another app, locks the phone. It also listens to the emulator's speaker, so a beep only counts if it sounded.
   .github/workflows/android.yml starts the emulator and the recording, then runs:
     node test/emulator.test.js speaker.raw */
const {execFileSync} = require('child_process'), fs = require('fs');
const APP = 'io.github.gitzyguy.chalkandiron.timertest', RAW = process.argv[2], RATE = 44100;
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + m); return c; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sh = (...a) => { try { return execFileSync('adb', ['shell', ...a], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']}).trim(); } catch (e) { return (e.stdout || '') + (e.stderr || ''); } };
const shot = name => fs.writeFileSync('shot-' + name + '.png', execFileSync('adb', ['exec-out', 'screencap', '-p'], {maxBuffer: 1 << 26}));
const api = +sh('getprop', 'ro.build.version.sdk');

/* ---------- the screen, as a screen reader sees it ---------- */
function screen() { sh('uiautomator', 'dump', '/sdcard/ui.xml'); return sh('cat', '/sdcard/ui.xml'); }
async function find(text, tries = 12) {
  for (let i = 0; i < tries; i++) {
    const m = screen().match(new RegExp('text="' + text + '"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"'));
    if (m) return {x: (+m[1] + +m[3]) >> 1, y: (+m[2] + +m[4]) >> 1};
    await sleep(700);
  }
  shot('not-found'); throw new Error('"' + text + '" is not on the screen');
}
const tapAt = p => sh('input', 'tap', p.x, p.y);
const pid = () => sh('pidof', APP);
async function until(what, f, secs = 20) {
  for (const end = Date.now() + secs * 1000; Date.now() < end; await sleep(400)) { try { if (await f()) return true; } catch (e) {} }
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
/* Every sound of 50 ms or more in the last `ms`, with its pitch and length. Works in 10 ms steps. */
function sounds(ms) {
  const size = fs.statSync(RAW).size & ~1, bytes = Math.min(size, Math.round(ms / 1000 * RATE) * 2), fd = fs.openSync(RAW, 'r'), buf = Buffer.alloc(bytes);
  fs.readSync(fd, buf, 0, bytes, size - bytes); fs.closeSync(fd);
  const x = new Int16Array(buf.buffer, buf.byteOffset, bytes >> 1), step = RATE / 100, out = [];
  let cur = null;
  for (let i = 0; i + step <= x.length; i += step) {
    let sum = 0, cross = 0;
    for (let j = i; j < i + step; j++) { sum += x[j] * x[j]; if (j && (x[j] >= 0) !== (x[j - 1] >= 0)) cross++; }
    if (Math.sqrt(sum / step) > 300) { if (!cur) out.push(cur = {at: i, steps: 0, cross: 0}); cur.steps++; cur.cross += cross; }
    else cur = null;
  }
  return out.filter(b => b.steps >= 5).map(b => ({hz: Math.round(b.cross / 2 / (b.steps / 100)), ms: b.steps * 10, at: b.at / RATE}));
}
/* Only the rest beep: other sounds, such as the phone's own lock click, have another pitch. */
const beeps = ms => sounds(ms).filter(s => Math.abs(s.hz - 1320) < 60);
function heardIt(since, name) {
  const b = beeps(Date.now() - since), gap = b.length === 2 ? Math.round((b[1].at - b[0].at) * 1000) : 0;
  const good = b.length === 2 && b.every(t => t.ms > 150 && t.ms < 280) && Math.abs(gap - 300) < 40;
  ok(good, name + ': the speaker played ' + (good ? 'two beeps, ' + b.map(t => t.hz + ' Hz for ' + t.ms + ' ms').join(' and ') + ', ' + gap + ' ms apart' : JSON.stringify(sounds(Date.now() - since))));
}

/* ---------- one rest ---------- */
async function rest(name, secs, where, meanwhile) {
  await openApp();
  const before = results().length, p = spots[secs], t0 = Date.now();
  tapAt(p); await sleep(800);
  if (meanwhile) await meanwhile(p);
  while (Date.now() < t0 + secs * 1000 + 1500) await sleep(100);
  if (where) shot(name.replace(/\W+/g, '-'));
  await sleep(1500);
  const got = results().slice(before);
  if (!where) return got;
  const r = got[0] || {};
  ok(got.length === 1 && r.where === where && !r.error, name + ': beeped once, seen as "' + r.where + '"' + (r.error ? ' ' + r.error : ''));
  ok(r.lateMs >= 0 && r.lateMs < 1000, name + ': ' + r.lateMs + ' ms after 0:00');
  heardIt(t0, name);
  return got;
}
const lock = async () => { sh('input', 'keyevent', 'KEYCODE_SLEEP'); await sleep(1500); };

(async () => {
  console.log('Android ' + sh('getprop', 'ro.build.version.release') + ' (API ' + api + '), WebView ' + (sh('dumpsys', 'webviewupdate').match(/Current WebView package[^:]*: \(([^)]*)\)/) || [])[1]);
  sh('logcat', '-G', '16M'); sh('logcat', '-c'); sh('media', 'volume', '--stream', '3', '--set', '10'); sh('dumpsys', 'battery', 'unplug');

  await openApp(); spots[15] = await find('0:15'); spots[90] = await find('1:30'); shot('first-open');
  if (api >= 33) {
    tapAt(spots[15]); tapAt(await find('Allow'));
    ok(await until('the countdown', () => notes().includes(COUNTDOWN)), 'first start: asks for notifications, then starts');
    await sleep(17000);
  }

  await rest('app open', 15, 'app');
  ok(/Stay in this app\s+On time/.test(await page('document.body.innerText')), 'app open: the page ticks it off');

  await rest('another app', 15, 'other', async () => {
    sh('am', 'start', '-a', 'android.settings.SETTINGS'); await sleep(2000);
    const svc = sh('dumpsys', 'activity', 'services', APP);
    ok(/isForeground=true/.test(svc), 'another app: the timer runs as a foreground service');
    ok(notes().includes(COUNTDOWN) && alarmSet(), 'another app: the countdown is in the notifications and the alarm is set');
  });
  ok(notes().includes(REST_DONE) && !notes().includes(COUNTDOWN), 'another app: "Rest done" replaced the countdown');

  await rest('locked and idle', 90, 'locked', async () => {
    await lock();
    console.log('     sleep state: ' + sh('dumpsys', 'deviceidle', 'force-idle', 'deep').replace(/\n/g, ' ') + ' / light ' + sh('dumpsys', 'deviceidle', 'get', 'light') + ', deep ' + sh('dumpsys', 'deviceidle', 'get', 'deep'));
  });
  sh('dumpsys', 'deviceidle', 'unforce');

  await rest('locked and closed by the phone', 90, 'locked', async () => {
    await lock(); const p = pid(); sh('run-as', APP, 'kill', '-9', p); await sleep(2000);
    ok(p && pid() !== p, 'locked and closed by the phone: the app is gone (was ' + p + ', now ' + (pid() || 'none') + ')');
  });

  await rest('swiped away', 15, 'other', async () => {
    const recent = () => new RegExp('Recent #\\d+: Task[^\\n]*' + APP).test(sh('dumpsys', 'activity', 'recents'));
    const was = recent(), [w, h] = sh('wm', 'size').match(/(\d+)x(\d+)/).slice(1).map(Number);
    sh('input', 'keyevent', 'KEYCODE_HOME'); await sleep(800);
    sh('input', 'keyevent', 'KEYCODE_APP_SWITCH'); await sleep(1800);
    sh('input', 'swipe', w >> 1, h * .55 | 0, w >> 1, h * .05 | 0, 150); await sleep(1200);
    sh('input', 'keyevent', 'KEYCODE_HOME'); await sleep(500);
    ok(was && !recent(), 'swiped away: the app is off the recent list');
  });

  sh('cmd', 'notification', 'set_dnd', 'priority');
  await rest('Do Not Disturb', 15, 'locked', lock);
  sh('cmd', 'notification', 'set_dnd', 'off');

  const t = Date.now(), skipped = await rest('skip', 15, null, async p => { tapAt(p); await sleep(500); });
  ok(!skipped.length && !beeps(Date.now() - t).length, 'skip: no beep after Skip');
  ok(!/isForeground=true/.test(sh('dumpsys', 'activity', 'services', APP)) && !notes().includes(APP) && !alarmSet(), 'skip: no countdown, alarm or service left');

  if (api >= 37) {
    console.log('     strict audio rules: ' + sh('cmd', 'audio', 'set-enable-hardening', 'enable'));
    await rest('locked, strict audio rules', 15, 'locked', lock);
    ok(!new RegExp('AudioHardening.*' + APP).test(sh('logcat', '-d')), 'locked, strict audio rules: Android did not mute it');
  }

  await openApp(); shot('results');
  const crashes = sh('logcat', '-d', '-b', 'crash');
  ok(!crashes.includes(APP), 'no crashes' + (crashes.includes(APP) ? '\n' + crashes : ''));
  console.log(fails ? fails + ' checks FAILED on API ' + api : 'All checks passed on API ' + api);
  process.exit(fails ? 1 : 0);
})().catch(e => {
  const mine = sh('logcat', '-d').split('\n').filter(l => /timertest|RestTimer|AndroidRuntime/.test(l)).slice(-60).join('\n');
  console.log('FAIL ' + e.stack + '\n' + mine + '\n--- crashes\n' + sh('logcat', '-d', '-b', 'crash')); process.exit(1);
});
