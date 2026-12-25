// Fibre, sugar & salt: totals for a day and a plain-English verdict on each.
//
// Guide values follow UK (NHS / SACN) advice for adults: at least 30 g fibre,
// no more than 6 g salt, and no more than 30 g *free* sugars a day. Food
// labels only list *total* sugars (which include the natural sugars in fruit
// and milk), so the default sugar guide here is a little higher at 50 g. All
// three can be changed in More → Goals. General guidance, not medical advice.

export const DEFAULT_TARGETS = { fibre: 30, sugar: 50, salt: 6 };

export const NUTRIENTS = {
  fibre: { label: "Fibre", kind: "min" }, // aim to reach it
  sugar: { label: "Sugar", kind: "max" }, // aim to stay under it
  salt: { label: "Salt", kind: "max" },
};

const TIPS = {
  fibre: "Wholegrain bread and oats, beans, lentils, veg and fruit (with the skin) all help.",
  sugar: "Sweet drinks, biscuits, cereal and sauces add up fast — worth a look at the labels.",
  salt: "Bread, processed meat, sauces, stock cubes and ready meals are the usual culprits.",
};

// A value counts as "known" if it's a real number (0 is a real answer;
// blank/null/undefined means we were never told).
export const hasValue = (v) => v !== undefined && v !== null && v !== "" && Number.isFinite(Number(v));

export const toNum = (v) => (hasValue(v) ? Number(v) : null);

// Sodium (what many labels and recipe sites give) -> salt: salt = sodium × 2.5.
// Recipe sites usually give sodium in mg, a few in g; nobody eats 20 g+ sodium
// a day, so anything that large must be mg.
export function saltFromSodium(sodium) {
  const n = toNum(sodium);
  if (n == null) return null;
  const grams = n >= 20 ? n / 1000 : n;
  return Math.round(grams * 2.5 * 100) / 100;
}

export function targetsFor(settings = {}) {
  return {
    fibre: settings.fibreGoal > 0 ? settings.fibreGoal : DEFAULT_TARGETS.fibre,
    sugar: settings.sugarMax > 0 ? settings.sugarMax : DEFAULT_TARGETS.sugar,
    salt: settings.saltMax > 0 ? settings.saltMax : DEFAULT_TARGETS.salt,
  };
}

const r1 = (n) => Math.round(n * 10) / 10;

// entries: food-log entries (per-unit values × quantity).
export function nutritionTotals(entries) {
  const totals = { fibre: 0, sugar: 0, salt: 0 };
  const known = { fibre: 0, sugar: 0, salt: 0 };
  for (const e of entries) {
    const q = e.quantity || 1;
    for (const k of Object.keys(totals)) {
      if (hasValue(e[k])) {
        totals[k] += Number(e[k]) * q;
        known[k]++;
      }
    }
  }
  for (const k of Object.keys(totals)) totals[k] = r1(totals[k]);
  return { totals, known, count: entries.length };
}

// -> { status, tone, label, tip, pct, note }
//   status: "none" | "good" | "low" | "verylow" | "high" | "toohigh" | "togo"
//   tone:   "good" | "warn" | "bad" | "neutral"
// `inProgress` = the day isn't over yet, so a shortfall isn't a verdict yet.
export function assess(key, total, target, { known = 0, count = 0, inProgress = false } = {}) {
  const base = { target, total, pct: target ? Math.min(100, Math.round((total / target) * 100)) : 0 };
  if (!known) return { ...base, status: "none", tone: "neutral", label: count ? "Not on these foods" : "", tip: "", note: "" };
  const note = known < count ? `Counted on ${known} of ${count} foods` : "";

  if (NUTRIENTS[key].kind === "min") {
    if (total >= target) return { ...base, status: "good", tone: "good", label: "Goal met", tip: "", note };
    if (inProgress) return { ...base, status: "togo", tone: "neutral", label: `${r1(target - total)} g to go`, tip: "", note };
    if (total >= target * 0.6) return { ...base, status: "low", tone: "warn", label: "A bit low", tip: TIPS[key], note };
    return { ...base, status: "verylow", tone: "bad", label: "Too low", tip: TIPS[key], note };
  }

  if (total <= target) return { ...base, status: "good", tone: "good", label: inProgress ? "Good so far" : "Good", tip: "", note };
  if (total <= target * 1.5) return { ...base, status: "high", tone: "warn", label: "A bit high", tip: TIPS[key], note };
  return { ...base, status: "toohigh", tone: "bad", label: "Too high", tip: TIPS[key], note };
}

export function assessDay(entries, settings, { inProgress = false } = {}) {
  const { totals, known, count } = nutritionTotals(entries);
  const targets = targetsFor(settings);
  const out = {};
  for (const k of Object.keys(NUTRIENTS)) {
    out[k] = assess(k, totals[k], targets[k], { known: known[k], count, inProgress });
  }
  return { totals, known, count, targets, items: out };
}
