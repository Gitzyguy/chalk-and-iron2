# Publishing the eating out guide

The Eat Out Macro Guide Sheet is the only place guide data is added or changed: the weekly sweep, the weekly picks chat, or any chat Z asks. The app's `eatout.json` is always rebuilt from the whole Sheet; nobody edits it by hand or patches it.

One publisher, the Chalk & Iron session that has push access to this repo, runs daily:

1. Read the Sheet's revision (readSheets). Compare it with `sheetRevision` in `eatout.json` on origin/main. If they match, stop: nothing to publish.
2. If an open pull request already changes `eatout.json`, rebuild on that same branch (reset it to origin/main first). Never open a second guide pull request, and never base one pull request on another.
3. Read Items A1:S<last>, Meals A1:O<last>, Restaurants A1:H<last> (G is Style, H is Meals) and How it works A11:E13 in full, and save each result to a file. A tab too large for one read is read in parts of about 120 to 160 rows (Items A1:S160, A161:S320, and so on); pass the parts comma-separated to the build, for Meals and Restaurants too.
4. `node tools/build-eatout.js items.json meals.json restaurants.json howitworks.json > eatout.json`
5. `git show origin/main:eatout.json > published.json`, then `node tools/check-eatout.js eatout.json --base published.json`. This fails if the build is from an older Sheet revision or drops a published restaurant, so a stale build can never undo newer data. Never publish a failing file.
6. `node tests/run-all.js` must pass.
7. Commit only `eatout.json` as Gitzyguy, branch `eatout-YYYY-MM-DD` from origin/main, push, and open the pull request against main. The pull request lists what changed (places, items and meals added, changed or removed).

An item that gets a new name in the Sheet needs a line in `tools/eatout-renamed.json` ("Place|Old name": "New name"), so a starred item follows it.

A place that has closed or left Texas is moved in the Sheet, not deleted: its rows go to the Closed places tab with the date and a source, and leave Items, Meals and Restaurants. The next publish then has to say so: read column A of that tab and pass the names, `node tools/check-eatout.js eatout.json --base published.json --closed "Place A,Place B"`. Without that, the check stops a build that drops a published place.

Sessions that cannot push (the scheduled sweep runs without repo access) only edit the Sheet; the publisher picks the change up within a day.
