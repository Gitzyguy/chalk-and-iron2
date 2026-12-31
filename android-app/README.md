# Android app

The web app (`../index.html`) in an Android app of its own, made with [Capacitor](https://capacitorjs.com). How to install and use it is in the [main README](../README.md#android-app).

**It is the same page.** `tools/copy-web.js` copies `index.html` into the app and adds one line that loads `native.js` first. That file gives the page what Android's web view lacks and sets `window.ChalkPhone`, which `index.html` calls `PHONE`. In a browser `PHONE` is null. So change the app in `index.html`, once, for both.

| File | What it does |
|---|---|
| `native.js` | The page's side: rest timer, sharing, backup folder, guides, updates, back button |
| `android/app/src/main/java/.../RestTimer.java` | The rest timer. How it works, and why, is explained at the top |
| `.../PhonePlugin.java` | Share menu, backup folder, second copy of the data |
| `.../UpdatesPlugin.java` | Finds, downloads and checks a new version, then hands it to Android |
| `.../MainActivity.java`, `FullScreenVideo.java` | The screen itself: back button, keyboard, full screen videos |
| `test/` | What GitHub does with the app on emulators: `timer.js` (listens to the speaker), `data.js`, `app.js` |
| `tools/render-beep.js` | Records the beep from `index.html`. Run it again if the beep there changes |
| `signing-cert.pem` | The public half of the signing key |

## Building and publishing

`../.github/workflows/android.yml` runs on every push to `main` that changes the app, and to the branch `android-app`. It builds the app, signs it and uses it on four Android versions. From `main` it then publishes the version, if that number is new. An emulator can fail for no good reason, even with the second try each test gets; then open the run on GitHub and choose **Re-run failed jobs**. With Node 24, Java 21 and the Android SDK you can build it yourself: `npm ci && npm run sync && cd android && ./gradlew assembleDebug`.

- **The signing key** is the secret `ANDROID_SIGNING_KEY` of this repository; the owner keeps a copy. Android only accepts an update that is signed with the same key, so if both are lost, the app has to be removed, installed again and restored from a backup. Never put the key in this repository or in a log.
- **Never change** the app ID (`io.github.gitzyguy.chalkandiron`), the signing key or the page's address (`https://localhost`, Capacitor's default). Your data is tied to all three.
- **Do not raise** `targetSdkVersion` to 37 without reading the note in `android/variables.gradle`: it can silence the beep.
