// Multi-week programmes: "do these workouts on these weekdays for N weeks".
// A programme is { id, name, weeks, startDate, schedule: [Mon..Sun] } where
// each schedule slot is a template id (built-in or one you saved) or null for
// a rest day. Progress is worked out from the sessions you've logged — a
// session counts for a scheduled workout if it came from the same template —
// so there's nothing to tick off by hand.

import { TEMPLATES } from "./data/templates.js";
import { addDays, startOfWeek } from "./utils.js";

export const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const WEEKDAYS_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// Starting points (built from the app's own templates; change anything).
export const STARTERS = [
  {
    id: "fb3",
    name: "3-day Full Body",
    blurb: "Mon / Wed / Fri — simple and effective for getting started",
    weeks: 8,
    schedule: ["full-body", null, "full-body", null, "full-body", null, null],
  },
  {
    id: "ul4",
    name: "4-day Upper / Lower",
    blurb: "Upper and lower body twice a week",
    weeks: 8,
    schedule: ["upper", "lower", null, "upper", "lower", null, null],
  },
  {
    id: "ppl6",
    name: "6-day Push / Pull / Legs",
    blurb: "Each muscle group twice a week — for those who like training often",
    weeks: 8,
    schedule: ["push", "pull", "legs", "push", "pull", "legs", null],
  },
  {
    id: "mix4",
    name: "4-day Strength + Cardio",
    blurb: "Two strength days, a leg day and a cardio session",
    weeks: 8,
    schedule: ["push", "cardio", "pull", null, "legs", null, null],
  },
];

// All templates you can schedule: built-in first, then your own saved ones.
export function allTemplates(userTemplates = []) {
  return [...TEMPLATES.map((t) => ({ id: t.id, name: t.name })), ...userTemplates.map((t) => ({ id: t.id, name: t.name }))];
}

export function templateName(id, userTemplates = []) {
  return allTemplates(userTemplates).find((t) => t.id === id)?.name || "Workout";
}

const dayDiff = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);

// Does this logged session count as the template? (Sessions started from a
// template record its id; older ones fall back to the template's name.)
function sessionMatches(s, templateId, userTemplates) {
  if (s.templateId) return s.templateId === templateId;
  return s.name === templateName(templateId, userTemplates);
}

// -> { status: "upcoming" | "active" | "finished", weekNo, totalWeeks, startsOn,
//      week: [{date, templateId, done, isToday}], planned, done, today, next }
export function programmeState(p, today, sessions, userTemplates = []) {
  const startMon = startOfWeek(p.startDate);
  const total = p.weeks;
  const daysIn = dayDiff(startMon, today);
  if (daysIn < 0) return { status: "upcoming", totalWeeks: total, startsOn: startMon, weekNo: 0, week: [], planned: 0, done: 0 };
  const weekNo = Math.floor(daysIn / 7) + 1;
  if (weekNo > total) return { status: "finished", totalWeeks: total, startsOn: startMon, weekNo: total, week: [], planned: 0, done: 0 };

  const weekStart = addDays(startMon, (weekNo - 1) * 7);
  const weekEnd = addDays(weekStart, 6);
  const inWeek = sessions.filter((s) => s.date >= weekStart && s.date <= weekEnd);

  // Forgiving matching: a session counts toward the earliest still-open
  // scheduled day for that workout, even if you swapped days around.
  const available = new Map();
  for (const tid of new Set(p.schedule.filter(Boolean))) {
    available.set(tid, inWeek.filter((s) => s.date >= p.startDate && sessionMatches(s, tid, userTemplates)).length);
  }
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(weekStart, i);
    // Days before the programme's actual start date (mid-week start) aren't part of it.
    const beforeStart = date < p.startDate;
    const tid = beforeStart ? null : p.schedule[i] || null;
    let done = false;
    if (tid && available.get(tid) > 0) {
      done = true;
      available.set(tid, available.get(tid) - 1);
    }
    return { date, templateId: tid, done, isToday: date === today, beforeStart };
  });

  const planned = week.filter((d) => d.templateId).length;
  const done = week.filter((d) => d.done).length;
  const todayEntry = week.find((d) => d.isToday);

  // next workout not yet done (today counts if still to do), this week or next
  let next = week.find((d) => d.templateId && !d.done && d.date >= today) || null;
  if (!next && weekNo < total) {
    const nextWeekStart = addDays(weekStart, 7);
    const i = p.schedule.findIndex(Boolean);
    if (i >= 0) next = { date: addDays(nextWeekStart, i), templateId: p.schedule[i], done: false, isToday: false };
  }
  return { status: "active", totalWeeks: total, startsOn: startMon, weekNo, week, planned, done, today: todayEntry, next };
}
