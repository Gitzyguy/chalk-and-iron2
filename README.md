# Chalk & Iron

A workout tracker for 5/3/1 and other strength programs. It works offline and keeps all your data on your phone. There are two ways to use it, with the same screens: as a web app, or as an [Android app](#android-app).

Version 3.19.1

## What it does

- **Workout screen**
  - Fills in today's weights from your training max or your last session.
  - Shows the plates to load per side, using only plates you own. Keeps a 45 on the bottom when it can; tap the plates under a set to load it another way.
  - Rest timer that adjusts to how hard the set felt (Easy, Hard, Fail), warmup sets, AMRAP sets. In the Android app it beeps on time with the screen off or another app open. In the web app, **Settings > Same beep in other apps** saves the beep as a sound file to use as the app's Android notification sound.
  - Change your training max mid-workout and the remaining sets update.
  - Celebrates wins: a PR tag and a short note when a set beats your best reps at that weight, your heaviest weight or your best estimated max; when every set hits the top of the range it says the weight goes up next time; when the weight holds it tells you if you did more reps or more volume than last time. Saving a workout shows today's PRs and your weeks in a row. Turn it off in Settings.
- **Plateau check**
  - Flags main lifts that have stopped going up (Workout screen and History).
  - Compares your best estimated max from AMRAP sets over the last 8 weeks with the 8 weeks before, and says what to change: reset the training max, add First Set Last, train it twice a week, or hold during a cut. One tap applies it.
  - Miss a + set and the app offers a lower training max right after the workout. During a cut, a lift goes up at the end of a cycle only if every + set beat its target by 3 or more reps.
- **First Set Last** (Program screen): 3x5 or 5x5 after the main lift, on the days you pick. Keep all accessories or replace one; the recommended one repeats that day's main movement. Removing it puts the accessory back.
- **Milestones**: a short chime the first time you hit a round number on bench, squat, deadlift or overhead press (225, 315...). Listed quietly on each lift's history page.
- **Programs**
  - Your own programs: HulkFit Plan A v2, HulkFit Plan B v2, Bodybuilder 5/3/1 No Leg Press, GreySkull LP Phraks.
  - 10 templates: 5/3/1 Boring But Big, 5/3/1 First Set Last, 5/3/1 Triumvirate, 5/3/1 for Beginners, GZCLP, 5x5 Linear, PHUL, Upper/Lower Hypertrophy, Bodybuilding Split, Push/Pull/Legs.
  - Each exercise can use a rep range, the 5/3/1 wave, First Set Last, or a fixed % of training max. Each can also have a last set AMRAP, warmups and its own weight step.
- **History**
  - Every workout, with editing.
  - Every exercise, with an estimated 1 rep max chart, PRs and all past sets.
- **Body**
  - Weigh-ins and a smoothed trend.
  - Phases: cut, maintain, lean gain, recomp.
  - Maintenance calories worked out from your data, and calorie targets for each phase.
  - Abs weight range estimate.
  - **Eating out:** a restaurant guide for Frisco and Plano. Right under the weigh-in. Top picks under a fat limit, search, and each restaurant's tested meals, tips and items, with tiles for calories, protein, fat and carbs, a Lean score (protein per 100 kcal, higher is leaner) and exactly what to order. Star foods to keep them in Favorites. Updated weekly from the Eat Out Macro Guide Sheet and saved for offline use.
- **Exercise library**
  - About 75 exercises for a home gym with a rack, barbell, hex bar, EZ bar, dumbbells, adjustable bench, a cable with low and high pulley, chin-up bar, dips and ab wheel.
  - Each one has a short form cue and a form video or a YouTube search.
- **Help**: tap **?** on any screen.

## Files

| File | Purpose |
|---|---|
| `index.html` | The whole app |
| `manifest.webmanifest` | App name and icons, so Chrome can install it |
| `sw.js` | Offline support and updates |
| `food.webmanifest` | Home-screen manifest for Food mode (?food) |
| `home.json` | Cook at home recipes and foods, built from tools/home-src.js |
| `eatout.json` | The eating out guide's data, rebuilt each week from the Sheet |
| `tools/eatout-renamed.json` | Old and new names of guide items, so a starred item follows its new name |
| `tools/build-eatout.js`, `tools/check-eatout.js` | Build `eatout.json` from the Sheet and check it before it is published (not used by the app) |
| `tools/publish-eatout.md` | How guide changes get from the Sheet to the app: one publisher rebuilds the whole file from the Sheet, so nothing gets stranded |
| `tools/eatout-report.js` | Lists gaps in the guide for the next update: places with no tested meals, missing costs, items never rechecked |
| `android-app/`, `.github/workflows/android.yml` | The Android app around `index.html`, and how GitHub builds, tests and publishes it ([more](android-app/README.md)) |
| `tests/` | Browser tests: `node tests/run-all.js` (needs Node and Playwright with Chromium; not used by the app) |
| `icon-192.png`, `icon-512.png`, `maskable-512.png` | App icons |
| `README.md` | This guide |

Every app file must sit at the top level of the repository (`tools/`, `tests/` and `android-app/` are not part of the web app). If the icons are missing, Chrome says the app cannot be installed.

## First install (GitHub Pages)

1. Create a repository, for example `chalk-and-iron`.
2. Go to **Add file > Upload files**, select all the files above, and commit.
3. Go to **Settings > Pages > Deploy from a branch > main > / (root) > Save**.
4. Wait 1 to 2 minutes. Then open `https://<username>.github.io/chalk-and-iron/` in Chrome on your phone.
5. Tap **⋮ > Install app**.
6. In the app, go to **Settings > Restore** and pick your backup file (`chalk-and-iron-backup-<date>.json`, or an older `chalk-and-iron-history-v*.json`).
7. To add another of your programs, go to **Program > + Add program > Your programs**.

**Do not upload your history or backup files to GitHub.** A public repository would show your data to anyone.

## Updating to a new version

1. Upload the new `index.html` and `sw.js`, plus any other changed files, replacing the old ones. Commit.
2. Wait 1 to 2 minutes. Then in the app go to **Settings > Check for updates**. It updates and reloads, and your data is not touched.

The version number is shown in Settings and at the end of the help guide. Downloads are named with the version, for example `chalk-and-iron-app-v3.3.0.zip`. Backups are named `chalk-and-iron-backup-<date>.json`.

## Android app

The same app, installed like any other. It does what a web app cannot do on Android: the rest timer beeps on time with the screen off or another app open, and the backup folder never asks again.

- **Install:** on the phone, download [chalk-and-iron.apk](https://github.com/Gitzyguy/chalk-and-iron2/releases/latest/download/chalk-and-iron.apk) and open it. The first time, Android asks you to allow installs from Chrome.
- **Move your data:** in the web app tap **Settings > Back up now**. In the Android app tap **Restore from backup file** and pick that file. The two do not share data after that, so use only one. Remove the web app once your workout count and training maxes match.
- **Updates:** the app says when there is a new version. **Settings > Check for updates** downloads it, and Android asks before it installs it. The eating out guide updates by itself.
- **From March 2027** Android blocks installs and updates of apps from developers who are not registered with Google, like this one, until you turn on its *advanced flow* on the phone. An app that is already installed keeps working. You set it up once: turn on developer mode, start the setup, restart the phone, wait a day, confirm. Google explains it [here](https://developer.android.com/developer-verification/guides/faq).
- **Publishing a new version:** raise `APP_VERSION` in `index.html`. For every new number on `main`, GitHub builds the app, tries it on Android 12, 14, 16 and 17 and puts it on the [Releases page](https://github.com/Gitzyguy/chalk-and-iron2/releases).

## Your data

- **Where it's stored:** only on your phone. The web app keeps it in Chrome's storage and asks Chrome to protect it from automatic clearing. The Android app has its own storage plus a second copy, which is also part of the phone's Google backup if you have that turned on.
- **Backing up:** after each workout the app asks to back up (pick Google Drive in the share menu). **Settings > Back up now** does the same any time. A backup file is the only copy that survives clearing Chrome's data or losing the phone.
- **Backup folder:** in **Settings > Your data > Backup folder**, choose a folder once and every backup saves there with no share menu. Pick a folder that your phone copies to the cloud; a folder only on the phone is lost with the phone. The web app may ask you to allow the folder again after a restart.
- **Restoring:**
  - **Merge** adds anything new and never changes or removes what is on the phone.
  - **Replace** wipes the phone and uses the file. Only use Replace when moving to a new phone.
- **Uninstalling or clearing Chrome:** removing the app deletes its data. For the web app, so does clearing Chrome's **Cookies and site data**. Clearing only **Cached images and files** is safe. Back up first.
- **If the app cannot read your data:** it says so and saves nothing until you choose to try again, save a copy, restore or start over.

## Troubleshooting

| Problem | Fix |
|---|---|
| "This app cannot be installed" | Check that all files, including the 3 icons, are at the top level of the repository. Then reload in Chrome (not inside the Gmail or GitHub app). |
| Weights look wrong | Check the training max (Workout screen top card, or Program) and your bar weights in Settings. |
| Wrong day or week | Tap **Change** on the Workout screen. |
| Update not showing | Wait 2 minutes after uploading, then tap **Check for updates**. Or close the app fully and reopen it twice. |
| All workouts gone, "Let's get set up" screen | Chrome's site data was cleared. Tap **Restore from backup file** and pick your latest backup. |
| Rest timer quiet with screen off | A web app cannot beep reliably when the phone is locked. The [Android app](#android-app) can. |
| No beep in the Android app | It uses the media volume. The app says so when that is off. |

## Version history

- **3.19.1**
  - Body tab, pace card: shows your average since the phase began next to the last 3 weeks.
  - It only says Too slow or Too fast when the gap is bigger than your normal scale swings. Until then it says **Too close to call** and leaves your calories alone.
  - Lean gain: the Too slow and Too fast tags were swapped. Fixed.
- **3.19.0**
  - Phase alerts: the app now tells you when to stop cutting, hold, or gain. It pops up when you open the app or save a weigh-in, and stays as a banner on the Workout screen until you answer it. Before, this was only a line at the bottom of the Body tab.
  - Body tab, **Next alert** shows what the app is waiting for, and says so if body fat % or a phase is missing.
  - Saving the same phase again (to change the cut pace, for example) no longer restarts its week count.
  - Body tab, Phases: each phase now has **Edit** (type, pace and start date) and **✕** to delete it.
  - The 12 week advice now matches the studies: a break makes a cut easier, it does not add fat loss or strength.

- **3.18.0**
  - Android app: the same app, installed like any other. The rest timer beeps on time with the screen off or another app open and shows the countdown and the next set in the notifications. The backup folder is picked once and never asks again. New versions come from **Check for updates**.
  - The web app works as before.

- **3.17.1**
  - Settings, Same beep in other apps: saves the rest beep as a sound file, to use as the app's notification sound.

- **3.17.0**
  - Tap the plates under a set to load that weight another way. The sets after it follow, and Back to automatic undoes it. Automatic now keeps a 45 on the bottom unless that costs clearly more plate changes.

- **3.16.0**
  - Fix: on Android, opening the Food mode link once made the full app's own icon start in Food mode. The saved mark is now used on iPhone only, and phones that already have it are repaired on the next start. Food mode also shows Open the full app on a phone that has workout data.
  - Foods to leave out: a short list per phone (shrimp, fish, pork, beef, eggs, mushrooms or anything typed in). Those foods stop showing in Eating out and Cook at home, with a line saying how many are hidden. Favorites stay, and a family plan dinner stays when that person's own plate is free of the food. It is for taste, not allergies.
  - Cook at home: a Recommended order by default. It starts with dinners, then lunches, breakfasts, snacks and single foods, counts a real meal size, and lets the main proteins take turns, so shrimp and plain egg whites no longer fill the top.
  - Food mode: the family plan shows the adult plate as your plate. Daily targets moved into their own small sheet.
  - Eating out: the Breakfast chip puts breakfast dishes first. A starred item that gets a new name in the guide keeps its star.
  - Eating out guide: every order script was checked, about 180 were rewritten to say what is counted, and three places that closed or left Texas moved to the Sheet's Closed places tab (Zoës Kitchen, Salad and Go, On The Border).
  - Cook at home data: canned beans are counted drained, raw potatoes as raw, canned tuna and hummus use current values, and every recipe says how much of each can or cup to use. 10 more recipes and 8 store-bought items with label numbers.
  - The How it's calculated link now works in Cook at home.

- **3.15.5**
  - Eating out: new default order, Recommended. It weighs the Lean score (capped, so plain chicken breast or turkey by the pound does not win on that alone), a real meal size (400 to 800 kcal), published numbers over estimates and a plate with some carbs, and shows one pick per place. Most protein per kcal, Lowest fat and Lowest cost are still there.
  - Food mode: daily targets are optional and tucked into a small collapsed line under the two sections, with a Clear button.

- **3.15.4**
  - Food mode on iPhone: Add to Home Screen from the ?food link now makes a C&I Food icon that opens Food mode (it opened the full app before). The page writes the Food manifest and title into the HTML as it loads instead of swapping them afterwards, and a Food icon remembers its mode.

- **3.15.3**
  - Cook at home: 10 more lunches and dinners (Greek chicken wraps, lighter tuna sandwich, salmon rice bowls, shrimp fajita bowls, turkey and bean chili, stuffed peppers, BBQ chicken baked potatoes, sweet potato turkey hash, pork carnitas bowls, burrito bowl salad). USDA values.

- **3.15.2**
  - Cook at home: 10 more meals (protein French toast, freezer breakfast burritos, chicken burrito bowl meal prep, sheet-pan salmon, turkey taco lettuce wraps, ground beef and broccoli, chicken vegetable soup, egg white omelet, Cajun shrimp skillet, lighter chicken parmesan). USDA values.

- **3.15.1**
  - Cook at home: 20 more snacks (shakes, dips, rice cake stacks, egg white bites, yogurt bark and more) and 10 more grab-and-go foods (string cheese, jerky, smoked salmon, skim milk, almonds, popcorn, pretzels, fruit, baby carrots). USDA values.

- **3.15.0**
  - Food mode: the app opened with ?food (for example https://gitzyguy.github.io/chalk-and-iron2/?food) shows only Eating out and Cook at home, with no workout tabs, as its own home-screen app named C&I Food. It asks for that person's own calorie, protein and fat targets, and every tile uses them. Favorites and targets stay on that phone; it reads the same guide and recipes. The Body tab has a Share link for it.
  - Cook at home: drumsticks with skin on, next to skin off.

- **3.14.0**
  - Cook at home: 20 more recipes (55 in all, plus 10 grab-and-go foods), including air fryer sweet potato cubes with cinnamon Greek yogurt, egg muffins, white chicken chili, turkey meatballs, Korean-style beef bowls, smoked turkey breast and chicken shawarma bowls.
  - Your two-week family dinner plan is in Cook at home (category Your 2-week plan): all 13 dinners with their plates for you, Mom and each kid, who gets what, the household ingredients and the steps.
  - Every recipe now lists Your serving: the grams of each ingredient on one plate, next to the whole batch.
  - Copy recipe and Share on each recipe, and Copy all for the list on screen, as plain text you can text or paste.

- **3.13.0**
  - Cook at home: a recipe list under Eating out on the Body tab, with the same tiles, Lean score, favorites and search. 22 recipes (grill, smoker, oven, air fryer, Instant Pot, rice cooker) and 10 grab-and-go foods, filtered by category (Grab and go, Breakfast, Snack, Meal prep, Weeknight dinner, Family dinner) and by gear. Numbers are one adult serving; each recipe also shows the whole batch, how it feeds the family (two adults and two kids), and a tip for your plate.
  - Every number is summed by weight from USDA FoodData Central (SR Legacy) values per 100 g in tools/home-src.js; node tools/build-home.js rebuilds home.json. Packaged foods vary by brand, so their notes say to check the label.

- **3.12.0**
  - Eating out: filter places by style (Quick eats, Fast casual, Sit-down, Coffee & smoothies) and by meal time (Breakfast, Lunch, Dinner, Snack). The two chip rows replace Usual and Fast food, apply to Top picks and Places, and each place shows its style and times. They come from the Restaurants tab's new Style (G) and Meals (H) columns; a place without them is guessed from its type.
  - Eating out: 80 more places, for 182 in all. 71 use published numbers (Nutritionix listings of each chain's data, or the chain's own guide for Bar Louie and Grimaldi's); 9 local or regional places that publish nothing (Saltgrass, Tacodeli, Rusty Taco, Rudy's, Spring Creek, Pappasito's, Mi Cocina, Lupe Tortilla, Pappadeaux) are labeled estimates built from USDA values, with the portion each one assumes.
  - Tools: build-eatout.js reads Style and Meals; check-eatout.js checks their values and warns when a place has none.

- **3.11.4**
  - Eating out: tested meals keep their short title again, and the full order script shows under Order this meal, the same way items have a name and a How to order. The Meals tab has a new How to order column (O); meals without one show their title as before. Sheet revision 77.
- **3.11.3**
  - Eating out: every order script now says exactly what to ask for, so nothing is left to interpretation: the exact menu name and size, the bread, sauce and toppings when the source lists them, and what to say no to (sides, dips, cheese, extra sauce). 107 items and 33 tested meals were rewritten; meals built from items now use those items' scripts. No numbers changed. Sheet revision 76.
  - Eating out: a favorite meal is kept when its order wording changes (it moves to that place's meal when the place has one).
  - Tools: build-eatout.js reads both shapes of saved Sheet reads.
- **3.10.0**
  - Workout: a gold **PR** tag and a short note when a checked set is a rep PR (more reps than ever at that weight or heavier), your heaviest weight ever, or your best estimated max ever.
  - Workout: when an accessory's last set is checked and every set hit the top of the range, a note says so and gives next time's weight ("Every set hit 10. Next time: 55 lb"). If the weight holds, it says when you did more reps or more total volume than last time; 5/3/1 lifts compare with the same week last cycle.
  - Finish: the finish sheet and the save note count today's PRs, and the save note shows how many weeks in a row you have trained.
  - Settings, Workout: **Celebrate PRs and progress** turns these off.

- **3.9.4**
  - Find a meal: Top picks now starts with Best meals (complete tested orders, at least 35 g protein) before Best single items, so a 130 kcal side no longer tops the list.
  - Find a meal: price chips (Any price, Under $12, Under $18) next to the fat limit.
  - Search matches every word you type across the place, name, type and order text, finds tested meals too, and ignores plurals (tacos finds taco).
  - Places list shows how many tested meals a place has and its best main with its price tier (never a side or add-on).
  - Workout: on an AMRAP day, a line under your bests says how many reps at today's weight beat your 8-week best (for example "To beat it today 170×10"). Best and heaviest phrases no longer break across lines.
  - Settings: the Load the pin choice no longer cuts off its text.
  - Data safety: a cut pace in an edited or foreign backup that is not one of the three choices is snapped to the nearest one, instead of giving targets of minus thousands of calories.
  - Eating out: 28 more tested meals, one for each place that had none and can reach 30 g protein, built only from that place's items in the guide (for example El Pollo Loco 2 fire-grilled breasts, 68 g protein for 400 kcal). Sheet revision 66.
  - History: a workout's top set no longer repeats the exercise name when it matches the day ("Top set 170×8+"), and deload workouts are marked.
  - Rest timer: the next-set line no longer says BW (bodyweight) for a weighted exercise that has no weight on file yet; it shows "? × 12-15", like the set rows.
  - Program: a day with no extra exercises no longer shows an empty table header.
  - Tests: browser tests now live in `tests/`; run them all with `node tests/run-all.js`. A new test logs a workout, backs up, erases, restores and merges, and checks nothing is lost.
  - Eating out: 15 items rechecked against their sources (Hopdoddy, 54th Street, First Watch, Shake Shack, Freebirds, Wings Over, Panda Express). Two changed: Wings Over 5 grilled tenders 450 to 485 kcal, Freebirds Chicken Bowl 520 to 515 kcal; the meals built from them are updated. Sheet revision 67.
  - Tools: check-eatout.js fails on duplicate meal ranks or a place with no items and warns on missing costs; new eatout-report.js lists gaps for the next guide update.
- **3.9.3**
  - Workout: when your last session was a deload, the exercise card shows your last full week instead and notes the deload. New line under it: best AMRAP set of the last 8 weeks and heaviest set ever.
  - Eating out: every item and meal shows an estimated cost ($, $$ or $$$ with a dollar range, before tax and tip), plus a Lowest cost sort. Map on each restaurant opens the nearest location to Main and Preston, Frisco.
  - Eating out: 3 more tested meals from the Sheet (Taco Cabana, Fuzzy's Taco Shop, Golden Chick). Sheet revision 64, which adds the Est. cost column.
  - Eating out: 99 Ranch Market (roast meat counter, hot deli and store picks: 13 items, 3 meals) and Golden Chick Nashville Hot tenders (2 meals). All estimates, since neither publishes these numbers. Sheet revision 65.
- **3.9.2**
  - Eating out: 6 new restaurants (Salata, Panera Bread, Texas Roadhouse, Sweetgreen, Qdoba, Zoës Kitchen) and 18 new items. Updated from the Eat Out Macro Guide Sheet (revision 34).
- **3.9.1**
  - Deload week accessories are now a choice in Settings: Half the reps (same sets), Half the sets, or Full workload. Your old setting carries over (it halved the sets); pick Half the reps if that is how you deload.
  - Fixed: a deload week no longer raises (or drops) an accessory weight, and the week after a deload picks up from your last full week instead of the light deload numbers.
  - Deload week shows a clear note at the top of the Workout screen.
  - Upcoming: a button on the Workout screen shows your next workouts for the rest of the cycle, with main lift weights from your training maxes and accessory sets, reps and weights.
- **3.9.0**
  - Feels more like an app: anything you can tap now looks tappable (orange border, underline, ▾ or ›), and long explanations moved behind small **i** buttons.
  - Rest timer: a bigger banner with the time left and your next set (exercise, set, weight and reps). Coming back to the app makes it pulse; if rest ended while you were away it stays up in green until you check the next set.
  - Last session chips: sets that missed their reps show in red, AMRAP sets that beat the target in green.
  - Bar button on each exercise reads "Bar: 45 lb ▾" and sits next to the exercise name; the bar weight box is first when it opens.
  - Top of each exercise: the training max is centered on its own line, and your last session sits on one centered line below it.
  - Body tab: the weigh-in folds into one line once today is logged (tap to open it any time).
  - Starting calorie estimate: add your stats (sex, age, height) and the app estimates maintenance and daily targets until 2 weeks of weigh-ins give the real number, with a Use as my targets button.
- **3.8.2**
  - Favorites: tap ☆ on any food or meal in Eating out. Favorites show first in Find a meal, the Eating out bar shows how many you have, and they are saved in your backups.
  - Lean score explained: each item's details show its own math (protein ÷ calories × 100), and a How it's calculated button explains the scale.
  - Item details: the link now reads Details, and the confusing "Built to order" line is gone (the order already lists everything).
- **3.8.1**
  - Eating out sits right under the weigh-in, so Find a meal is one tap away.
  - Full names, no more cut-off text. Each item shows big tiles for calories, protein, fat and carbs with their share of today, and fat turns gold when it is high.
  - Lean score explained: grams of protein per 100 kcal, higher is leaner.
  - Tap an item for exactly what to order, what it comes with (from the chain's own menu where it lists it), whether sauce is counted, what pairs well, notes and the source.
  - The guide's order text was rewritten for 89 items.
- **3.8.0**
  - Body tab: new **Eating out** section. Tap Find a meal for top picks under a fat limit (15, 20 or 25 g), search any place or food, or open a restaurant for its tested meals, ordering tip, what to avoid and every item on file.
  - Each row shows calories as a share of today (training or rest day), protein, fat against your 65 g and carbs. Tap it for how to order, notes, whether sauce is counted, and the source.
  - The guide is a separate file, `eatout.json`, so the weekly update reaches the app without a new version. It works offline once loaded.
- **3.7.2**
  - Body tab: Import file now takes Excel (.xlsx) as well as CSV, so Arboleaf's export works as it is. Readings from noon on are marked and skipped unless you turn that off.
  - Weekly averages: see every week you saved, edit or delete it, and see whether it counts toward your maintenance estimate and why.
  - A weekly average always lands on its Monday, and the app shows the old number before replacing one. Older entries on other days are marked Fix date and are not changed for you.
  - The maintenance card shows the dates it covers and how many of those days use your averages.
- **3.7.1**
  - Accessory rest is back to 0:45 / 1:00 / 1:30. 3.7.0 changed Easy to 1:00 by mistake; if yours is still 1:00 it goes back to 0:45.
  - New rest between exercises, 1:00, in Settings. Easy, Hard and Fail are still saved for that set but do not change the 1:00.
  - Pulley pin loads per side by default (equal plates on both sides) or as a single stack, set in Settings or on any exercise. The weight you log is still the total.
  - Deadlifts and rows load as much bumper weight as fits, with steel only to finish, and bumpers always on the inside.
  - Back to: when you look at another exercise, one tap returns you to the set you are on.
  - Options on each exercise changes sets, reps, weight step and rest times, for this workout or always.
  - Body tab: Import CSV for Cronometer weekly averages and weigh-ins, with a preview.
  - Notify me in other apps (Settings, off until you turn it on): a notification when rest ends. Android can pause web apps, so it may be late.
- **3.7.0**
  - One exercise at a time: the Workout screen shows only the exercise you are on and moves to the next one when its last set is checked. The main lift's warmups and work sets stay on one card. Tap a name in the row at the top, or the buttons under the card, to go back or skip ahead, or Show all for the whole day. Turn it off in Settings, Workout.
  - Minus and plus buttons beside the reps change them by one, so you do not have to type a missed or extra rep.
  - Rest: 1:30 after the last warmup before the first work set (new setting, "After last warmup"), and accessory Easy rest is now 1:00 (changed from 0:45 if you still had the old default).
  - The rest-done alert is one double beep and two short vibrations instead of six beeps.
- **3.6.2**
  - After each workout the app asks to back up, so a backup is always one tap away. Turn it off in Settings, Your data.
  - An empty app can no longer save over your data, and if the app cannot read your data it says so and saves nothing until you choose what to do.
  - Settings, Help and this guide explain that clearing Chrome's "Cookies and site data" deletes your workouts.
- **3.6.1**
  - Fixed: after a cycle, training maxes were suggested to go up even for lifts with no AMRAP sets logged. They now hold.
  - Fixed: workouts are dated when you started them, not when you tapped Finish.
  - Fixed: setting a rest time to 0 now turns that timer off (it used to become 1:00).
  - Help guide and Settings updated to match.
  - Offline: the app opens from its saved copy after 3 seconds on a weak connection, and a server error page can no longer replace the saved app.
- **3.6.0**
  - Cable exercises show the plates to stack on the pulley's loading pin (starts at 0), for example 25 lb = 10 · 10 · 2.5 · 2.5 on pin. Which plates fit the pin is in Settings.
  - The bar button on each exercise picks barbell, hex, EZ, pulley pin, another bar weight or no plates, for this workout only or always.
  - Dumbbell weights round to 5 lb PowerBlock steps (5 to 90).
- **3.5.0**
  - Bigger text on the Workout screen; the next set is highlighted.
  - Plates build on what is already on the bar from the set before (155 to 180 adds plates instead of stripping the bar).
  - Bar button on each exercise: barbell, hex, EZ, another weight, or no bar. Suggested weights round to what you can load.
  - Rest timer starts on Easy, and switches to Fail by itself when you get fewer reps than the target.
  - Louder beep with a volume setting and a Test button. If the phone was locked when rest ended, it beeps when you come back.
  - Finished sets lock (tap Edit to change one), and the screen scrolls to the next set.
  - Typing a weight in one set fills it into the sets after it. Exercises with no weight on file say so.
  - Program items have a Next workout weight and a Starting weight, so programs without training maxes can be adjusted.
  - History: weights stand out as bold chips, and each workout in the list shows its top set.
  - Form videos use the regular YouTube player, with an Open in the YouTube app button for when YouTube asks you to sign in.
- **3.4.1**
  - Fixed: the plates to load were cut off on narrow phone screens. They now show in full on their own line under each set.
- **3.4.0**
  - Effort-based rest timer: tap Easy, Hard or Fail after a set (defaults: warmups 1:00; main lifts 1:30 / 3:00 / 5:00; accessories 0:45 / 1:00 / 1:30). Editable in Settings. A missed AMRAP starts on Fail. Effort is saved with each set.
  - Form videos play inside the app in YouTube's privacy mode.
- **3.3.3**
  - Your 4 programs (HulkFit Plan A v2, Plan B v2, Bodybuilder 5/3/1, GreySkull) can be added with one tap from **Program > + Add program**; no file needed.
  - Older "Curls" history folded into one "Barbell Curls" exercise.
- **3.3.1**
  - Fixed: changing your training max now updates today's workout even if you started it on an older version.
- **3.3.0**
  - Help guide.
  - Check for updates button.
  - Training max button on the Workout screen's top card.
  - Saved form videos for 14 accessories, plus a YouTube search for the rest.
  - Full README.
- **3.2.0**
  - All 4 personal programs.
  - 10 templates.
  - Exercise library.
  - Exercise types (5/3/1, First Set Last, % of training max).
  - Swap an exercise for today only.
  - Merge import.
  - Lighter deload accessories.
  - Weight suggestions aware of rep range.
  - Linear program resets.
- **3.1.x**
  - Body tab.
  - Change training max mid-workout.
  - Icons moved to the top level so Chrome can install the app.
- **3.0.0**
  - First installable version, with history imported from Personal Training Coach.
