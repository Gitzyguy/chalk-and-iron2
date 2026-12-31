/* What the emulator tests share: the phone's screen, the app's page inside it, and what Android says about the app.
   .github/workflows/android.yml starts the emulator and installs the app first. */
const {execFileSync} = require('child_process'), fs = require('fs');
const APP = 'io.github.gitzyguy.chalkandiron';
let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + m); return !!c; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const adb = (...a) => execFileSync('adb', a, {encoding: 'utf8', maxBuffer: 1 << 26, timeout: 120000, stdio: ['ignore', 'pipe', 'pipe']}).trim();
const sh = (...a) => { try { return adb('shell', ...a); } catch (e) { return (e.stdout || '') + (e.stderr || ''); } };
const shot = name => fs.writeFileSync('shot-' + name.replace(/\W+/g, '-') + '.png', execFileSync('adb', ['exec-out', 'screencap', '-p'], {maxBuffer: 1 << 26}));
const api = +sh('getprop', 'ro.build.version.sdk');

/* A try that takes more than 8 seconds counts as a no: a question to the page can stay without an answer. */
async function waitFor(f, secs) {
  for (const end = Date.now() + secs * 1000; Date.now() < end; await sleep(400)) { try { if (await Promise.race([f(), sleep(8000)])) return true; } catch (e) {} }
  return false;
}
async function until(what, f, secs = 20) {
  if (await waitFor(f, secs)) return true;
  shot('stuck'); throw new Error('waited ' + secs + ' s for ' + what);
}

/* ---------- the screen, as a screen reader sees it ---------- */
function screen() { sh('uiautomator', 'dump', '/sdcard/ui.xml'); return sh('cat', '/sdcard/ui.xml'); }
/* Every place where a text, a label or the id of a field is, from top to bottom. `text` is a regular expression. */
const findAll = (text, seen = screen()) => [...seen.matchAll(new RegExp('(?:text|content-desc|resource-id)="(?:' + text + ')"[^>]*bounds="\\[(\\d+),(\\d+)\\]\\[(\\d+),(\\d+)\\]"', 'gi'))]
  .map(m => m.slice(1).map(Number)).filter(([x1, y1, x2, y2]) => y2 > y1).map(([x1, y1, x2, y2]) => ({x: (x1 + x2) >> 1, y: (y1 + y2) >> 1}));
/* The lowest of them. tries = 1: just look, and return null if it is not there. */
async function find(text, tries = 12) {
  let seen;
  for (let i = 0; i < tries; i++) {
    if (i) await sleep(700);
    const at = findAll(text, seen = screen()).pop(); if (at) return at;
  }
  if (tries === 1) return null;
  shot('not-found'); throw new Error('"' + text + '" is not on the screen: ' + texts(seen));
}
const texts = seen => [...new Set([...seen.matchAll(/(?:text|content-desc)="([^"]+)"/g)].map(m => m[1]))].join(' | ').slice(0, 1500) || seen.slice(0, 300);
const tapAt = p => sh('input', 'tap', p.x, p.y);
const tapText = async (text, tries) => tapAt(await find(text, tries));
const key = k => sh('input', 'keyevent', 'KEYCODE_' + k);
/* The screen that is in front, as package/activity. */
const front = () => (sh('dumpsys', 'activity', 'activities').match(/ResumedActivity[:=]\s*ActivityRecord\{\S+ \S+ (\S+)/) || [])[1] || '';

/* ---------- the app's page ---------- */
const pid = () => sh('pidof', APP);
/* Talks to the page the way Chrome's remote debugging does (test builds allow it). */
async function debug(talk) {
  adb('forward', 'tcp:9333', 'localabstract:webview_devtools_remote_' + pid());
  const tab = (await (await fetch('http://127.0.0.1:9333/json')).json()).find(t => t.type === 'page'), ws = new WebSocket(tab.webSocketDebuggerUrl), waiting = {};
  let n = 0;
  ws.onmessage = m => { const d = JSON.parse(m.data), w = waiting[d.id]; if (w) d.error ? w.fail(new Error(d.error.message)) : w.done(d.result); };
  ws.onclose = () => Object.values(waiting).forEach(w => w.fail(new Error('the page is gone')));
  await new Promise((done, fail) => { ws.onopen = done; ws.onerror = () => fail(new Error('no answer from the page')); });
  try { return await talk((method, params = {}) => new Promise((done, fail) => { waiting[++n] = {done, fail}; ws.send(JSON.stringify({id: n, method, params})); })); } finally { ws.close(); }
}
/* Runs something in the page and returns the result. */
const page = js => debug(async send => {
  const r = await send('Runtime.evaluate', {expression: js, returnByValue: true, awaitPromise: true, userGesture: true});
  if (r.exceptionDetails) throw new Error('in the page: ' + (r.exceptionDetails.exception || {}).description);
  return r.result.value;
});
/* Where something in the page is on the screen. */
let corner;
async function spot(css) {
  const at = () => page(`(() => { const e = document.querySelector(${JSON.stringify(css)}); if (!e) return null; const s = e.getBoundingClientRect(); if (s.top < 60 || s.bottom > innerHeight - 90) e.scrollIntoView({block: 'center'}); const r = e.getBoundingClientRect(); return [(r.left + r.right) / 2 * devicePixelRatio, (r.top + r.bottom) / 2 * devicePixelRatio]; })()`);
  if (!corner) { const m = screen().match(/class="android\.webkit\.WebView"[^>]*bounds="\[(\d+),(\d+)\]/); corner = {x: +m[1], y: +m[2]}; }
  let p = await at();
  for (let q; p && JSON.stringify(q = await at()) !== JSON.stringify(p); p = q) await sleep(150);      // until it stands still
  if (!p) { shot('not-found'); throw new Error(css + ' is not in the page'); }
  return {x: Math.round(corner.x + p[0]), y: Math.round(corner.y + p[1])};
}
const tap = async css => tapAt(await spot(css));
/* Taps until something comes of it: a tap can get lost while the screen is still changing. Returns when it was tapped. */
async function tapFor(css, what, came) {
  const p = typeof css === 'string' ? await spot(css) : css;
  for (let i = 0; i < 4; i++) { const t = Date.now(); tapAt(p); if (await waitFor(came, 5)) return t; }
  shot('stuck'); throw new Error('tapped 4 times for ' + what);
}
async function openApp() {
  key('WAKEUP'); sh('wm', 'dismiss-keyguard');
  let asked = 0;
  await until('the app to open', () => {
    // Again if nothing came of it: on its first boot an emulator can throw the home screen in front.
    if (Date.now() - asked > 6000) { asked = Date.now(); sh('am', 'start', '-n', APP + '/io.github.gitzyguy.chalkandiron.MainActivity'); }
    return page("!document.hidden && !!document.querySelector('.top')");
  }, 60);
  await sleep(500);
}
const goTo = tab => page(`document.querySelector('#nav [data-t="${tab}"]').click()`);     // today, history, body, program, settings
/* A new 5/3/1 program with every training max at 200, and its first workout on the screen. */
const startProgram = () => page("freshProgram(); S.programs[S.active].days.forEach(d => S.programs[S.active].tm[d.main] = 200); save(true).then(() => { tab = 'today'; render(); })");

/* Just after its first boot Android is busy, and slow at everything. Waits until that is over, 2 minutes at most. */
async function calm() {
  const cpu = () => sh('head', '-1', '/proc/stat').trim().split(/\s+/).slice(1, 9).map(Number), t = Date.now();
  let busy = 1;
  while (busy > .35 && Date.now() - t < 120000) { const a = cpu(); await sleep(4000); const d = cpu().map((v, i) => v - a[i]); busy = 1 - (d[3] + d[4]) / d.reduce((x, y) => x + y); }
  console.log('     calm after ' + Math.round((Date.now() - t) / 1000) + ' s: ' + Math.round(busy * 100) + '% busy');
}

/* ---------- what Android says about the app ---------- */
const notes = () => sh('cmd', 'notification', 'list');       // the notifications showing now
const crashes = () => { const c = sh('logcat', '-d', '-b', 'crash'); return c.includes(APP) ? c : ''; };

/* Runs one test file: prepares the phone, reports crashes and errors in the page, and sets the exit code. */
async function run(name, test) {
  const who = name + ', Android ' + sh('getprop', 'ro.build.version.release') + ' (API ' + api + ')';
  setTimeout(() => { shot('stuck'); console.log('FAIL stuck: still not done after 9 minutes\nin front: ' + front()); process.exit(1); }, 540000);
  try {
    console.log(who + ', web view ' + (sh('dumpsys', 'webviewupdate').match(/Current WebView package[^:]*: \(([^)]*)\)/) || [])[1]);
    sh('logcat', '-G', '16M'); sh('logcat', '-c'); sh('dumpsys', 'battery', 'unplug');
    // An emulator draws without a graphics chip. Animations would keep it too busy.
    for (const what of ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale']) sh('settings', 'put', 'global', what, '0');
    sh('settings', 'put', 'secure', 'immersive_mode_confirmations', 'confirmed');      // "Viewing full screen", shown once
    // Back to normal, if an earlier try stopped halfway.
    for (const c of ['am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS', 'svc wifi enable', 'svc data enable', 'settings put system font_scale 1.0', 'cmd notification set_dnd off', 'rm -f /sdcard/D*/chalk-and-iron-backup*']) sh(c);
    await calm(); await test();
    // [object Object]: a call to Android that failed, such as looking for updates without a connection. The app deals with those.
    const errors = sh('logcat', '-d', '-s', 'Capacitor/Console:E').split('\n').filter(l => / E Capacitor/.test(l) && !/Failed to load resource|Msg: \[object Object\]/.test(l));
    ok(!errors.length, 'no errors in the page' + errors.map(l => '\n     ' + l).join(''));
    ok(!crashes(), 'no crashes\n' + crashes());
  } catch (e) {
    fails++;
    const log = sh('logcat', '-d').split('\n').filter(l => /chalkandiron|RestTimer|Capacitor|AndroidRuntime: (FATAL|Process|java|\sat)/.test(l) && !/AppsFilter/.test(l)).slice(-60).join('\n');
    console.log('FAIL ' + e.stack + (e.cause ? '\n(' + e.cause + ')' : '') + '\nin front: ' + front() + '\n' + log + '\n--- crashes\n' + sh('logcat', '-d', '-b', 'crash'));
  }
  console.log(fails ? fails + ' FAILED: ' + who : 'ALL PASSED: ' + who);
  process.exit(fails ? 1 : 0);
}

module.exports = {APP, api, ok, sleep, adb, sh, shot, waitFor, until, screen, find, findAll, tapAt, tapText, texts, key, front, pid, debug, page, spot, tap, tapFor, openApp, goTo, startProgram, notes, crashes, run};
