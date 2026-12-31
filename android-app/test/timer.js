/* The rest timer, used the way a person would on an Android emulator: checks off a set, opens another app, locks the
   phone. It also listens to the emulator's speaker, so a beep only counts if it sounded.
     node test/timer.js speaker.raw            the short rests
     node test/timer.js speaker.raw long       the two long ones */
const fs = require('fs');
const {APP, api, ok, sleep, sh, shot, waitFor, until, find, tapAt, tapText, key, pid, page, spot, tap, tapFor, openApp, startProgram, notes, run} = require('./phone.js');
const RAW = process.argv[2], LONG = process.argv[3] === 'long', RATE = 44100;

/* ---------- what the phone and the app say ---------- */
const COUNTDOWN = '|' + APP + '|1|', REST_DONE = '|' + APP + '|2|';
const NEXT = 'Overhead Press · set W2 · 100 lb × 5';
const noteSays = text => sh('dumpsys', 'notification', '--noredact').split('NotificationRecord(').some(n => n.includes('pkg=' + APP) && n.includes(text));
const alarmSet = () => new RegExp('Alarm\\{[^\\n]*' + APP + '\\b').test(sh('dumpsys', 'alarm'));
const results = () => sh('logcat', '-d', '-s', 'RestTimer:I').split('\n').map(l => l.match(/done (\{.*\})/)).filter(Boolean).map(m => JSON.parse(m[1]));
/* How often the phone buzzed for the app. */
const buzzes = () => sh('dumpsys', 'vibrator_manager').split('\n').filter(l => l.includes(APP) && /finished|forwarded|ignored|cancelled/i.test(l)).length;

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
/* Did both beeps sound, at the right moment? `since` is when the set was checked off.
   With the screen on, the emulator is busy drawing and its make-believe sound card loses pieces of any sound (its own log
   says so). Then one of the two is enough, and Android's log has to show that nothing muted the other.
   On Android 16 that sound card now and then fails for seconds, which its own log also says. Then there is nothing to
   hear, so with `again` true this returns false, and the rest has to be repeated. */
function heardIt(since, secs, name, screenOn, again) {
  const b = beeps(Date.now() - since), total = b.reduce((sum, t) => sum + t.ms, 0), log = audioLog();
  const onTime = b.length > 0 && b[0].at > secs - .1 && b[0].at < secs + 1.5;
  const whole = b.length === 2 && b.every(t => t.ms > 150 && t.ms < 280) && Math.abs(b[1].at - b[0].at - .3) < .04;
  const good = onTime && (whole || screenOn && total > 120 && total < 500);
  if (!good && again && log.card.some(l => l.includes('pcm_writei failed'))) return false;
  ok(good, name + ': the speaker played ' + (whole ? 'both beeps in full' : JSON.stringify(b)) + (b.length ? ', ' + b[0].at + ' s after the tap' : ''));
  ok(log.player.length && !log.player.some(l => /duck|fading|muting|source:\s*(?!none)\S/.test(l)), name + ': Android did not mute, lower or fade it');
  if (!whole) console.log([...log.player, '-- the emulator\'s sound card', ...log.card].map(l => '     ' + l.trim().slice(0, 200)).join('\n'));
  return true;
}
/* What Android itself noted about the last beep, and about its sound card. */
function audioLog() {
  const uid = (sh('pm', 'list', 'packages', '-U', APP).match(new RegExp('package:' + APP + ' uid:(\\d+)')) || [])[1], audio = sh('dumpsys', 'audio').split('\n');
  const id = (audio.filter(l => l.includes('new player') && l.includes('uid/pid:' + uid + '/')).pop() || '').match(/piid:(\d+)/);
  const player = id ? audio.filter(l => new RegExp('piid:' + id[1] + '\\b').test(l)) : [];
  const began = ((player[0] || '').match(/\d\d-\d\d \d\d:\d\d:\d\d/) || ['99'])[0];
  const card = sh('logcat', '-d').split('\n').filter(l => /AudioFlinger|hardware\.audio/.test(l) && /pcm_|underrun|xrun|throttle/i.test(l) && l.slice(0, 14) >= began).slice(0, 8);
  return {player, card};
}

/* ---------- one rest ---------- */
const CHECK = si => `.chk[data-ei="0"][data-si="${si}"]`;       // the first warmup is 0, the first main set 3
/* Makes every rest `secs` long, unchecks all sets, then checks one off. `where` is where the phone should be at the end:
   "locked", "app" or "other"; null = the rest is skipped. sound: false = there should be no beep. */
async function rest(name, secs, where, meanwhile, {set = 0, sound = true, tries = 5} = {}) {
  await openApp();
  await page(`(() => {
    if (rest.end) stopRest();
    const r = S.settings.rest; r.warm = r.warmLast = r.between = ${secs}; r.main = r.acc = {easy: ${secs}, hard: ${secs} + 10, fail: ${secs}};
    L.ex.forEach(e => e.sets.forEach(s => { s.done = false; s.r = null; })); $('#toast').textContent = ''; render();
  })()`);
  const before = results().length, t0 = await tapFor(CHECK(set), 'a rest of ' + secs + ' s', () => page('rest.end > 0'));
  const extra = meanwhile && await meanwhile() || 0;            // seconds that were added meanwhile
  while (Date.now() < t0 + (secs + extra) * 1000 + 1500) await sleep(100);
  shot(name);
  await sleep(1500);
  const got = results().slice(before);
  if (!where || sound === false) ok(!beeps(Date.now() - t0).length, name + ': no beep');
  if (!where) return ok(!got.length, name + ': nothing happens at 0:00');
  const r = got[0] || {};
  ok(got.length === 1 && r.where === where && !r.error, name + ': ended once, seen as "' + r.where + '"' + (r.error ? ' ' + r.error : ''));
  ok(r.lateMs > -20 && r.lateMs < 1000, name + ': ' + r.lateMs + ' ms after 0:00');
  if (!sound || heardIt(t0, secs + extra, name, where !== 'locked', tries > 1)) return;
  console.log('     ' + name + ': the emulator\'s sound card failed, so listening to another rest');
  await rest(name, secs, where, {locked: lock, other: elsewhere}[where], {set, tries: tries - 1});
}
const lock = async () => { key('SLEEP'); await sleep(1500); };
const elsewhere = async () => { sh('am', 'start', '-a', 'android.settings.SETTINGS'); await sleep(2000); };
/* Sets the media volume, 0 to 15, and returns what the app then sees. With the phone's own buttons if the command is not there. */
async function volume(n) {
  sh('cmd', 'media_session', 'volume', '--stream', '3', '--set', String(n)); await openApp();
  const sees = () => page("Capacitor.Plugins.RestTimer.start({endAt: Date.now() + 60000, seconds: 60}).then(r => r.volume)");
  let v = await sees();
  for (let i = 0; i < 20 && v !== n; i++) { key(v > n ? 'VOLUME_DOWN' : 'VOLUME_UP'); await sleep(300); v = await sees(); }
  await page('PHONE.rest(null)'); await sleep(6000); return v;      // Android 16 shows its volume panel over the check boxes for a while
}

run('rest timer' + (LONG ? ', long rests' : ''), async () => {
  await openApp(); await startProgram(); await sleep(500); shot('workout');

  if (LONG) {
    sh('pm', 'grant', APP, 'android.permission.POST_NOTIFICATIONS');
    await rest('locked and idle', 180, 'locked', async () => {
      await lock();
      console.log('     sleep state: ' + sh('dumpsys', 'deviceidle', 'force-idle', 'deep').replace(/\n/g, ' ') + ' / light ' + sh('dumpsys', 'deviceidle', 'get', 'light') + ', deep ' + sh('dumpsys', 'deviceidle', 'get', 'deep'));
    });
    sh('dumpsys', 'deviceidle', 'unforce');

    await rest('swiped away', 90, 'other', async () => {
      /* The app's number on the recent list, if it is there. */
      const recent = () => (sh('dumpsys', 'activity', 'recents').match(new RegExp('Recent #\\d+: Task\\{\\w+ #(\\d+)[^\\n]*' + APP)) || [])[1];
      const id = recent();
      key('HOME'); await sleep(1000);
      sh('am', 'stack', 'remove', id);          // what the recent-apps screen does when you swipe an app away
      ok(id && await waitFor(() => !recent(), 15), 'swiped away: the app is off the recent list');
      await elsewhere();
    });
    await openApp(); ok(await page('S.active && L.ex[0].sets[0].done'), 'swiped away: the workout is still there, with the set checked off');
    return;
  }

  if (api >= 33) {
    await rest('first rest', 15, 'app', async () => {
      let allow; await until('the question about notifications', async () => allow = await find('Allow', 1)); shot('ask notifications');
      await sleep(2000); tapAt(allow);
      ok(await waitFor(() => notes().includes(COUNTDOWN), 5), 'first rest: asks for notifications once, then the countdown shows there');
    });
  }

  await rest('locked and closed by the phone', 15, 'locked', async () => {
    await lock(); const p = pid(); sh('run-as', APP, 'kill', '-9', p); sh('su', '0', 'kill', '-9', p); await sleep(2000);
    ok(p && pid() !== p, 'locked and closed by the phone: the app is gone (was ' + p + ', now ' + (pid() || 'none') + ')');
  });
  await openApp(); ok(await page('L.ex[0].sets[0].done && !rest.end'), 'locked and closed by the phone: the workout is still there, and no rest is running');

  const buzzed = buzzes();
  await rest('another app', 15, 'other', async () => {
    key('BACK'); await sleep(500); await elsewhere();
    const svc = sh('dumpsys', 'activity', 'services', APP);
    ok(/isForeground=true/.test(svc), 'another app: the timer runs as a foreground service');
    ok(notes().includes(COUNTDOWN) && alarmSet(), 'another app: the countdown is in the notifications and the alarm is set');
    ok(noteSays(NEXT), 'another app: the countdown says what is next');
  });
  ok(notes().includes(REST_DONE) && !notes().includes(COUNTDOWN) && noteSays(NEXT), 'another app: "Rest done" replaced it, with the next set');
  ok(buzzes() > buzzed, 'another app: the phone buzzed');
  await openApp(); ok(await waitFor(() => !notes().includes(REST_DONE), 5), 'another app: opening the app clears "Rest done"');

  await rest('app open', 15, 'app');                  // beeps() would also notice a second beep, from the page
  ok(await page("$('#toast').textContent === 'Rest done. Next set.' && !rest.end"), 'app open: the page says the rest is over');

  await rest('harder than expected', 15, 'locked', async () => { await sleep(3000); await tap('#restEff [data-eff=hard]'); await lock(); return 10; }, {set: 3});

  sh('cmd', 'notification', 'set_dnd', 'priority');
  await rest('Do Not Disturb', 15, 'locked', lock);
  sh('cmd', 'notification', 'set_dnd', 'off');

  await rest('skip', 15, null, async () => {
    await sleep(2000); await tap('.rx[data-act=restSkip]'); await sleep(1000);
    ok(!/isForeground=true/.test(sh('dumpsys', 'activity', 'services', APP)) && !notes().includes(APP) && !alarmSet(), 'skip: no countdown, alarm or service left');
  });

  const before = buzzes();
  await page('S.settings.sound = false'); await rest('beep off in Settings', 15, 'locked', lock, {sound: false}); await openApp(); await page('S.settings.sound = true');
  ok(buzzes() > before, 'beep off in Settings: the phone still buzzes');

  const off = await volume(0); ok(off === 0, 'media volume off: the app sees volume ' + off);
  await page("rest.end && stopRest(); $('#toast').textContent = ''"); await tap(CHECK(1));
  ok(await waitFor(() => page("/Media volume is off/.test($('#toast').textContent)"), 5), 'media volume off: the app says so'); await sleep(1000); shot('volume off');
  await tap('.rx[data-act=restSkip]'); const on = await volume(8); ok(on === 8, 'media volume on: the app sees volume ' + on);
  await page("$('#toast').textContent = ''"); await tap(CHECK(2)); await sleep(1500);
  ok(await page("rest.end > 0 && !/Media volume/.test($('#toast').textContent)"), 'media volume on: and says nothing about it'); await tap('.rx[data-act=restSkip]');

  if (api >= 33) {
    sh('pm', 'revoke', APP, 'android.permission.POST_NOTIFICATIONS'); sh('pm', 'clear-permission-flags', APP, 'android.permission.POST_NOTIFICATIONS', 'user-set', 'user-fixed');
    await rest('notifications refused', 15, 'locked', async () => { await tapText('Don.t allow'); await sleep(1000); await lock(); });
  }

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
});
