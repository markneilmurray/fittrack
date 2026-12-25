// Thin wrapper around the Firebase modular SDK, loaded straight from
// Google's CDN as ES modules — no build step, no npm install.
// (Import specifiers must be literal strings — keep these four in sync by
// hand if the SDK version ever needs bumping.)
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.9.0/firebase-app.js";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/11.9.0/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  onSnapshot,
  serverTimestamp,
} from "https://www.gstatic.com/firebasejs/11.9.0/firebase-firestore.js";
import {
  getAI,
  GoogleAIBackend,
  getGenerativeModel,
} from "https://www.gstatic.com/firebasejs/11.9.0/firebase-ai.js";
import {
  initializeAppCheck,
  ReCaptchaV3Provider,
  ReCaptchaEnterpriseProvider,
} from "https://www.gstatic.com/firebasejs/11.9.0/firebase-app-check.js";
import { firebaseConfig, SYNC_COLLECTION, APP_CHECK_SITE_KEY, APP_CHECK_PROVIDER } from "./firebaseConfig.js";

const app = initializeApp(firebaseConfig);

// Must happen before anything calls getAI() — the AI SDK picks up App Check
// from the app automatically. Wrapped so a failure here can never stop the
// rest of the app (auth/sync/workouts) from loading; AI calls would just be
// rejected by the server like they are today.
if (APP_CHECK_SITE_KEY) {
  try {
    // On localhost the real reCAPTCHA domain check can't pass, so use the
    // SDK's debug mode: it prints a one-off token to the console that you
    // register under Firebase console -> App Check -> Apps -> Manage debug tokens.
    if (location.hostname === "localhost" || location.hostname === "127.0.0.1") {
      self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
    }
    initializeAppCheck(app, {
      provider:
        APP_CHECK_PROVIDER === "enterprise"
          ? new ReCaptchaEnterpriseProvider(APP_CHECK_SITE_KEY)
          : new ReCaptchaV3Provider(APP_CHECK_SITE_KEY),
      isTokenAutoRefreshEnabled: true,
    });
  } catch (err) {
    console.warn("App Check couldn't start:", err);
  }
}
export const auth = getAuth(app);
const db = getFirestore(app);
const provider = new GoogleAuthProvider();

export function signInWithGoogle() {
  return signInWithPopup(auth, provider);
}

export function signOutGoogle() {
  return signOut(auth);
}

export function watchAuthState(callback) {
  return onAuthStateChanged(auth, callback);
}

function profileDocRef(uid) {
  return doc(db, SYNC_COLLECTION, uid);
}

export async function fetchRemoteProfile(uid) {
  const snap = await getDoc(profileDocRef(uid));
  return snap.exists() ? snap.data() : null;
}

export async function pushRemoteProfile(uid, data) {
  // data.updatedAtMs is the true "when did this content last change"
  // timestamp from the local store — deliberately NOT overwritten here, so
  // it survives pushes/pulls unchanged and stays comparable across devices
  // and page reloads. pushedAtMs/updatedAt are separate, server-side-ish
  // bookkeeping only (e.g. for a future "last synced" display).
  await setDoc(profileDocRef(uid), {
    ...data,
    updatedAt: serverTimestamp(),
    pushedAtMs: Date.now(),
  });
}

export function listenRemoteProfile(uid, callback) {
  return onSnapshot(profileDocRef(uid), (snap) => {
    if (snap.exists()) callback(snap.data());
  });
}

// ---- Shared Gemini model (Firebase AI Logic) for all JSON-output features ----
// Uses the Gemini Developer API backend specifically because it has a
// free tier and works on Firebase's free Spark plan — the Vertex AI
// backend would require upgrading to the paid Blaze plan.
let jsonModel = null;
function getJsonModel() {
  if (!jsonModel) {
    const ai = getAI(app, { backend: new GoogleAIBackend() });
    jsonModel = getGenerativeModel(ai, {
      // "-latest" alias so this doesn't go stale as Google rotates models
      // (a pinned version, e.g. gemini-2.0-flash, silently loses its free
      // quota once retired — that's what cost a lot of debugging here).
      // The flash-lite alias rather than plain flash: on 2026-12-25 flash-latest
      // was taking 25s+ per request (and timing out) while flash-lite answered
      // in ~1s with equally usable JSON for food/insight estimates.
      model: "gemini-flash-lite-latest",
      generationConfig: { responseMimeType: "application/json" },
    });
  }
  return jsonModel;
}

const ESTIMATE_PROMPT = `You estimate calories for a personal food diary from a photo of a meal.
Look at the photo and give your single best-guess estimate — not a range — for a typical portion as shown.
Respond with ONLY JSON, no other text, in exactly this shape:
{"name": "short dish name", "calories": number, "protein": number, "carbs": number, "fat": number, "fibre": number, "sugar": number, "salt": number, "fruitVegPortions": number}
Protein, carbs and fat are in grams, calories in kcal, whole numbers. fibre, sugar (total sugars) and salt are in grams, to one decimal place.
fruitVegPortions is how many standard ~80g portions of fruit or vegetables are visible (0 if none) — count
fruit and vegetables only, not juice, not potatoes/starchy staples, not pulses unless clearly a vegetable
portion like a bean salad.
If the photo doesn't show identifiable food, respond with exactly: {"error": "no food detected"}`;

// Takes base64 image data (no data: prefix) — never uploaded or stored,
// just sent for this one estimate and discarded by the caller.
// Runs a Gemini request with a hard timeout and one automatic retry when
// Google reports it's overloaded (HTTP 429/503 "overloaded"/"UNAVAILABLE") —
// those are usually momentary. Without the timeout a stalled request leaves
// the UI spinning forever.
const AI_TIMEOUT_MS = 25000;
async function generateWithRetry(parts) {
  const attempt = () =>
    Promise.race([
      getJsonModel().generateContent(parts),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error("The AI is busy right now (timed out) — try again in a minute")), AI_TIMEOUT_MS)
      ),
    ]);
  try {
    return await attempt();
  } catch (err) {
    if (/overloaded|UNAVAILABLE|\b503\b/i.test(err.message || "") && !/timed out/.test(err.message || "")) {
      await new Promise((r) => setTimeout(r, 2000));
      return attempt();
    }
    throw err;
  }
}

export async function estimateMealFromPhoto(base64Data, mimeType) {
  const result = await generateWithRetry([ESTIMATE_PROMPT, { inlineData: { mimeType, data: base64Data } }]);
  const text = result.response.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("Couldn't read the estimate — try a clearer photo");
  }
  if (parsed.error) throw new Error("Couldn't spot food in that photo — try a clearer angle");
  if (typeof parsed.calories !== "number") throw new Error("Got an unexpected response — try again");
  parsed.fruitVegPortions = Number(parsed.fruitVegPortions) || 0;
  for (const k of ["fibre", "sugar", "salt"]) parsed[k] = Number.isFinite(Number(parsed[k])) && parsed[k] !== null && parsed[k] !== "" ? Math.round(Number(parsed[k]) * 10) / 10 : null;
  return parsed;
}

const NAME_ESTIMATE_PROMPT = `You estimate calories for a personal food diary from a short food description —
it may be vague or casual (e.g. "a cup of tea with milk", "2 slices of toast with butter", "a bourbon biscuit").
Give your single best-guess estimate for a typical/standard portion — not a range.
Respond with ONLY JSON, no other text, in exactly this shape:
{"calories": number, "protein": number, "carbs": number, "fat": number, "fibre": number, "sugar": number, "salt": number, "fruitVegPortions": number}
Protein, carbs and fat are in grams, calories in kcal, whole numbers. fibre, sugar (total sugars) and salt are in grams, to one decimal place.
fruitVegPortions is how many standard ~80g portions of fruit or vegetables this contains (0 if none) — e.g.
one whole fruit, a side salad, a couple of tablespoons of peas. Count fruit and vegetables only, not juice,
not potatoes/starchy staples, not pulses unless clearly a vegetable portion like a bean salad.
If the description isn't a recognizable food or drink, respond with exactly: {"error": "not recognized"}
Food: `;

// Looks up an estimate from a plain-text description (e.g. "bourbon biscuit").
export async function estimateMealFromText(query) {
  const result = await generateWithRetry(NAME_ESTIMATE_PROMPT + query);
  const text = result.response.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("Couldn't read the estimate — try rewording it");
  }
  if (parsed.error) throw new Error("Couldn't recognize that — try being more specific");
  if (typeof parsed.calories !== "number") throw new Error("Got an unexpected response — try again");
  parsed.fruitVegPortions = Number(parsed.fruitVegPortions) || 0;
  for (const k of ["fibre", "sugar", "salt"]) parsed[k] = Number.isFinite(Number(parsed[k])) && parsed[k] !== null && parsed[k] !== "" ? Math.round(Number(parsed[k]) * 10) / 10 : null;
  return parsed;
}

const INSIGHTS_PROMPT_PREFIX = `You are a supportive fitness & nutrition coach reviewing someone's own logged
data from their personal tracking app, covering the last 7 days plus their recent body weight trend and goal.
Give practical, encouraging, SPECIFIC suggestions grounded in the actual data below — not generic platitudes
that could apply to anyone. In particular, your suggestions MUST include, whenever the data below supports it:
- At least one suggestion that names SPECIFIC foods from the logged list — call out items that are working
  against their calorie/weight goal (e.g. naming a high-calorie item and suggesting a lighter swap or smaller
  portion) and/or foods that were good choices worth repeating. Don't just talk about calorie totals in the
  abstract — use the actual food names.
- At least one suggestion about their strength vs. cardio balance — whether they should shift toward more
  cardio, more strength work, or keep the current split, based on their actual session counts vs. their goals
  and (if trying to lose weight) which mix best supports that.
You are not a doctor: no medical claims, no diagnoses, don't tell them to "consult a doctor" unless something in
the data looks genuinely concerning (e.g. an extremely low calorie intake or a very rapid weight change).

Respond with ONLY JSON, no other text, in exactly this shape:
{"headline": "one short encouraging sentence summarizing where they're at", "suggestions": ["tip 1", "tip 2", "tip 3"]}
Give 3 to 5 suggestions, each a single specific sentence.

DATA:
`;

// summary is a plain-text block built from the person's own logged data
// (see insights.js) — nothing here is saved or sent anywhere beyond this
// one request.
export async function generateWeeklyInsights(summary) {
  const result = await generateWithRetry(INSIGHTS_PROMPT_PREFIX + summary);
  const text = result.response.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("Couldn't generate insights — try again");
  }
  if (!parsed.headline || !Array.isArray(parsed.suggestions) || !parsed.suggestions.length) {
    throw new Error("Got an unexpected response — try again");
  }
  return parsed;
}

// Separate from the prefix above — this one is anchored to a goal the
// person has explicitly told the coach, not just "review my week" in the
// abstract, so it can give a directly relevant strength/cardio steer.
const COACH_PROMPT_PREFIX = `You are a supportive personal trainer reviewing someone's own logged data from
their personal fitness app, covering the last 7 days plus their recent body weight trend. They have told you
their goal directly (see GOAL below, and any additional notes they added) — every suggestion must be tailored
specifically to that stated goal, not generic advice that could apply to anyone.

Respond with ONLY JSON, no other text, in exactly this shape:
{"headline": "one short encouraging sentence summarizing where they're at relative to their goal", "suggestions": ["tip 1", "tip 2", "tip 3"]}
Give 4 to 6 suggestions, each a single specific sentence, and make sure to include:
- At least one suggestion naming SPECIFIC foods from their logged list relevant to their goal (e.g. a
  protein-poor day for someone building muscle, a specific high-calorie item for someone losing weight, or a
  food choice that's working well and worth repeating) — not just totals in the abstract.
- At least one clear, direct suggestion on strength vs. cardio balance specifically for their stated goal —
  whether to do more strength training (naming which muscle groups look under-trained based on their logged
  exercises, if any) or more cardio, given their actual session counts vs. their goals.
You are not a doctor: no medical claims or diagnoses, don't tell them to "consult a doctor" unless something in
the data looks genuinely concerning (e.g. an extremely low calorie intake or a very rapid weight change).

GOAL:
`;

// goalText describes the person's stated goal/focus/notes (see coach.js);
// summary is the same plain-text data block insights.js builds. Nothing
// here is saved or sent anywhere beyond this one request.
export async function generateCoachReport(goalText, summary) {
  const result = await generateWithRetry(`${COACH_PROMPT_PREFIX}${goalText}\n\nDATA:\n${summary}`);
  const text = result.response.text();
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error("Couldn't generate a coaching report — try again");
  }
  if (!parsed.headline || !Array.isArray(parsed.suggestions) || !parsed.suggestions.length) {
    throw new Error("Got an unexpected response — try again");
  }
  return parsed;
}
