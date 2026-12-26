# FitTrack

A personal fitness app that runs entirely in your browser — plan and log strength & cardio workouts, track body weight, and log food. Works fully offline with no backend and no build step; optionally backs up and syncs to your own Firebase project if you want your data to follow you across devices.

## Features

- **Exercise library** — ~200 exercises across chest, back, shoulders, arms, legs, core and cardio, each with a real photo, step-by-step instructions and target muscles (sourced from the public-domain [free-exercise-db](https://github.com/yuhonas/free-exercise-db) project), plus a built-in HIIT option under Cardio. Star any exercise to favourite it. Can't find what you did? Tap **"Add a custom exercise"** at the bottom of the library to add your own (name, type, muscle group, optional notes) — it behaves exactly like a built-in one everywhere, just without a stock photo. **"Browse 800+ more exercises"** loads the rest of the free-exercise-db on demand (it's not bundled — ~1MB) and copies any you pick into your own library, with photos.
- **Session builder** — start from a Push/Pull/Legs/Upper/Lower/Full Body/Core/Cardio/HIIT template or build a custom session, with sensible default sets & reps you can adjust. Edit a template's exercises once and it's remembered as the new default for next time — a "reset to default" link is always there if you want the original back. Built a one-off custom session that's actually worth repeating? **"Save as a template"** turns it into a new entry on the Train tab, right alongside the built-in ones, editable/deletable the same way.
- **Workout logging** — log weight and reps per set, with the weight/duration you did **last time** shown as a reminder so you know what to beat. Cardio exercises have an editable duration/distance while you're doing them, plus an optional **calories burned** field — anything logged there is added back onto that day's food allowance (Food page and the home screen's Calories tile both reflect it, e.g. a 2000 kcal goal plus a 250 kcal burn shows as a 2250 kcal allowance for the day).
- **Rest timer, PRs and auto-fill** — ticking a set starts a rest countdown (set the length, or turn it off, under **More → Workouts**; it keeps counting if the phone locks, and beeps/vibrates at the end). Ticking a set with empty boxes copies the previous set, or what you lifted last session. Beat your previous best (judged on estimated one-rep max) and you get a 🏆 PR flag live, in a summary at the end, in your history, and as a **Personal bests** tile on each exercise page.
- **Edit past workouts and food** — tap any session (Calendar day, Train → Recent sessions, or **Workout history**) to fix weights/reps, add or remove sets, change the date, or delete it; tap a food entry to fix its calories, macros, quantity, date or time. "Last time" reminders and calendar marks stay correct afterwards.
- **Import workouts** — **More → Import workouts** brings in cardio from GPX or TCX files (Strava, Garmin, most watch apps) or an Apple Health `export.xml`, as cardio sessions you can retype and add calories to (which feed your food allowance). Parsed entirely on-device; re-importing skips what's already there.
- **Strength/cardio balance** — the home screen tracks your weekly strength vs. cardio session count against your goals and nudges you if things are lopsided.
- **Calendar check-off** — tap any day to mark it a workout day or a rest day, see your streak and monthly totals.
- **Body weight tracking** — log weigh-ins, see a trend chart, set a goal weight.
- **Food log** — log meals with calories and macros against a daily goal. Type what you ate and tap **"Look up calories for this"** for an AI estimate (handles casual descriptions like "a bourbon biscuit" or "cup of tea with milk"), or tap **"Estimate from a photo"** to do the same from a picture instead — the photo is sent once for the estimate and never saved anywhere. See **AI meal estimate** below. Past lookups are remembered on-device: typing something you've searched before shows it as a suggestion that fills in instantly with no AI call, and starring a search adds it to a **Quick add** row on the Food page for one-tap logging. Ate something twice? Each entry has **−/+** to adjust how many, scaling its calories/macros and the day's totals accordingly, instead of re-adding it from scratch.
- **Food database search & saved meals** — **Search food database** looks packaged/branded foods up in Open Food Facts with no AI (and runs automatically if the AI lookup fails). **Save today as a meal** bundles entries (e.g. "Usual breakfast") to re-add in one tap. Optional protein/carb/fat targets (More → Goals) show as progress bars.
- **Backup reminder** — if a profile has real data but isn't cloud-synced and hasn't been exported in 14 days, the home screen offers to back up (snoozable).
- **Water tracking** — on the Food page, tap 250ml "drops" up to your daily goal (defaults to 8, ~2L) or hit **+** to log more than your default if you've had extra. Set your own goal in litres under **More → Water**.
- **Fruit & veg tracking** — same idea as water, on the Food page: tap portions up to your daily goal (defaults to 5, minimum 5) or hit **+** for more. Fills in automatically too — the AI calorie lookup (text or photo) also estimates how many fruit/veg portions a food contains, so logging a banana or a side salad ticks the portions off for you. Set your own goal (minimum 5) under **More → Fruit & veg**.
- **Weekly insights** — on the home screen, "Get this week's insights" turns your last 7 days of food and training plus your body weight trend into a short, specific set of AI suggestions — including a rough weeks-to-goal estimate if you've set a goal weight.
- **Coach** — a dedicated tab for goal-driven coaching, separate from the general Weekly insights above. Answer a couple of quick questions (main goal, training focus, any notes like an injury) once and it's remembered; "Get this week's report" then gives AI suggestions tailored specifically to that goal — always including at least one specific food callout and one strength/cardio balance steer — plus a **Vs last week** line (computed directly from your own logged stats, no AI) and a **Past weeks** history so you can see how things are trending, not just the latest snapshot. Edit your goal anytime from the Coach tab.
- **App lock (optional)** — off by default; turn it on under **More → App lock** to require signing in with Google before FitTrack shows any profiles. After the first sign-in, Face ID / fingerprint (if your device supports it) unlocks it quickly on later opens instead of a Google popup every time — it only re-asks after the app has been genuinely closed and reopened, not just backgrounded. See **App lock** below for what this does and doesn't protect against.
- **Multiple profiles** — anyone using this device/browser can create their own profile; everyone's workouts, food log and weight history stay separate.
- **Optional cloud sync** — link a profile to a Google account (via your own Firebase project) to back it up and keep it in sync across devices. Entirely opt-in — the app works fully offline without it.
- **Works offline** — installable as a PWA ("Add to Home Screen"), and exercises you've already viewed keep working without a connection. While online, updates pushed here always show up on the next reload — the service worker only falls back to its cached copy when there's genuinely no connection, rather than preferring a stale one.

## Running it locally

This is a plain HTML/CSS/JavaScript app (ES modules, no framework, no build step). Any static file server works:

```bash
python3 -m http.server 8420
```

Then open `http://localhost:8420`. That's it — no `npm install`.

## Deploying to GitHub Pages

1. Create a new repository on GitHub and push this folder to it:
   ```bash
   git init
   git add .
   git commit -m "Initial commit"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<your-repo>.git
   git push -u origin main
   ```
2. On GitHub, go to **Settings → Pages**.
3. Under **Build and deployment**, set **Source** to "Deploy from a branch", pick the **main** branch and **/ (root)** folder, then save.
4. GitHub will give you a URL like `https://<your-username>.github.io/<your-repo>/` within a minute or two. Open it on your phone and use "Add to Home Screen" for an app-like icon.

No GitHub Actions or build pipeline needed — it's just static files.

## Cloud sync (optional)

By default everything lives only in the browser (see below). If you'd like a profile's data to survive a lost phone or follow you to a second device, you can link it to a Google account:

1. Go to **More → Cloud sync → Sign in with Google** from within that profile.
2. First time signing in with that Google account, it pushes this device's data up. Signing in again later (e.g. on a second device) offers a choice: use the cloud version, or keep this device's version.
3. From then on, changes sync automatically in the background (a few seconds after you stop making them), and updates made on another device appear here live.

This app is wired up to a Firebase project already (see `js/firebaseConfig.js`). If you fork this and want your **own** Firebase project instead:

1. In the [Firebase console](https://console.firebase.google.com), create a project (free Spark plan), then **Project settings → Your apps → add a web app** to get a `firebaseConfig` object. Paste it into `js/firebaseConfig.js`.
2. **Authentication → Sign-in method** → enable **Google**.
3. **Firestore Database** → create a database.
4. **Firestore → Rules** → publish:
   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /fittrack_profiles/{uid} {
         allow read, write: if request.auth != null && request.auth.uid == uid;
       }
     }
   }
   ```
5. **Authentication → Settings → Authorized domains** → add the domain you deploy to (e.g. `yourname.github.io`) — `localhost` is allowed by default, so local testing works without this step.

If a profile is never linked, none of this is used — the app doesn't touch the network for anything except loading exercise photos and (if linked) syncing.

## App lock (optional)

Off by default. Turn it on under **More → App lock → Turn on app lock** to require confirming it's you before FitTrack shows any profiles — useful if someone else might pick up the device.

**What it actually does:** sign in with Google once; after that, if your device offers Face ID / Touch ID / a fingerprint reader, you're offered a one-time "enable Face ID / fingerprint" step so future opens use that instead of a Google popup. It re-asks only when the app has been genuinely closed and reopened (backgrounding briefly doesn't trigger it). Manage it anytime from **More → App lock**: re-register the biometric, "Lock now" to test it immediately, or "Turn off" to go back to opening directly.

**What it doesn't do — read this before relying on it:** this is a static, backend-free app — every screen you'd be locking out is just JavaScript reading `localStorage` on this device, there's no server checking anything. The lock is a **privacy shield** against someone casually picking up an unlocked phone and opening the browser tab, not real account-level security against anyone with actual access to the device's browser storage or developer tools. Treat it the same way as a "screen lock" on an app, not a bank vault.

**Recovery if you ever get locked out** (lost access to the Google account, biometric stopped matching, etc.): there is deliberately no bypass button on the lock screen itself — that would defeat the point. The way back in is the same as any other "reset this app" situation: **Settings → [Browser] → Advanced → Website Data → delete site data** for this site clears the lock along with everything else, after which the app opens fresh (an empty profiles list, same as a first-ever install). This is why it's worth using **More → Backup → Export data** to save a JSON backup *before* turning the lock on — if you ever do need to clear site data, importing that backup gets everything back.

## AI meal estimate (optional)

In the "Add food" form, two options send a description to Gemini (via [Firebase AI Logic](https://firebase.google.com/docs/ai-logic)) and fill in a calorie/macro guess:
- **"Look up calories for this"** — uses whatever's typed in the Food/meal field (e.g. "a bourbon biscuit", "cup of tea with milk").
- **"Estimate from a photo"** — same idea from a picture instead. The photo is only ever sent for that one request — it's never uploaded to Firestore or saved anywhere, and it's discarded as soon as the estimate comes back.

Either way it's a rough guess (no model can know your exact portion or recipe), so always glance over the filled-in numbers before saving.

This needs one more one-time step in the Firebase console (separate from Cloud sync above, and only needed once):

1. [Firebase console](https://console.firebase.google.com) → your project → **AI Logic** (may be listed under "AI services" or similar, depending on the console's current layout) → **Get started**.
2. When asked which API to use, choose **Gemini Developer API** — not "Vertex AI Gemini API". This matters: the Developer API has a free tier and works on the free Spark plan; Vertex AI requires upgrading to the paid Blaze plan for the same thing.
3. Follow the prompts to enable it (Firebase handles provisioning the API access itself — no key to copy into this code).

No further code changes needed — `js/firebase.js` already calls it via `GoogleAIBackend`, using the `gemini-flash-latest` model alias (deliberately not a pinned version like `gemini-2.0-flash` — see troubleshooting below for why).

**Cost:** the Gemini Developer API's free tier comfortably covers casual personal use (a handful of photos a day). Past that, it's fractions of a cent per image.

**Troubleshooting "no quota" errors:** if calls fail with a quota error showing `limit: 0` even after enabling AI Logic, in order of likelihood:
1. **Wait longer.** Enabling the API and provisioning its free-tier quota are separate steps on Google's end; the second can lag behind the first.
2. **Check the project was actually imported into [Google AI Studio](https://aistudio.google.com/apikey)** (API Keys → Import projects) — this is where the free-tier grant is actually issued; Firebase's own "Get started" flow doesn't always complete this.
3. **Check the model hasn't been retired.** A `limit: 0` error is also what you get for a deprecated/retired model (e.g. `gemini-2.0-flash` and `gemini-1.5-flash` both eventually return this rather than a clearer "model retired" message) — this was the actual cause the one time this was debugged. Using the `-latest` alias (as this code does) avoids the problem recurring, since it always points at whichever model Google currently recommends.

**"Hit today's free AI usage limit" errors:** the free tier is genuinely small — a `429 RESOURCE_EXHAUSTED` with `GenerateRequestsPerDayPerProjectPerModel-FreeTier` in the details means this Firebase project has used its **20 requests/day** free allowance for that model. If this project is shared with other apps (as `maths-minutes` is, across FitTrack/profiles/english/reading), all of them draw from the same 20/day pool — heavy use of one can lock out the others until the daily reset. Check **Firebase console → AI Logic → AI monitoring → Traces** to see exactly which requests are failing and when. Fix: wait for the daily reset, split heavy-usage apps onto separate Firebase projects, or upgrade the project to the Blaze plan (pay-as-you-go removes the free-tier ceiling; typical personal use still costs fractions of a cent).

## Weekly insights (optional)

The **"Get this week's insights"** card on the home screen computes plain stats from your own logged data — no AI involved for this part, so it's always accurate and free:
- Average daily calories/protein on days you actually logged food (not silently penalized for days you forgot to log).
- Strength/cardio session counts this week vs. your goals.
- Body weight trend (kg or lb per week) from your last ~4 weeks of weigh-ins.
- If you've set a goal weight (Body weight → the pencil icon next to your latest entry): distance to it, and — only if your current trend is actually moving toward it — a rough weeks-to-goal estimate.

Those stats — plus the actual list of everything logged that week (food names and calories, exercises done) — are then handed to Gemini (same AI Logic connection as the food estimates) to turn into 3-5 short, specific suggestions plus a one-line headline. The prompt specifically asks it to name real foods from your log (not just talk in totals — e.g. calling out a specific high-calorie takeaway as a target to cut back on, or a good protein choice worth repeating) and to give a clear steer on strength vs. cardio balance based on your actual session counts vs. goals. Nothing here is saved anywhere except the summary text itself (in your own profile data) — it's cached locally so it's not silently regenerated (and re-billed) every time you open the app; tap **Refresh** for a new one anytime.

This is general encouragement based on your own numbers, not medical or professional advice — the prompt explicitly avoids diagnoses and medical claims, but always use judgement, especially around rapid weight changes.

## Data & privacy

By default, everything (profiles, workouts, weights, food log) is stored only in your browser via `localStorage` — nothing is sent anywhere. That also means:

- Data is per-browser, not per-account — it won't sync between your phone and laptop, unless you link a profile to Google (see **Cloud sync** above).
- Clearing your browser's site data for this app deletes everything not synced to the cloud.
- Use **More → Backup → Export data** regularly to download a JSON backup, and **Import** to restore it (including on a different device) — this works whether or not you use cloud sync.

## Project structure

```
index.html              App shell
manifest.webmanifest     PWA manifest
service-worker.js        Offline caching (app shell + viewed exercise images)
css/styles.css            Design system (light/dark)
js/
  app.js                  Entry point & routes
  router.js                Tiny hash-based router
  store.js                 All data persistence (profiles, sessions, weight, food)
  db.js                    Image compression/encoding helpers for the AI estimate photo flows
  firebaseConfig.js        Your Firebase project config (safe to be public)
  firebase.js              Thin Firebase Auth/Firestore/AI Logic wrapper (loaded from CDN)
  sync.js                  Links a profile to Google & keeps it mirrored to Firestore
  lock.js                  App lock: Google sign-in + WebAuthn (Face ID/fingerprint) gate
  insights.js              Computes weekly stats & drives the AI suggestions
  aiError.js               Shared "make this Gemini error readable" helper
  data/exercises.js        Curated exercise data
  data/templates.js        Workout templates (Push/Pull/Legs/...)
  components/               Reusable UI: nav, modal, toast, charts, icons
  pages/                    One file per screen
```

## Credits

Exercise names, instructions, muscle groups and photos are from [yuhonas/free-exercise-db](https://github.com/yuhonas/free-exercise-db), released under the Unlicense (public domain).

### Progress & meal planning

- **Progress & charts** (Train → Progress & charts): per-lift est. 1RM / heaviest-set trend, weekly training volume, sets per muscle group, sessions and cardio minutes per week, average daily calories and body weight. Range picker from 4 weeks to all time.
- **Progression hints**: on the workout screen each lift shows a suggestion based on your last session (hit the top of the rep range on every set → try a little heavier, otherwise aim for one more rep). Tap it to fill the empty sets.
- **Meal plan** (Food → Meal plan): plan breakfast/lunch/dinner/snacks for each day of the week. Paste a recipe link (Gousto works well) and the photo, calories/macros, ingredients and method are pulled in; tap "Open recipe" to go to the original page. "Log as dinner" adds it to that day's food diary, and the Food page shows the day's planned meals with a one-tap Log button. Includes a shopping list built from the recipes' ingredients.
  - **Gousto**: paste a dish's share link (`gousto.co.uk/menu?uuid=…`) or a cookbook recipe link, or type the dish name. Share links cover every dish including new ones; names and cookbook links only cover dishes in Gousto's cookbook. Menu-only dishes have no method. Read from Gousto's own data (unofficial, so it could change) through [Jina Reader](https://jina.ai/reader) (free, about 20 lookups a minute).
  - **Other sites**: read through [Microlink](https://microlink.io), whose free tier allows only a handful of reads a day.
  - Browsers can't read other websites directly, hence the readers. Only the link or dish name is sent. If nothing can be read, you can still type the meal in.

### More recent additions

- **Fibre, sugar & salt**: tracked per food (filled in by AI lookups, the food database and recipe imports; editable). The Food page shows a card with a verdict for each — fibre goal met / a bit low / too low, sugar and salt good / a bit high / too high — judged "so far" during the day. Targets default to the UK adult guide and can be changed in More → Goals.
- **Food log sections**: Breakfast / Lunch / Dinner / Snack with subtotals, a Recent foods strip for one-tap re-adding, and "Copy from a past day".
- **Meal plan, extended**: share meals with the other profiles on the device ("eating together" — each person logs their own portions), favourite recipes, copy last week, cooking-for portion scaling, and a shopping list that adds the same ingredient across recipes and has tick-boxes.
- **Calorie target check** (Progress): estimates what you actually burn from four weeks of logged food and your weight trend, and suggests a target. It only changes your goal if you tap "Use".
- **Programmes** (Train → Programmes): multi-week schedules (starters for 3-day full body, 4-day upper/lower, 6-day push/pull/legs, 4-day strength + cardio, or build your own). Home shows today's workout, and sessions started from a template tick the programme off automatically.
