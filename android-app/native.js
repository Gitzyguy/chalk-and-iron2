/* Only in the Android app: tools/copy-web.js loads this before the page's own script. It gives index.html two things:
   - what Chrome has and Android's web view lacks: the share menu;
   - window.ChalkPhone, called PHONE in index.html: the rest alarm, backup folder, guides, updates and a second copy of the data.
   The other half of each is in android/app/src/main/java. */
(() => {
  'use strict';
  const {RestTimer, Phone, Updates} = Capacitor.Plugins;
  const SITE = 'https://gitzyguy.github.io/chalk-and-iron2/';
  const quiet = () => {};

  /* ---------- share menu ---------- */
  navigator.canShare = () => true;
  navigator.share = async ({title, text, url, files}) => {
    const f = files && files[0];
    const {sent} = await Phone.share({title, text: [text, url].filter(Boolean).join('\n'), ...(f ? {name: f.name, type: f.type, data: await f.text()} : {})});
    if (!sent) throw new DOMException('Closed without sharing', 'AbortError');   // as in Chrome
  };

  /* ---------- back button ---------- */
  /* MainActivity asks this first: true = a sheet was open and is now closed, false = leave the app. */
  window.chalkBack = () => { if (!document.querySelector('.sheet-bg')) return false; closeSheet(); return true; };

  /* ---------- keyboard ---------- */
  /* In Chrome the keyboard covers the tab bar and the rest timer. Here it would push them up, over what you are typing.
     MainActivity sets the class while the keyboard is open. */
  document.head.appendChild(document.createElement('style')).textContent = '.typing nav, .typing #rest {display: none}';

  /* ---------- guides ---------- */
  /* What sw.js does in a browser: the newest one from the web, or after 3 seconds the last one saved. */
  async function guide(file) {
    const saved = await caches.open('guides');
    const net = fetch(SITE + file, {cache: 'no-cache'}).then(async r => {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      await saved.put(file, r.clone());
      return r;
    });
    try { return await Promise.race([net, new Promise((_, no) => setTimeout(no, 3000, new Error('slow connection')))]); } catch (e) { net.catch(quiet); }
    /* The one that came with the app is newer if the app was updated since the last save. */
    const last = await saved.match(file), own = await fetch('./' + file);
    if (!last) return own;
    const day = async r => (await r.clone().json()).updated;
    return await day(last) >= await day(own) ? last : own;
  }

  /* ---------- updates ---------- */
  const newer = (a, b) => { const x = a.split('.'), y = b.split('.'); for (let i = 0; i < 3; i++) if (+x[i] !== +y[i]) return +x[i] > +y[i]; return false; };
  async function update(say, save) {
    let next;
    try { next = await Updates.check(); } catch (e) { return say('Could not reach GitHub. Check your connection and try again.'); }
    if (!newer(next.version, APP_VERSION)) return say('You are up to date (version ' + APP_VERSION + ').');
    const progress = await Updates.addListener('progress', p => say('Downloading version ' + next.version + ': ' + p.percent + '%'));
    try {
      await save();
      await Updates.install(next);
      say('Version ' + next.version + ' is ready. Tap Update when Android asks.');
    } catch (e) { say('The download did not finish. Try again.'); }
    progress.remove();
  }
  /* A web app updates itself; here someone has to tap. Say so once each time the app starts, and never during a workout. */
  addEventListener('load', () => setTimeout(async () => {
    try { const next = await Updates.check(); if (newer(next.version, APP_VERSION) && !CI.state.live) toast('Version ' + next.version + ' is out. Get it in Settings, Check for updates.', 5000); } catch (e) {}
  }, 4000));

  /* ---------- the second copy of the data ---------- */
  /* Android's web view keeps the page's data in a database of its own. This also writes it to a plain file, which is
     used if that database is ever lost, and which Android puts in the phone's Google backup. */
  let copy = null, copyTimer = 0;
  const writeCopy = () => {
    clearTimeout(copyTimer); copyTimer = 0;
    if (copy) { const data = JSON.stringify(copy); copy = null; Phone.keepCopy({data}).catch(quiet); }
  };

  let silent = false;      // already said that the media volume is off
  const phone = window.ChalkPhone = {
    site: SITE, guide, update,

    beeps: true,           // Android times the rest and beeps, so the page must not
    async rest(r) {
      try {
        if (!r) return void await RestTimer.cancel();
        const {volume} = await RestTimer.start(r);
        phone.beeps = true;
        if (volume > 0) silent = false;
        else if (r.sound && !silent) { silent = true; toast('Media volume is off. Turn it up, or you will not hear the beep.', 4000); }
      } catch (e) { phone.beeps = false; }
    },
    running: () => RestTimer.running().then(r => r.endAt > Date.now() ? r : null, () => null),

    folder: () => Phone.folder().then(f => f.name ? f : null, () => null),
    pickFolder: () => Phone.pickFolder().then(f => f.name ? f : null),
    forgetFolder: () => Phone.forgetFolder(),
    saveToFolder: (name, data) => Phone.saveToFolder({name, data}).then(() => true, () => false),

    /* Called on every save. The page also saves when it goes out of view; that one is written at once. */
    keepCopy(state) { copy = state; if (document.hidden) writeCopy(); else if (!copyTimer) copyTimer = setTimeout(writeCopy, 5000); },
    savedCopy: () => Phone.savedCopy().then(c => c.data ? JSON.parse(c.data) : null).catch(() => null)
  };
})();
