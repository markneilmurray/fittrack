import { uid, todayStr } from "./utils.js";
import { EXERCISES } from "./data/exercises.js";

const PROFILES_KEY = "fittrack:profiles";
const CURRENT_KEY = "fittrack:currentProfile";
const SEEDED_KEY = "fittrack:seeded";
const dataKey = (id) => `fittrack:data:${id}`;

const DEFAULT_PROFILE_NAMES = ["Mark", "Hannah"];

const PROFILE_COLORS = ["#3b82f6", "#ef4444", "#22c55e", "#f59e0b", "#a855f7", "#06b6d4", "#ec4899"];

function emptyProfileData() {
  return {
    settings: {
      unit: "kg",
      calorieGoal: 2000,
      weeklyStrengthGoal: 3,
      weeklyCardioGoal: 2,
      goalBodyWeight: null,
      waterGoalDrops: 8,
      fruitVegGoal: 5,
      restSeconds: 90,
      proteinGoal: null,
      carbsGoal: null,
      fatGoal: null,
      fibreGoal: null,
      sugarMax: null,
      saltMax: null,
    },
    sessions: [],
    calendar: {},
    lastPerformance: {},
    bodyWeight: [],
    food: [],
    water: {},
    fruitVeg: {},
    draft: null,
    favorites: [],
    foodSearches: [],
    savedMeals: [],
    mealPlan: [],
    recipes: [],
    programmes: [],
    activeProgrammeId: null,
    customTemplates: {},
    userTemplates: [],
    customExercises: [],
    lastInsights: null,
    coach: {
      goals: null,
      weeklyReports: [],
    },
    // When this profile's data last changed locally — persisted (unlike a
    // module variable) so sync.js can correctly tell "local is newer than
    // the cloud" even right after a fresh page load, before anything has
    // been pushed yet in this session.
    updatedAtMs: 0,
  };
}

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

// ---- Profiles ----

export function listProfiles() {
  return readJson(PROFILES_KEY, []);
}

export function createProfile(name) {
  const profiles = listProfiles();
  const profile = {
    id: uid(),
    name: name.trim(),
    color: PROFILE_COLORS[profiles.length % PROFILE_COLORS.length],
    createdAt: todayStr(),
  };
  profiles.push(profile);
  writeJson(PROFILES_KEY, profiles);
  writeJson(dataKey(profile.id), emptyProfileData());
  return profile;
}

// Seeds Mark & Hannah as starting profiles on a brand new install so the
// homepage has something to pick from. Only ever runs once — if both
// profiles are later deleted on purpose, they won't silently come back.
export function seedDefaultProfilesIfNeeded() {
  if (localStorage.getItem(SEEDED_KEY)) return;
  localStorage.setItem(SEEDED_KEY, "1");
  if (listProfiles().length > 0) return;
  for (const name of DEFAULT_PROFILE_NAMES) createProfile(name);
}

export function renameProfile(id, name) {
  const profiles = listProfiles();
  const p = profiles.find((p) => p.id === id);
  if (p) {
    p.name = name.trim();
    writeJson(PROFILES_KEY, profiles);
  }
}

export function deleteProfile(id) {
  const profiles = listProfiles().filter((p) => p.id !== id);
  writeJson(PROFILES_KEY, profiles);
  localStorage.removeItem(dataKey(id));
  if (getCurrentProfileId() === id) {
    setCurrentProfileId(null);
  }
}

export function getCurrentProfileId() {
  return localStorage.getItem(CURRENT_KEY);
}

export function setCurrentProfileId(id) {
  if (id) localStorage.setItem(CURRENT_KEY, id);
  else localStorage.removeItem(CURRENT_KEY);
  cache = null;
}

export function getCurrentProfile() {
  const id = getCurrentProfileId();
  return listProfiles().find((p) => p.id === id) || null;
}

// ---- Cloud sync linking (identity only — the actual data sync lives in sync.js) ----

export function linkProfileToCloud(profileId, uid, email) {
  const profiles = listProfiles();
  const p = profiles.find((p) => p.id === profileId);
  if (!p) return;
  p.cloudUid = uid;
  p.cloudEmail = email;
  writeJson(PROFILES_KEY, profiles);
}

export function unlinkProfileFromCloud(profileId) {
  const profiles = listProfiles();
  const p = profiles.find((p) => p.id === profileId);
  if (!p) return;
  delete p.cloudUid;
  delete p.cloudEmail;
  writeJson(PROFILES_KEY, profiles);
}

export function getProfileCloudInfo(profileId) {
  const p = listProfiles().find((p) => p.id === profileId);
  return p && p.cloudUid ? { uid: p.cloudUid, email: p.cloudEmail } : null;
}

// ---- Profile data (cached in memory, written through to localStorage) ----

let cache = null;
let cacheId = null;

// Merges stored data over the current defaults. A plain top-level spread
// isn't enough: "settings" is a nested object, so a profile saved before a
// new setting (e.g. waterGoalDrops) existed would have its whole old
// settings object replace the default wholesale, leaving the new field
// undefined rather than falling back to its default — hit this exact bug
// adding the water goal setting.
function mergeWithDefaults(stored) {
  const defaults = emptyProfileData();
  return {
    ...defaults,
    ...stored,
    settings: { ...defaults.settings, ...(stored && stored.settings) },
    coach: { ...defaults.coach, ...(stored && stored.coach) },
  };
}

function ensureCache() {
  const id = getCurrentProfileId();
  if (!id) throw new Error("No active profile");
  if (cache && cacheId === id) return cache;
  cache = mergeWithDefaults(readJson(dataKey(id), emptyProfileData()));
  cacheId = id;
  return cache;
}

let changeListener = null;
// sync.js registers itself here so every local write can be mirrored to
// the cloud (when the active profile is linked) without store.js needing
// to know anything about Firebase.
export function onDataChange(fn) {
  changeListener = fn;
}

function persist() {
  cache.updatedAtMs = Date.now();
  writeJson(dataKey(cacheId), cache);
  if (changeListener) changeListener(cacheId, cache);
}

export function getData() {
  return ensureCache();
}

// Overwrites the active profile's entire data blob — used when pulling a
// cloud backup down (either an explicit "use cloud version" choice, or an
// incoming realtime update from another device).
export function replaceCurrentProfileData(newData) {
  const id = getCurrentProfileId();
  if (!id) return;
  cache = mergeWithDefaults(newData);
  cacheId = id;
  writeJson(dataKey(id), cache);
}

export function updateSettings(patch) {
  const d = ensureCache();
  d.settings = { ...d.settings, ...patch };
  persist();
  return d.settings;
}

// ---- Favorite exercises ----

export function getFavorites() {
  return ensureCache().favorites || [];
}

export function isFavorite(exerciseId) {
  return getFavorites().includes(exerciseId);
}

export function toggleFavorite(exerciseId) {
  const d = ensureCache();
  d.favorites = d.favorites || [];
  const idx = d.favorites.indexOf(exerciseId);
  if (idx >= 0) d.favorites.splice(idx, 1);
  else d.favorites.push(exerciseId);
  persist();
  return d.favorites.includes(exerciseId);
}

// ---- Custom exercises (added by the user when the library doesn't have
// what they're after) — merged with the built-in EXERCISES list wherever an
// exercise needs to be looked up, via getAllExercises() below. ----

export function getCustomExercises() {
  return ensureCache().customExercises || [];
}

// Combined pool every page should look exercises up against, instead of
// importing EXERCISES directly, so a custom exercise behaves exactly like a
// built-in one everywhere (library, session builder, exercise detail, etc).
export function getAllExercises() {
  return [...EXERCISES, ...getCustomExercises()];
}

export function addCustomExercise({ name, group, groupLabel, category, equipment, instructions }) {
  const d = ensureCache();
  d.customExercises = d.customExercises || [];
  const entry = {
    id: `custom-${uid()}`,
    name,
    group,
    groupLabel,
    category,
    equipment: equipment || "other",
    level: "beginner",
    primaryMuscles: [],
    secondaryMuscles: [],
    instructions: instructions && instructions.length ? instructions : ["No instructions added yet."],
    images: [],
    isCustom: true,
    default: category === "cardio" ? { type: "cardio", durationMin: 20 } : { type: "strength", sets: 3, reps: "8-12" },
  };
  d.customExercises.push(entry);
  persist();
  return entry;
}

// Copies an exercise picked from the full database (exerciseDb.js) into the
// user's own library. Keeps its original id, so adding it twice is a no-op.
export function addExerciseFromDatabase(ex) {
  const d = ensureCache();
  d.customExercises = d.customExercises || [];
  if (EXERCISES.some((e) => e.id === ex.id)) return EXERCISES.find((e) => e.id === ex.id);
  const existing = d.customExercises.find((e) => e.id === ex.id);
  if (existing) return existing;
  const entry = { ...ex, isCustom: true, fromDatabase: true };
  d.customExercises.push(entry);
  persist();
  return entry;
}

export function deleteCustomExercise(id) {
  const d = ensureCache();
  d.customExercises = (d.customExercises || []).filter((e) => e.id !== id);
  persist();
}

// ---- User-created templates — a session saved from scratch (not based on
// a built-in template), distinct from customTemplates above which only
// overrides a built-in template's exercise list. ----

export function getUserTemplates() {
  return ensureCache().userTemplates || [];
}

export function getUserTemplate(id) {
  return getUserTemplates().find((t) => t.id === id) || null;
}

export function saveUserTemplate({ id, name, blurb, type, exercises }) {
  const d = ensureCache();
  d.userTemplates = d.userTemplates || [];
  const templateId = id || `custom-${uid()}`;
  const template = { id: templateId, name, blurb: blurb || "Custom session", type, exercises, updatedAt: new Date().toISOString() };
  const idx = d.userTemplates.findIndex((t) => t.id === templateId);
  if (idx >= 0) d.userTemplates[idx] = template;
  else d.userTemplates.push(template);
  persist();
  return template;
}

export function deleteUserTemplate(id) {
  const d = ensureCache();
  d.userTemplates = (d.userTemplates || []).filter((t) => t.id !== id);
  if (d.customTemplates) delete d.customTemplates[id];
  persist();
}

// ---- Custom templates ----
// A template (Push Day, Pull Day, ...) starts from the built-in exercise
// list in data/templates.js. As soon as a session built from a template is
// edited (exercise added/removed, set count changed), that becomes the new
// remembered version for that template — so "Push Day" next time reflects
// what was actually trained last, not the generic starter list.

export function getCustomTemplate(templateId) {
  const d = ensureCache();
  return (d.customTemplates && d.customTemplates[templateId]) || null;
}

export function isTemplateCustomized(templateId) {
  return !!getCustomTemplate(templateId);
}

export function saveCustomTemplate(templateId, exercises) {
  const d = ensureCache();
  d.customTemplates = d.customTemplates || {};
  d.customTemplates[templateId] = { exercises, updatedAt: new Date().toISOString() };
  persist();
}

export function resetCustomTemplate(templateId) {
  const d = ensureCache();
  if (d.customTemplates) delete d.customTemplates[templateId];
  persist();
}

// Called whenever a session built from a template is actually edited
// (exercise added/removed, set count changed) — a no-op for sessions with
// no templateId, so merely opening the default template never "customizes" it.
export function saveCustomTemplateFromDraft(draft) {
  if (!draft || !draft.templateId) return;
  const list = draft.exercises.map((e) =>
    e.type === "strength"
      ? { exerciseId: e.exerciseId, type: "strength", setCount: e.sets.length }
      : { exerciseId: e.exerciseId, type: "cardio", durationMin: e.durationMin }
  );
  saveCustomTemplate(draft.templateId, list);
}

// ---- Sessions ----

// Records what the user did last for an exercise, so the next session can
// show "Last: 60 kg × 8". Pulled out so editing/deleting a past session can
// rebuild the whole cache from scratch (see rebuildLastPerformance).
function applyPerformance(d, session) {
  for (const ex of session.exercises || []) {
    if (ex.type === "strength") {
      const doneSets = (ex.sets || []).filter((s) => s.weight != null && s.weight !== "");
      if (doneSets.length) {
        const best = doneSets[doneSets.length - 1];
        d.lastPerformance[ex.exerciseId] = { weight: best.weight, reps: best.reps, date: session.date };
      }
    } else if (ex.type === "cardio") {
      d.lastPerformance[ex.exerciseId] = {
        durationMin: ex.durationMin,
        distanceKm: ex.distanceKm,
        date: session.date,
      };
    }
  }
}

// Replays every session oldest -> newest, so the "last time" numbers always
// reflect the most recent session by DATE (not by when it was entered) and
// stay correct after a past session is edited or deleted.
function rebuildLastPerformance(d) {
  d.lastPerformance = {};
  const ordered = [...d.sessions].sort(
    (a, b) => (a.date || "").localeCompare(b.date || "") || (a.completedAt || "").localeCompare(b.completedAt || "")
  );
  for (const s of ordered) applyPerformance(d, s);
}

// A day with at least one session is a "workout" day; a day whose last
// session was just deleted/moved loses the automatic mark (a manual "rest"
// mark is left alone).
function syncCalendarDay(d, date) {
  if (!date) return;
  if (d.sessions.some((s) => s.date === date)) d.calendar[date] = "workout";
  else if (d.calendar[date] === "workout") delete d.calendar[date];
}

export function addSession(session) {
  const d = ensureCache();
  const full = { id: uid(), completedAt: new Date().toISOString(), ...session };
  d.sessions.unshift(full);
  applyPerformance(d, full);
  // mark calendar day as workout automatically
  d.calendar[full.date] = "workout";
  persist();
  return full;
}

export function getSession(id) {
  return ensureCache().sessions.find((s) => s.id === id) || null;
}

// Edit a logged session (name, date, exercises/sets) after the fact.
export function updateSession(id, patch) {
  const d = ensureCache();
  const s = d.sessions.find((x) => x.id === id);
  if (!s) return null;
  const oldDate = s.date;
  Object.assign(s, patch);
  rebuildLastPerformance(d);
  syncCalendarDay(d, oldDate);
  syncCalendarDay(d, s.date);
  persist();
  return s;
}

export function deleteSession(id) {
  const d = ensureCache();
  const gone = d.sessions.find((s) => s.id === id);
  d.sessions = d.sessions.filter((s) => s.id !== id);
  rebuildLastPerformance(d);
  if (gone) syncCalendarDay(d, gone.date);
  persist();
}

export function getLastPerformance(exerciseId) {
  return ensureCache().lastPerformance[exerciseId] || null;
}

// Sums the optional "calories burned" logged against cardio exercises in
// every session done on this date — used to add exercise calories back
// onto the day's food allowance (Food page), the same way MyFitnessPal-
// style trackers do.
export function getCaloriesBurnedForDate(date) {
  return ensureCache().sessions.filter((s) => s.date === date).reduce((sum, s) => sum + (s.exercises || []).reduce((es, e) => es + (Number(e.caloriesBurned) || 0), 0), 0);
}

// ---- Calendar ----

export function setCalendarDay(date, status) {
  const d = ensureCache();
  if (status === null) delete d.calendar[date];
  else d.calendar[date] = status;
  persist();
}

export function getCalendar() {
  return ensureCache().calendar;
}

// ---- Body weight ----

export function addBodyWeight(entry) {
  const d = ensureCache();
  const full = { id: uid(), ...entry };
  d.bodyWeight = d.bodyWeight.filter((e) => e.date !== full.date);
  d.bodyWeight.push(full);
  d.bodyWeight.sort((a, b) => a.date.localeCompare(b.date));
  persist();
  return full;
}

export function deleteBodyWeight(id) {
  const d = ensureCache();
  d.bodyWeight = d.bodyWeight.filter((e) => e.id !== id);
  persist();
}

// ---- Food ----

export function addFoodEntry(entry) {
  const d = ensureCache();
  const full = { id: uid(), quantity: 1, ...entry };
  d.food.push(full);
  persist();
  return full;
}

export function deleteFoodEntry(id) {
  const d = ensureCache();
  d.food = d.food.filter((e) => e.id !== id);
  persist();
}

export function updateFoodEntry(id, patch) {
  const d = ensureCache();
  const entry = d.food.find((e) => e.id === id);
  if (entry) Object.assign(entry, patch);
  persist();
}

// calories/protein/carbs/fat stay per-unit; quantity multiplies for display
// and daily totals — going to 0 removes the entry entirely (equivalent to
// deleting it), same as a shopping-cart-style stepper.
export function setFoodEntryQuantity(id, quantity) {
  const d = ensureCache();
  const entry = d.food.find((e) => e.id === id);
  if (!entry) return;
  if (quantity <= 0) {
    d.food = d.food.filter((e) => e.id !== id);
  } else {
    entry.quantity = quantity;
  }
  persist();
}

// ---- Saved meals (a named bundle of entries added to a day in one tap) ----

export function getSavedMeals() {
  return ensureCache().savedMeals || [];
}

export function saveMeal({ name, items }) {
  const d = ensureCache();
  if (!d.savedMeals) d.savedMeals = [];
  const meal = {
    id: uid(),
    name: name.trim(),
    items: items.map((i) => ({
      name: i.name,
      calories: Number(i.calories) || 0,
      protein: Number(i.protein) || 0,
      carbs: Number(i.carbs) || 0,
      fat: Number(i.fat) || 0,
      fibre: i.fibre ?? null,
      sugar: i.sugar ?? null,
      salt: i.salt ?? null,
      quantity: i.quantity || 1,
    })),
  };
  d.savedMeals.push(meal);
  persist();
  return meal;
}

export function deleteSavedMeal(id) {
  const d = ensureCache();
  d.savedMeals = (d.savedMeals || []).filter((m) => m.id !== id);
  persist();
}

export function addSavedMealToDay(id, date, meal) {
  const d = ensureCache();
  const saved = (d.savedMeals || []).find((m) => m.id === id);
  if (!saved) return 0;
  const time = new Date().toTimeString().slice(0, 5);
  for (const item of saved.items) d.food.push({ id: uid(), date, time, ...(meal ? { meal } : {}), ...item });
  persist();
  return saved.items.length;
}

// ---- Meal plan (planned meals for upcoming days; can be logged to the food
// diary in one tap, which links the diary entry back via loggedEntryId) ----

export function getMealPlan() {
  return ensureCache().mealPlan || [];
}

export function getPlannedForDate(date) {
  return getMealPlan().filter((m) => m.date === date);
}

export function addPlanItem(item) {
  const d = ensureCache();
  if (!d.mealPlan) d.mealPlan = [];
  const full = { id: uid(), quantity: 1, loggedEntryId: null, ...item };
  d.mealPlan.push(full);
  persist();
  return full;
}

export function updatePlanItem(id, patch) {
  const d = ensureCache();
  const item = (d.mealPlan || []).find((m) => m.id === id);
  if (item) Object.assign(item, patch);
  persist();
  return item;
}

export function deletePlanItem(id) {
  const d = ensureCache();
  d.mealPlan = (d.mealPlan || []).filter((m) => m.id !== id);
  persist();
}

// ---- Sharing the plan between profiles on this device ("eating together") ----
//
// A shared meal exists as one copy per profile, linked by a common shareId.
// The shared details (what, when, recipe, nutrition) are kept identical in
// every copy; each profile keeps its OWN portions eaten and its own
// logged/not-logged state, since people log separately.
//
// Writes to another profile deliberately do NOT bump its updatedAtMs: cloud
// sync only ever pushes the profile that's open, and a bumped timestamp could
// make a stale local copy overwrite newer data from that person's other
// device. Worst case now is a shared meal not showing up, never lost logs.

const PLAN_SHARED_FIELDS = [
  "name", "date", "slot", "calories", "protein", "carbs", "fat", "fibre", "sugar", "salt",
  "url", "host", "image", "ingredients", "steps", "timeMin", "recipeServes", "cookFor",
];

function mutateProfileData(profileId, fn) {
  const data = mergeWithDefaults(readJson(dataKey(profileId), emptyProfileData()));
  fn(data);
  writeJson(dataKey(profileId), data);
}

export function getOtherProfiles() {
  const me = getCurrentProfileId();
  return listProfiles().filter((p) => p.id !== me);
}

const shareDefaultKey = () => `fittrack:planShare:${getCurrentProfileId()}`;

// Who new planned meals are shared with by default (remembers the last choice;
// everyone else on this device until you say otherwise).
export function getPlanShareDefault() {
  const others = getOtherProfiles().map((p) => p.id);
  const saved = readJson(shareDefaultKey(), null);
  return saved ? saved.filter((id) => others.includes(id)) : others;
}

export function setPlanShareDefault(ids) {
  writeJson(shareDefaultKey(), ids);
}

// Which other profiles currently hold a copy of this shared meal.
export function profilesSharing(shareId) {
  if (!shareId) return [];
  return getOtherProfiles()
    .filter((p) => (readJson(dataKey(p.id), {}).mealPlan || []).some((m) => m.shareId === shareId))
    .map((p) => p.id);
}

// Creates or updates a planned meal and keeps the copies in `shareWith`
// profiles in step (adding, updating, or removing theirs as needed).
export function savePlanItem(fields, { id = null, shareWith = [] } = {}) {
  const d = ensureCache();
  if (!d.mealPlan) d.mealPlan = [];
  let item;
  if (id) {
    item = d.mealPlan.find((m) => m.id === id);
    if (!item) return null;
    Object.assign(item, fields);
  } else {
    item = { id: uid(), quantity: 1, loggedEntryId: null, ...fields };
    d.mealPlan.push(item);
  }
  const others = getOtherProfiles().map((p) => p.id);
  const want = new Set(shareWith.filter((x) => others.includes(x)));
  if (want.size && !item.shareId) item.shareId = uid();
  if (item.shareId) {
    const shared = {};
    for (const k of PLAN_SHARED_FIELDS) shared[k] = item[k];
    for (const pid of others) {
      mutateProfileData(pid, (od) => {
        od.mealPlan = od.mealPlan || [];
        const existing = od.mealPlan.find((m) => m.shareId === item.shareId);
        if (want.has(pid)) {
          if (existing) Object.assign(existing, shared);
          else od.mealPlan.push({ id: uid(), quantity: 1, loggedEntryId: null, shareId: item.shareId, ...shared });
        } else if (existing) {
          od.mealPlan = od.mealPlan.filter((m) => m !== existing);
        }
      });
    }
    if (!want.size) delete item.shareId;
  }
  persist();
  return item;
}

// everyone=true also removes the other profiles' copies of a shared meal.
export function removePlanItem(id, { everyone = false } = {}) {
  const d = ensureCache();
  const item = (d.mealPlan || []).find((m) => m.id === id);
  if (!item) return;
  if (everyone && item.shareId) {
    for (const p of getOtherProfiles()) {
      mutateProfileData(p.id, (od) => {
        od.mealPlan = (od.mealPlan || []).filter((m) => m.shareId !== item.shareId);
      });
    }
  }
  d.mealPlan = d.mealPlan.filter((m) => m.id !== id);
  persist();
}

// ---- Programmes (multi-week schedules of template workouts) ----

export function getProgrammes() {
  return ensureCache().programmes || [];
}

export function getActiveProgramme() {
  const d = ensureCache();
  return (d.programmes || []).find((p) => p.id === d.activeProgrammeId) || null;
}

export function saveProgramme({ id, name, weeks, startDate, schedule }, { makeActive = false } = {}) {
  const d = ensureCache();
  if (!d.programmes) d.programmes = [];
  let p = id ? d.programmes.find((x) => x.id === id) : null;
  const fields = { name: name.trim(), weeks: Math.max(1, Math.min(52, Math.round(weeks) || 8)), startDate, schedule };
  if (p) Object.assign(p, fields);
  else {
    p = { id: uid(), ...fields };
    d.programmes.push(p);
  }
  if (makeActive) d.activeProgrammeId = p.id;
  persist();
  return p;
}

export function deleteProgramme(id) {
  const d = ensureCache();
  d.programmes = (d.programmes || []).filter((p) => p.id !== id);
  if (d.activeProgrammeId === id) d.activeProgrammeId = null;
  persist();
}

export function setActiveProgramme(id) {
  const d = ensureCache();
  d.activeProgrammeId = id;
  persist();
}

// ---- Favourite recipes (reusable meals with their recipe details) ----

const RECIPE_FIELDS = [
  "name", "slot", "calories", "protein", "carbs", "fat", "fibre", "sugar", "salt",
  "url", "host", "image", "ingredients", "steps", "timeMin", "recipeServes",
];

export function getRecipes() {
  return ensureCache().recipes || [];
}

export function findRecipeFor(item) {
  return getRecipes().find((r) => (item.url && r.url === item.url) || (!item.url && !r.url && r.name === item.name)) || null;
}

export function saveRecipe(item) {
  const d = ensureCache();
  if (!d.recipes) d.recipes = [];
  const existing = findRecipeFor(item);
  const fields = {};
  for (const k of RECIPE_FIELDS) fields[k] = item[k];
  if (existing) Object.assign(existing, fields);
  else d.recipes.push({ id: uid(), ...fields });
  persist();
}

export function deleteRecipe(id) {
  const d = ensureCache();
  d.recipes = (d.recipes || []).filter((r) => r.id !== id);
  persist();
}

// True if the food-diary entry created from this plan item still exists
// (the user may have deleted it from the Food page since).
export function isPlanItemLogged(item) {
  return !!item.loggedEntryId && ensureCache().food.some((f) => f.id === item.loggedEntryId);
}

// Adds the planned meal to the food diary under its own date and meal slot.
export function logPlanItem(id, { time } = {}) {
  const d = ensureCache();
  const item = (d.mealPlan || []).find((m) => m.id === id);
  if (!item) return null;
  if (isPlanItemLogged(item)) return null;
  const entry = {
    id: uid(),
    date: item.date,
    name: item.name,
    calories: Number(item.calories) || 0,
    protein: Number(item.protein) || 0,
    carbs: Number(item.carbs) || 0,
    fat: Number(item.fat) || 0,
    fibre: item.fibre ?? null,
    sugar: item.sugar ?? null,
    salt: item.salt ?? null,
    quantity: item.quantity || 1,
    meal: item.slot,
    time: time || new Date().toTimeString().slice(0, 5),
  };
  d.food.push(entry);
  item.loggedEntryId = entry.id;
  persist();
  return entry;
}

export function unlogPlanItem(id) {
  const d = ensureCache();
  const item = (d.mealPlan || []).find((m) => m.id === id);
  if (!item) return;
  d.food = d.food.filter((f) => f.id !== item.loggedEntryId);
  item.loggedEntryId = null;
  persist();
}

// ---- Food search cache (past AI lookups, reused to skip repeat AI calls) ----

function normalizeFoodQuery(q) {
  return (q || "").trim().toLowerCase();
}

export function getFoodSearchCache() {
  return ensureCache().foodSearches || [];
}

// Exact match on the normalized query — used so re-typing exactly what was
// searched before (e.g. "cup of tea") can skip the AI call entirely.
export function getExactFoodSearch(query) {
  const norm = normalizeFoodQuery(query);
  if (!norm) return null;
  return getFoodSearchCache().find((s) => s.query === norm) || null;
}

// Substring match for the live typeahead suggestions, most-used first.
export function searchFoodCache(query) {
  const norm = normalizeFoodQuery(query);
  if (!norm) return [];
  return getFoodSearchCache()
    .filter((s) => s.query.includes(norm))
    .sort((a, b) => b.useCount - a.useCount)
    .slice(0, 5);
}

export function getFavoriteFoodSearches() {
  return getFoodSearchCache()
    .filter((s) => s.favorite)
    .sort((a, b) => b.useCount - a.useCount);
}

// Upserts by normalized query text, bumping its use count each time it's
// reused (from a fresh AI lookup, a cache hit, or a quick-add tap) so
// favorites/suggestions naturally surface what's actually used most.
export function saveFoodSearch({ query, name, calories, protein, carbs, fat, fibre = null, sugar = null, salt = null, fruitVegPortions }) {
  const norm = normalizeFoodQuery(query);
  if (!norm) return null;
  const d = ensureCache();
  d.foodSearches = d.foodSearches || [];
  let entry = d.foodSearches.find((s) => s.query === norm);
  if (entry) {
    Object.assign(entry, {
      name,
      calories,
      protein,
      carbs,
      fat,
      fibre,
      sugar,
      salt,
      fruitVegPortions: fruitVegPortions ?? entry.fruitVegPortions ?? 0,
      useCount: entry.useCount + 1,
      lastUsedAt: Date.now(),
    });
  } else {
    entry = {
      id: uid(),
      query: norm,
      name,
      calories,
      protein,
      carbs,
      fat,
      fibre,
      sugar,
      salt,
      fruitVegPortions: fruitVegPortions || 0,
      useCount: 1,
      favorite: false,
      lastUsedAt: Date.now(),
    };
    d.foodSearches.push(entry);
  }
  persist();
  return entry;
}

export function toggleFavoriteFoodSearch(id) {
  const d = ensureCache();
  const entry = (d.foodSearches || []).find((s) => s.id === id);
  if (!entry) return false;
  entry.favorite = !entry.favorite;
  persist();
  return entry.favorite;
}

// ---- Water (count of 500ml bottles per day) ----

export function getWaterCount(date) {
  return ensureCache().water[date] || 0;
}

export function setWaterCount(date, count) {
  const d = ensureCache();
  if (count > 0) d.water[date] = count;
  else delete d.water[date];
  persist();
}

// ---- Fruit & veg (portion count per day) ----

export function getFruitVegCount(date) {
  return ensureCache().fruitVeg[date] || 0;
}

export function setFruitVegCount(date, count) {
  const d = ensureCache();
  if (count > 0) d.fruitVeg[date] = count;
  else delete d.fruitVeg[date];
  persist();
}

// ---- Weekly AI insights (cached so it's not regenerated on every visit) ----

export function getInsights() {
  return ensureCache().lastInsights;
}

export function saveInsights(insights) {
  const d = ensureCache();
  d.lastInsights = { ...insights, generatedAt: new Date().toISOString() };
  persist();
  return d.lastInsights;
}

// ---- Coach (goal-setting + a weekly report history, separate from the
// dashboard's own generic "Weekly insights" above) ----

export function getCoachGoals() {
  return ensureCache().coach?.goals || null;
}

export function saveCoachGoals(goals) {
  const d = ensureCache();
  d.coach = d.coach || { goals: null, weeklyReports: [] };
  d.coach.goals = { ...goals, updatedAt: new Date().toISOString() };
  persist();
  return d.coach.goals;
}

// Newest first.
export function getCoachReports() {
  return [...(ensureCache().coach?.weeklyReports || [])].sort((a, b) => b.weekStart.localeCompare(a.weekStart));
}

// Keyed by calendar week (Monday) so regenerating within the same week
// replaces that week's entry instead of piling up duplicates — history is
// then genuinely "one entry per week" for a clean week-over-week compare.
export function saveCoachReport(report) {
  const d = ensureCache();
  d.coach = d.coach || { goals: null, weeklyReports: [] };
  d.coach.weeklyReports = d.coach.weeklyReports || [];
  const idx = d.coach.weeklyReports.findIndex((r) => r.weekStart === report.weekStart);
  if (idx >= 0) d.coach.weeklyReports[idx] = report;
  else d.coach.weeklyReports.push(report);
  d.coach.weeklyReports.sort((a, b) => a.weekStart.localeCompare(b.weekStart));
  if (d.coach.weeklyReports.length > 12) d.coach.weeklyReports = d.coach.weeklyReports.slice(-12);
  persist();
  return report;
}

// ---- Draft session (in-progress session being built or logged) ----

export function getDraft() {
  return ensureCache().draft;
}

export function setDraft(draft) {
  const d = ensureCache();
  d.draft = draft;
  persist();
  return d.draft;
}

export function clearDraft() {
  setDraft(null);
}

// ---- Export / import (backup) ----

export function exportAllData() {
  const profiles = listProfiles();
  const data = {};
  for (const p of profiles) {
    data[p.id] = readJson(dataKey(p.id), emptyProfileData());
  }
  return { profiles, data, exportedAt: new Date().toISOString() };
}

export function importAllData(payload) {
  if (!payload || !Array.isArray(payload.profiles)) throw new Error("Invalid backup file");
  writeJson(PROFILES_KEY, payload.profiles);
  for (const p of payload.profiles) {
    writeJson(dataKey(p.id), payload.data[p.id] || emptyProfileData());
  }
  cache = null;
  cacheId = null;
}
