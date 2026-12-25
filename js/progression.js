// "What should I lift today?" — a simple double-progression rule, the kind
// most beginner/intermediate programmes use: work within a rep range, and once
// you can hit the top of the range on every set at a weight, go up and start
// the range again. It's a nudge from your own last session, not coaching.

const counted = (ex) =>
  (ex.sets || [])
    .filter((s) => s.done !== false && Number(s.weight) > 0 && Number(s.reps) > 0)
    .map((s) => ({ weight: Number(s.weight), reps: Number(s.reps) }));

export function parseRepRange(target) {
  const nums = (String(target ?? "").match(/\d+/g) || []).map(Number).filter((n) => n > 0);
  if (!nums.length) return { low: 8, high: 12 };
  return { low: Math.min(...nums), high: Math.max(...nums) };
}

// Most recent logged session (by date, then time) that included this lift.
export function lastSessionSets(sessions, exerciseId) {
  let best = null;
  for (const s of sessions) {
    const ex = (s.exercises || []).find((e) => e.exerciseId === exerciseId && e.type === "strength");
    if (!ex) continue;
    const sets = counted(ex);
    if (!sets.length) continue;
    const key = `${s.date}|${s.completedAt || ""}`;
    if (!best || key > best.key) best = { key, date: s.date, sets };
  }
  return best;
}

export function suggestNext(sessions, exerciseId, targetReps, { unit = "kg", equipment = "" } = {}) {
  const last = lastSessionSets(sessions, exerciseId);
  if (!last) return null;
  const { low, high } = parseRepRange(targetReps);
  const top = Math.max(...last.sets.map((s) => s.weight));
  const atTop = last.sets.filter((s) => s.weight === top);
  const minReps = Math.min(...atTop.map((s) => s.reps));
  const small = /dumbbell|kettlebell/i.test(equipment);
  const step = unit === "lb" ? (small ? 5 : 5) : small ? 2 : 2.5;

  if (minReps >= high) {
    return {
      kind: "up",
      weight: Math.round((top + step) * 100) / 100,
      reps: low,
      reason: `You hit ${high} reps on every set at ${top} ${unit} — time to go up`,
    };
  }
  const nextReps = Math.min(high, Math.max(minReps + 1, low));
  return {
    kind: "reps",
    weight: top,
    reps: nextReps,
    reason: `Last time ${top} ${unit} × ${atTop.map((s) => s.reps).join(", ")} — aim for ${nextReps} on every set`,
  };
}
