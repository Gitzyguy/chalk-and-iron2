# Android app

For now this is only the **rest timer test**: one screen that finds out whether a rest ends on time, with the usual beep, while another app is open or the phone is locked. It is a separate app with its own ID and does not touch the web app or its data. If it works, the web app moves in here.

How the timer works, and why, is at the top of `RestTimer.java`.

- **Build:** GitHub builds it on every push to `android-timer-test` (`.github/workflows/android.yml`). With Node 24, Java 21 and the Android SDK you can also run `npm ci && npx cap sync android && cd android && ./gradlew assembleDebug`.
- **Test:** the same workflow runs `test/emulator.test.js` on Android 12, 14, 16 and 17. It locks the phone, closes the app during a rest, and records the speaker to check the beep.
- **Download:** only a build that passes all of that replaces the one on the Releases page.
- **Beep:** `node tools/render-beep.js` records it from `index.html`. Run it again if the beep there changes.
- **Signing:** each test build is signed with a throwaway key, so uninstall the old test before installing a new one. The real app needs one permanent key, kept in GitHub's secrets and never in this public repo.
