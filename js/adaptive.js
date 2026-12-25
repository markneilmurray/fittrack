// "What should my calorie target actually be?" — worked out from what really
// happened rather than a formula. Over the last four weeks we compare what you
// logged eating with how your weight trend moved:
//
//   energy you burn per day  =  average eaten  −  (kg change per day × 7700)
//
// (about 7,700 kcal per kg of body weight). Lose weight on 2,000 kcal/day and
// that says you burn more than 2,000; hold steady and you burn what you eat.
// A suggested target is then that burn plus or minus a gentle amount for your
// goal weight. It is only as good as the logging behind it — forgetting to log
// makes the estimate too low — so it asks for enough days of data first and
// never changes your target on its own.

const KCAL_PER_KG = 7700;
const LB_TO_KG = 0.45359237;
export const WINDOW_DAYS = 28;
export const MIN_FOOD_DAYS = 14;
export const MIN_WEIGHINS = 4;
export const MIN_SPAN_DAYS = 14;
const MIN_COMPLETE_DAY_KCAL = 800; // a day logged below this was probably not fully logged

const dayNum = (dateStr) => Math.round(Date.parse(dateStr + "T00:00:00Z") / 86400000);
const addDaysStr = (dateStr, n) => new Date((dayNum(dateStr) + n) * 86400000).toISOString().slice(0, 10);

function regression(points) {
  const n = points.length;
  const mx = points.reduce((s, p) => s + p.x, 0) / n;
  const my = points.reduce((s, p) => s + p.y, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (const p of points) {
    sxx += (p.x - mx) ** 2;
    sxy += (p.x - mx) * (p.y - my);
  }
  const slope = sxx ? sxy / sxx : 0;
  return { slope, at: (x) => my + slope * (x - mx) };
}

// data: a profile's data; today: "YYYY-MM-DD".
export function estimateTarget(data, today) {
  const unit = data.settings.unit === "lb" ? "lb" : "kg";
  const toKg = (w) => (unit === "lb" ? w * LB_TO_KG : w);
  const fromKg = (kg) => (unit === "lb" ? kg / LB_TO_KG : kg);
  const start = addDaysStr(today, -WINDOW_DAYS);
  const lastFoodDay = addDaysStr(today, -1); // today is still in progress

  // --- food: total kcal per day, complete days only ---
  const perDay = new Map();
  for (const f of data.food) {
    if (f.date < start || f.date > lastFoodDay) continue;
    perDay.set(f.date, (perDay.get(f.date) || 0) + (Number(f.calories) || 0) * (f.quantity || 1));
  }
  const foodDays = [...perDay.values()].filter((k) => k >= MIN_COMPLETE_DAY_KCAL);
  const avgIntake = foodDays.length ? foodDays.reduce((a, b) => a + b, 0) / foodDays.length : 0;

  // --- weight trend ---
  const weighIns = data.bodyWeight
    .filter((b) => b.date >= start && b.date <= today && Number(b.weight) > 0)
    .map((b) => ({ x: dayNum(b.date), y: toKg(Number(b.weight)), date: b.date }));
  const span = weighIns.length ? weighIns[weighIns.length - 1].x - weighIns[0].x : 0;

  // --- exercise you logged (kcal/day averaged over the whole window) ---
  let burned = 0;
  for (const s of data.sessions) {
    if (s.date < start || s.date > lastFoodDay) continue;
    for (const e of s.exercises || []) burned += Number(e.caloriesBurned) || 0;
  }
  const avgBurned = burned / WINDOW_DAYS;

  const base = {
    unit,
    foodDays: foodDays.length,
    weighIns: weighIns.length,
    spanDays: span,
    need: { foodDays: MIN_FOOD_DAYS, weighIns: MIN_WEIGHINS, spanDays: MIN_SPAN_DAYS },
    avgIntake: Math.round(avgIntake),
    avgBurned: Math.round(avgBurned),
    current: data.settings.calorieGoal || 0,
  };

  if (foodDays.length < MIN_FOOD_DAYS || weighIns.length < MIN_WEIGHINS || span < MIN_SPAN_DAYS) {
    return { ...base, status: "needs-data" };
  }

  const reg = regression(weighIns);
  const kgPerWeek = reg.slope * 7;
  const trendKg = reg.at(dayNum(today));
  const burnPerDay = avgIntake - reg.slope * KCAL_PER_KG; // total energy out per day

  if (burnPerDay < 1200 || burnPerDay > 5500) {
    return { ...base, status: "implausible", burnPerDay: Math.round(burnPerDay), kgPerWeek: Math.round(kgPerWeek * 100) / 100 };
  }

  // --- gentle adjustment toward the goal weight ---
  let adjustment = 0;
  let direction = "maintain";
  const goalKg = data.settings.goalBodyWeight > 0 ? toKg(Number(data.settings.goalBodyWeight)) : null;
  if (goalKg != null) {
    if (trendKg > goalKg + 0.5) {
      direction = "lose";
      // about half a percent of body weight a week, within 250–750 kcal/day
      adjustment = -Math.min(750, Math.max(250, trendKg * 0.005 * KCAL_PER_KG / 7));
    } else if (trendKg < goalKg - 0.5) {
      direction = "gain";
      adjustment = 250;
    }
  }

  const FLOOR = 1200;
  // Target = what you burn (minus the exercise you log separately — that's
  // added back each day on the Food page) plus the goal adjustment.
  let suggested = burnPerDay - avgBurned + adjustment;
  const flooredAt = suggested < FLOOR ? FLOOR : null;
  if (flooredAt) suggested = FLOOR;
  suggested = Math.round(suggested / 50) * 50;

  const confidence = foodDays.length >= 21 && weighIns.length >= 8 && span >= 21 ? "good" : "fair";
  const toGoalKg = goalKg != null ? trendKg - goalKg : null;
  const movingRight = (direction === "lose" && kgPerWeek < -0.05) || (direction === "gain" && kgPerWeek > 0.05);
  const rawWeeks = toGoalKg != null && movingRight ? Math.round(Math.abs(toGoalKg / kgPerWeek)) : null;
  const weeksToGoal = rawWeeks != null && rawWeeks <= 104 ? rawWeeks : null; // beyond ~2 years isn't a forecast worth showing

  return {
    ...base,
    status: "ok",
    burnPerDay: Math.round(burnPerDay),
    kgPerWeek: Math.round(fromKg(kgPerWeek) * 100) / 100, // in the user's unit
    trendWeight: Math.round(fromKg(trendKg) * 10) / 10,
    direction,
    adjustment: Math.round(adjustment),
    suggested,
    flooredAt,
    confidence,
    weeksToGoal,
    // already about right?
    close: base.current > 0 && Math.abs(suggested - base.current) < 100,
  };
}
