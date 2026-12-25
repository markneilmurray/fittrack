// The full free-exercise-db (~900 exercises, public domain), loaded on demand
// from the jsDelivr CDN rather than bundled — it's ~1MB, which would slow
// every app load and bloat the offline cache for something used occasionally.
// The 75 curated exercises in data/exercises.js stay bundled; anything the
// user picks from here is copied into their own library (customExercises).
const URL = "https://cdn.jsdelivr.net/gh/yuhonas/free-exercise-db@main/dist/exercises.json";
const IMG_BASE = "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/";

let cached = null;

export async function loadExerciseDb() {
  if (cached) return cached;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 25000);
  try {
    const res = await fetch(URL, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const raw = await res.json();
    // Stretches don't fit a sets × reps × weight log, so leave them out.
    cached = raw.filter((e) => e.category !== "stretching").map(toFitTrack);
    return cached;
  } catch (err) {
    throw new Error("Couldn't load the exercise database — check your connection and try again");
  } finally {
    clearTimeout(timer);
  }
}

const GROUP_OF = {
  chest: ["chest", "Chest"],
  lats: ["back", "Back"],
  "middle back": ["back", "Back"],
  "lower back": ["back", "Back"],
  traps: ["back", "Back"],
  shoulders: ["shoulders", "Shoulders"],
  neck: ["shoulders", "Shoulders"],
  biceps: ["arms", "Arms"],
  triceps: ["arms", "Arms"],
  forearms: ["arms", "Arms"],
  quadriceps: ["legs", "Legs"],
  hamstrings: ["legs", "Legs"],
  glutes: ["legs", "Legs"],
  calves: ["legs", "Legs"],
  adductors: ["legs", "Legs"],
  abductors: ["legs", "Legs"],
  abdominals: ["core", "Core"],
};

// Same shape as the bundled exercises so every page treats it identically.
function toFitTrack(src) {
  const isCardio = src.category === "cardio";
  const [group, groupLabel] = isCardio ? ["cardio", "Cardio"] : GROUP_OF[src.primaryMuscles?.[0]] || ["core", "Core"];
  return {
    id: src.id,
    name: src.name,
    group,
    groupLabel,
    category: isCardio ? "cardio" : "strength",
    equipment: src.equipment || "other",
    level: src.level || "beginner",
    primaryMuscles: src.primaryMuscles || [],
    secondaryMuscles: src.secondaryMuscles || [],
    instructions: src.instructions?.length ? src.instructions : ["No instructions available."],
    images: (src.images || []).map((p) => IMG_BASE + p),
    default: isCardio ? { type: "cardio", durationMin: 20 } : { type: "strength", sets: 3, reps: "8-12" },
  };
}

export function searchExerciseDb(all, { query = "", group = "all", limit = 40 } = {}) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const out = [];
  for (const ex of all) {
    if (group !== "all" && ex.group !== group) continue;
    if (words.length) {
      const hay = `${ex.name} ${ex.primaryMuscles.join(" ")} ${ex.equipment}`.toLowerCase();
      if (!words.every((w) => hay.includes(w))) continue;
    }
    out.push(ex);
    if (out.length >= limit) break;
  }
  return out;
}
