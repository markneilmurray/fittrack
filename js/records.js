// Personal-record maths. A set "counts" when it has a positive weight and
// reps and wasn't left un-ticked. A PR is judged on estimated one-rep max
// (Epley: weight × (1 + reps/30)) so that 60kg×10 correctly beats 62.5kg×5
// *and* a heavier single beats lighter reps — whichever really is stronger.
// A first-ever performance is never flagged, otherwise everything in a new
// exercise's first session would be a "PR".

export const e1rm = (weight, reps) => Number(weight) * (1 + Number(reps) / 30);

function countedSets(exercise) {
  return (exercise.sets || [])
    .filter((s) => s.done !== false && Number(s.weight) > 0 && Number(s.reps) > 0)
    .map((s) => ({ weight: Number(s.weight), reps: Number(s.reps), e1rm: e1rm(s.weight, s.reps) }));
}

const sortKey = (s) => `${s.date || ""}|${s.completedAt || ""}`;

// Best set (by e1RM) the user had logged for an exercise before `session`
// (or, with no session, ever). Returns null if there's no history.
export function priorBest(sessions, exerciseId, session = null) {
  let best = null;
  for (const s of sessions) {
    if (session && (s.id === session.id || sortKey(s) >= sortKey(session))) continue;
    for (const ex of s.exercises || []) {
      if (ex.exerciseId !== exerciseId || ex.type !== "strength") continue;
      for (const set of countedSets(ex)) if (!best || set.e1rm > best.e1rm) best = set;
    }
  }
  return best;
}

// Heaviest and best-e1RM set across all history — for the exercise page.
export function personalBests(sessions, exerciseId) {
  let heaviest = null;
  let strongest = null;
  for (const s of sessions) {
    for (const ex of s.exercises || []) {
      if (ex.exerciseId !== exerciseId || ex.type !== "strength") continue;
      for (const set of countedSets(ex)) {
        if (!heaviest || set.weight > heaviest.weight || (set.weight === heaviest.weight && set.reps > heaviest.reps)) heaviest = set;
        if (!strongest || set.e1rm > strongest.e1rm) strongest = set;
      }
    }
  }
  return { heaviest, strongest };
}

// PRs set in a logged session: one entry per exercise whose best set beat
// everything before it.
export function findPRs(session, allSessions) {
  const prs = [];
  for (const ex of session.exercises || []) {
    if (ex.type !== "strength") continue;
    const sets = countedSets(ex);
    if (!sets.length) continue;
    const best = sets.reduce((a, b) => (b.e1rm > a.e1rm ? b : a));
    const before = priorBest(allSessions, ex.exerciseId, session);
    if (before && best.e1rm > before.e1rm + 1e-9) prs.push({ exerciseId: ex.exerciseId, weight: best.weight, reps: best.reps });
  }
  return prs;
}
