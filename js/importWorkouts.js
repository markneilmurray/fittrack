// Import cardio workouts recorded elsewhere (watch, Strava, Garmin, Apple
// Health…) as FitTrack cardio sessions. Everything is parsed on the device —
// files are never uploaded. Supports GPX, TCX and Apple Health's export.xml.
//
// Each parser returns activity objects:
//   { key, date: "YYYY-MM-DD", startISO, sport, name, durationMin, distanceKm, calories }
// The UI lets the user confirm the exercise type and calories before saving.

const num = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
};
const round1 = (n) => (n == null ? null : Math.round(n * 10) / 10);

// ---- exercise guessing -------------------------------------------------

// sport text (from any source) -> id in the bundled cardio exercises
const SPORT_MAP = [
  [/run|jog/i, "Running_Outdoor"],
  [/walk/i, "Walking_Outdoor"],
  [/hik/i, "Hiking"],
  [/swim/i, "Swimming_Freestyle"],
  [/row/i, "Rowing_On_Water"],
  [/ellip/i, "Elliptical_Trainer"],
  [/stair/i, "Stairmaster"],
  [/hiit|interval/i, "High_Intensity_Interval_Training"],
  [/jump.?rope|rope/i, "Rope_Jumping"],
  [/box/i, "Shadow_Boxing"],
  [/skat/i, "Skating"],
  [/cycl|bik|ride|biking/i, "Bicycling"],
];

export function guessExerciseId(sport) {
  for (const [re, id] of SPORT_MAP) if (re.test(sport || "")) return id;
  return null;
}

// ---- GPX ---------------------------------------------------------------

function haversineKm(a, b) {
  const R = 6371;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function parseGpx(text) {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("That GPX file couldn't be read");
  const out = [];
  doc.querySelectorAll("trk").forEach((trk) => {
    let dist = 0;
    let first = null;
    let last = null;
    trk.querySelectorAll("trkseg").forEach((seg) => {
      let prev = null;
      seg.querySelectorAll("trkpt").forEach((pt) => {
        const p = { lat: num(pt.getAttribute("lat")), lon: num(pt.getAttribute("lon")) };
        const t = pt.querySelector("time")?.textContent;
        if (t) {
          const ms = Date.parse(t);
          if (!isNaN(ms)) {
            if (first == null) first = ms;
            last = ms;
          }
        }
        if (prev && p.lat != null && p.lon != null) dist += haversineKm(prev, p);
        if (p.lat != null && p.lon != null) prev = p;
      });
    });
    if (first == null || last == null) return;
    const durationMin = Math.round((last - first) / 60000);
    if (durationMin < 1) return;
    const sport = trk.querySelector("type")?.textContent || trk.querySelector("name")?.textContent || "";
    out.push(makeActivity({ startMs: first, sport, name: trk.querySelector("name")?.textContent, durationMin, distanceKm: dist, calories: null }));
  });
  return out;
}

// ---- TCX ---------------------------------------------------------------

export function parseTcx(text) {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("That TCX file couldn't be read");
  const out = [];
  doc.querySelectorAll("Activity").forEach((act) => {
    let seconds = 0;
    let meters = 0;
    let cals = 0;
    act.querySelectorAll("Lap").forEach((lap) => {
      seconds += num(lap.querySelector("TotalTimeSeconds")?.textContent) || 0;
      meters += num(lap.querySelector("DistanceMeters")?.textContent) || 0;
      cals += num(lap.querySelector("Calories")?.textContent) || 0;
    });
    const idText = act.querySelector("Id")?.textContent || act.querySelector("Lap")?.getAttribute("StartTime");
    const startMs = Date.parse(idText || "");
    const durationMin = Math.round(seconds / 60);
    if (isNaN(startMs) || durationMin < 1) return;
    out.push(
      makeActivity({
        startMs,
        sport: act.getAttribute("Sport") || "",
        name: act.getAttribute("Sport") || "",
        durationMin,
        distanceKm: meters / 1000,
        calories: cals || null,
      })
    );
  });
  return out;
}

// ---- Apple Health export.xml ------------------------------------------

const HEALTH_SPORT = {
  Running: "Running",
  Walking: "Walking",
  Hiking: "Hiking",
  Cycling: "Cycling",
  Swimming: "Swimming",
  Rowing: "Rowing",
  Elliptical: "Elliptical",
  StairClimbing: "Stairs",
  HighIntensityIntervalTraining: "HIIT",
  JumpRope: "Jump rope",
  Boxing: "Boxing",
  CrossTraining: "HIIT",
  MixedCardio: "HIIT",
  SkatingSports: "Skating",
};

// Apple Health units vary by workout type: km, mi, m (swimming), yd.
function toKm(value, unit) {
  const u = (unit || "km").toLowerCase();
  if (u === "m") return value / 1000;
  if (u === "mi") return value * 1.60934;
  if (u === "yd") return value * 0.0009144;
  return value;
}

function attrs(tag) {
  const o = {};
  for (const m of tag.matchAll(/(\w+)="([^"]*)"/g)) o[m[1]] = m[2];
  return o;
}

function healthWorkout(block) {
  const head = block.match(/^<Workout\s[^>]*?(?:\/>|>)/)?.[0] || "";
  const a = attrs(head);
  const type = (a.workoutActivityType || "").replace("HKWorkoutActivityType", "");
  const sport = HEALTH_SPORT[type];
  if (!sport) return { skipped: true };

  let durationMin = num(a.duration);
  if (durationMin != null) {
    const u = (a.durationUnit || "min").toLowerCase();
    if (u.startsWith("s")) durationMin /= 60;
    else if (u.startsWith("h")) durationMin *= 60;
  }
  let km = num(a.totalDistance);
  if (km != null) km = toKm(km, a.totalDistanceUnit);
  let kcal = num(a.totalEnergyBurned);
  if (kcal != null && /kj/i.test(a.totalEnergyBurnedUnit || "")) kcal /= 4.184;

  // iOS 16+ moves distance/energy into child <WorkoutStatistics> elements.
  for (const m of block.matchAll(/<WorkoutStatistics\s[^>]*>/g)) {
    const s = attrs(m[0]);
    const sum = num(s.sum);
    if (sum == null) continue;
    if (/Distance/.test(s.type || "") && km == null) km = toKm(sum, s.unit);
    if (/ActiveEnergyBurned/.test(s.type || "") && kcal == null) kcal = /kj/i.test(s.unit || "") ? sum / 4.184 : sum;
  }

  const startMs = Date.parse((a.startDate || "").replace(" ", "T").replace(" ", ""));
  const date = (a.startDate || "").slice(0, 10);
  if (!date || durationMin == null || durationMin < 1) return { skipped: true };
  return {
    activity: {
      key: `${a.startDate}|${Math.round(durationMin)}`,
      date,
      startISO: isNaN(startMs) ? `${date}T12:00:00.000Z` : new Date(startMs).toISOString(),
      sport,
      name: sport,
      durationMin: Math.round(durationMin),
      distanceKm: km != null && km > 0 ? round1(km) : null,
      calories: kcal != null && kcal > 0 ? Math.round(kcal) : null,
    },
  };
}

// Streams the file in chunks — real exports are hundreds of MB, far too big
// to read into one string on a phone.
export async function parseAppleHealth(file, onProgress) {
  const activities = [];
  let skipped = 0;
  const reader = file.stream().getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let read = 0;
  const re = /<Workout\s[^>]*?(?:\/>|>[\s\S]*?<\/Workout>)/g;
  for (;;) {
    const { done, value } = await reader.read();
    if (value) {
      buf += decoder.decode(value, { stream: true });
      read += value.length;
    }
    re.lastIndex = 0;
    let consumed = 0;
    let m;
    while ((m = re.exec(buf))) {
      const r = healthWorkout(m[0]);
      if (r.activity) activities.push(r.activity);
      else skipped++;
      consumed = m.index + m[0].length;
    }
    // Keep only what might still be an unfinished <Workout> block.
    const open = buf.indexOf("<Workout ", consumed);
    buf = open >= 0 ? buf.slice(open) : buf.slice(Math.max(consumed, buf.length - 12));
    if (onProgress) onProgress(read / file.size);
    if (done) break;
  }
  return { activities, skipped };
}

// ---- shared ------------------------------------------------------------

function makeActivity({ startMs, sport, name, durationMin, distanceKm, calories }) {
  const d = new Date(startMs);
  // Local calendar date of the start, matching how the rest of the app dates things.
  const date = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return {
    key: `${new Date(startMs).toISOString()}|${durationMin}`,
    date,
    startISO: new Date(startMs).toISOString(),
    sport,
    name: name || sport || "Workout",
    durationMin,
    distanceKm: distanceKm > 0 ? round1(distanceKm) : null,
    calories: calories != null ? Math.round(calories) : null,
  };
}

// Reads any supported file and returns { activities, skipped }.
export async function parseWorkoutFile(file, onProgress) {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".zip")) {
    throw new Error("That's a zip — unzip it first (tap it in the Files app), then choose export.xml from inside.");
  }
  const head = await file.slice(0, 4096).text();
  if (/<HealthData/i.test(head) || /<!DOCTYPE HealthData/i.test(head)) return parseAppleHealth(file, onProgress);
  const text = await file.text();
  if (/<gpx/i.test(head)) return { activities: parseGpx(text), skipped: 0 };
  if (/<TrainingCenterDatabase/i.test(head)) return { activities: parseTcx(text), skipped: 0 };
  throw new Error(`${file.name}: not a GPX, TCX or Apple Health export file`);
}
