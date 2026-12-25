import { getData, getAllExercises, updateSettings } from "../store.js";
import { estimateTarget } from "../adaptive.js";
import { toast } from "../components/toast.js";
import { lineChart, barChart } from "../components/charts.js";
import { findPRs, e1rm, personalBests } from "../records.js";
import { todayStr, addDays, startOfWeek, escapeHtml } from "../utils.js";
import { icons } from "../components/icons.js";

const RANGES = [
  { id: 4, label: "4 weeks" },
  { id: 12, label: "12 weeks" },
  { id: 26, label: "6 months" },
  { id: 0, label: "All time" },
];

const counted = (ex) =>
  (ex.sets || [])
    .filter((s) => s.done !== false && Number(s.weight) > 0 && Number(s.reps) > 0)
    .map((s) => ({ weight: Number(s.weight), reps: Number(s.reps) }));

export function renderProgress(main) {
  let range = 12;
  let metric = "e1rm"; // "e1rm" | "top"
  let exerciseId = null;

  function draw() {
    const data = getData();
    const unit = data.settings.unit;
    const exById = new Map(getAllExercises().map((e) => [e.id, e]));
    const today = todayStr();
    const thisWeek = startOfWeek(today);

    // Weeks shown on the per-week charts (oldest -> newest).
    const dates = [...data.sessions.map((s) => s.date), ...data.food.map((f) => f.date)].sort();
    const earliest = dates[0] || today;
    let nWeeks = range || Math.min(26, Math.max(4, Math.ceil((new Date(today) - new Date(earliest)) / (7 * 864e5)) + 1));
    const weeks = Array.from({ length: nWeeks }, (_, i) => addDays(thisWeek, -7 * (nWeeks - 1 - i)));
    const startDate = weeks[0];
    const inRange = (d) => d >= startDate && d <= today;
    const weekIdx = (d) => weeks.findIndex((w) => d >= w && d < addDays(w, 7));
    const wkLabel = (w, i) => (nWeeks > 12 && i % Math.ceil(nWeeks / 8) !== 0 ? "" : `${Number(w.slice(8))}/${Number(w.slice(5, 7))}`);

    const sessions = data.sessions.filter((s) => inRange(s.date));

    // --- Lifts available for the exercise chart (any strength history) ---
    const lifts = new Map();
    for (const s of data.sessions)
      for (const ex of s.exercises || [])
        if (ex.type === "strength" && counted(ex).length) lifts.set(ex.exerciseId, (lifts.get(ex.exerciseId) || 0) + 1);
    const liftList = [...lifts.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
    if (!exerciseId || !lifts.has(exerciseId)) exerciseId = liftList[0] || null;

    // --- Exercise strength chart ---
    let liftHtml = `<p class="small faint" style="margin:0;">Log a few strength sessions and your lifts will chart here.</p>`;
    if (exerciseId) {
      const pts = [];
      for (const s of [...data.sessions].sort((a, b) => a.date.localeCompare(b.date))) {
        if (!inRange(s.date)) continue;
        const ex = (s.exercises || []).find((e) => e.exerciseId === exerciseId && e.type === "strength");
        const sets = ex ? counted(ex) : [];
        if (!sets.length) continue;
        const y = metric === "e1rm" ? Math.max(...sets.map((x) => e1rm(x.weight, x.reps))) : Math.max(...sets.map((x) => x.weight));
        pts.push({ x: new Date(s.date + "T00:00:00").getTime(), y: Math.round(y * 10) / 10, label: s.date.slice(5) });
      }
      const pb = personalBests(data.sessions, exerciseId);
      const change = pts.length >= 2 ? pts[pts.length - 1].y - pts[0].y : null;
      liftHtml = `
        <div class="field" style="margin-bottom:10px;">
          <select class="input" id="lift-select">${liftList
            .map((id) => `<option value="${escapeHtml(id)}" ${id === exerciseId ? "selected" : ""}>${escapeHtml(exById.get(id)?.name || "Removed exercise")}</option>`)
            .join("")}</select>
        </div>
        <div class="row" style="gap:8px; margin-bottom:8px;">
          <div class="chip ${metric === "e1rm" ? "active" : ""}" data-metric="e1rm">Est. 1-rep max</div>
          <div class="chip ${metric === "top" ? "active" : ""}" data-metric="top">Heaviest set</div>
        </div>
        ${lineChart(pts, { height: 150, unit: ` ${unit}` })}
        <div class="grid-2 mt-12">
          <div class="stat-tile"><div class="stat-tile-value">${pb.strongest ? Math.round(pb.strongest.e1rm * 10) / 10 : "–"}</div><div class="stat-tile-label">Best est. 1RM (${unit})</div></div>
          <div class="stat-tile"><div class="stat-tile-value">${change == null ? "–" : (change >= 0 ? "+" : "") + Math.round(change * 10) / 10}</div><div class="stat-tile-label">Change in this period (${unit})</div></div>
        </div>`;
    }

    // --- Weekly strength volume (sum of weight × reps) ---
    const vol = new Array(nWeeks).fill(0);
    const sessCount = new Array(nWeeks).fill(0);
    const cardioMin = new Array(nWeeks).fill(0);
    const setsByGroup = {};
    for (const s of sessions) {
      const wi = weekIdx(s.date);
      if (wi < 0) continue;
      sessCount[wi]++;
      for (const ex of s.exercises || []) {
        if (ex.type === "cardio") {
          cardioMin[wi] += Number(ex.durationMin) || 0;
          continue;
        }
        const sets = counted(ex);
        vol[wi] += sets.reduce((n, x) => n + x.weight * x.reps, 0);
        const g = exById.get(ex.exerciseId)?.groupLabel || "Other";
        setsByGroup[g] = (setsByGroup[g] || 0) + sets.length;
      }
    }
    const volBars = weeks.map((w, i) => ({ label: wkLabel(w, i), value: Math.round(vol[i]) }));
    const sessBars = weeks.map((w, i) => ({ label: wkLabel(w, i), value: sessCount[i] }));
    const cardioBars = weeks.map((w, i) => ({ label: wkLabel(w, i), value: Math.round(cardioMin[i]) }));
    const groupRows = Object.entries(setsByGroup).sort((a, b) => b[1] - a[1]);
    const maxPerWeek = Math.max(1, ...groupRows.map(([, n]) => n / nWeeks));

    // --- Body weight & calories ---
    const bw = data.bodyWeight
      .filter((b) => inRange(b.date))
      .map((b) => ({ x: new Date(b.date + "T00:00:00").getTime(), y: b.weight, label: b.date.slice(5) }));
    const calByDay = {};
    for (const f of data.food) if (inRange(f.date)) calByDay[f.date] = (calByDay[f.date] || 0) + (Number(f.calories) || 0) * (f.quantity || 1);
    const calSum = new Array(nWeeks).fill(0);
    const calDays = new Array(nWeeks).fill(0);
    for (const [d, c] of Object.entries(calByDay)) {
      const wi = weekIdx(d);
      if (wi >= 0) {
        calSum[wi] += c;
        calDays[wi]++;
      }
    }
    const calBars = weeks.map((w, i) => ({ label: wkLabel(w, i), value: calDays[i] ? Math.round(calSum[i] / calDays[i]) : 0 }));
    const goal = data.settings.calorieGoal;

    // --- Headline numbers ---
    const totalPRs = sessions.reduce((n, s) => n + findPRs(s, data.sessions).length, 0);
    const totalVol = vol.reduce((a, b) => a + b, 0);

    main.innerHTML = `
      <div class="row-between section">
        <a href="#/train" class="btn-icon" aria-label="Back">${icons.chevronLeft}</a>
        <div style="font-weight:800;">Progress</div>
        <span style="width:36px;"></span>
      </div>

      <div class="chip-row section">
        ${RANGES.map((r) => `<div class="chip ${r.id === range ? "active" : ""}" data-range="${r.id}">${r.label}</div>`).join("")}
      </div>

      <div class="grid-2 section">
        <div class="stat-tile"><div class="stat-tile-value">${sessions.length}</div><div class="stat-tile-label">Sessions</div></div>
        <div class="stat-tile"><div class="stat-tile-value">${totalPRs}</div><div class="stat-tile-label">New PRs 🏆</div></div>
      </div>

      <div class="section"><div class="section-title mb-8">Lift progress</div><div class="card">${liftHtml}</div></div>

      <div class="section">
        <div class="section-title mb-8">Weekly training volume</div>
        <div class="card">${totalVol ? barChart(volBars, { height: 150, showValues: true }) : `<p class="small faint" style="margin:0;">No strength sets in this period.</p>`}
        <p class="small faint mt-8" style="margin-bottom:0;">Weight × reps, summed (${unit}). Trending up over weeks is a good sign you're progressing.</p></div>
      </div>

      <div class="section">
        <div class="section-title mb-8">Sets per muscle group</div>
        <div class="card">
          ${
            groupRows.length
              ? groupRows
                  .map(([g, n]) => {
                    const perWeek = Math.round((n / nWeeks) * 10) / 10;
                    return `<div class="row" style="gap:10px; margin-bottom:8px; align-items:center;">
                      <div class="small" style="width:80px; font-weight:700;">${escapeHtml(g)}</div>
                      <div style="flex:1; height:10px; border-radius:99px; background:var(--surface-2); overflow:hidden;"><div style="height:100%; width:${Math.min(100, (perWeek / maxPerWeek) * 100)}%; background:var(--primary);"></div></div>
                      <div class="small muted" style="width:62px; text-align:right;">${perWeek}/wk</div>
                    </div>`;
                  })
                  .join("") +
                `<p class="small faint" style="margin-bottom:0;">Average sets per week. A common rule of thumb is roughly 10–20 hard sets per muscle group per week — a guide, not a target for everyone. A group missing here simply hasn't been trained in this period.</p>`
              : `<p class="small faint" style="margin:0;">No strength sets in this period.</p>`
          }
        </div>
      </div>

      <div class="section">
        <div class="section-title mb-8">Consistency</div>
        <div class="card">
          <div class="small muted mb-8">Sessions per week</div>${barChart(sessBars, { height: 120, showValues: true })}
          <div class="small muted mt-12 mb-8">Cardio minutes per week</div>${barChart(cardioBars, { height: 120, showValues: true })}
        </div>
      </div>

      <div class="section">
        <div class="section-title mb-8">Calorie target check</div>
        ${targetCardHtml(estimateTarget(data, today), data.settings)}
      </div>

      <div class="section">
        <div class="section-title mb-8">Calories &amp; body weight</div>
        <div class="card">
          <div class="small muted mb-8">Average daily calories (days you logged)${goal ? ` · goal ${goal}` : ""}</div>
          ${calBars.some((b) => b.value) ? barChart(calBars, { height: 130, showValues: true }) : `<p class="small faint" style="margin:0;">No food logged in this period.</p>`}
          <div class="small muted mt-12 mb-8">Body weight (${unit})</div>
          ${bw.length ? lineChart(bw, { height: 130, unit: ` ${unit}`, goal: data.settings.goalBodyWeight || null }) : `<p class="small faint" style="margin:0;">No weigh-ins in this period.</p>`}
        </div>
      </div>
    `;

    main.querySelector("#apply-target")?.addEventListener("click", (e) => {
      const kcal = Number(e.currentTarget.dataset.kcal);
      updateSettings({ calorieGoal: kcal });
      const macros = getData().settings;
      toast(
        macros.proteinGoal || macros.carbsGoal || macros.fatGoal
          ? `Daily target set to ${kcal} kcal. Your macro targets weren't changed — re-check them in More → Goals`
          : `Daily target set to ${kcal} kcal`,
        { type: "success", duration: 4500 }
      );
      draw();
    });
    main.querySelectorAll("[data-range]").forEach((c) =>
      c.addEventListener("click", () => {
        range = Number(c.dataset.range);
        draw();
      })
    );
    main.querySelectorAll("[data-metric]").forEach((c) =>
      c.addEventListener("click", () => {
        metric = c.dataset.metric;
        draw();
      })
    );
    document.getElementById("lift-select")?.addEventListener("change", (e) => {
      exerciseId = e.target.value;
      draw();
    });
  }
  draw();
}

const fmt = (n) => Number(n).toLocaleString();

// The "Calorie target check" card — see adaptive.js for how it's worked out.
function targetCardHtml(est, settings) {
  const unit = est.unit;
  if (est.status === "needs-data") {
    const row = (label, have, need, extra = "") => {
      const pct = Math.min(100, Math.round((have / need) * 100));
      return `<div style="margin-bottom:10px;">
        <div class="row-between small"><span style="font-weight:700;">${label}</span><span class="muted">${have} / ${need}${extra}</span></div>
        <div style="height:6px; border-radius:99px; background:var(--surface-2); margin-top:4px; overflow:hidden;"><div style="height:100%; width:${pct}%; background:${pct >= 100 ? "var(--success)" : "var(--primary)"};"></div></div>
      </div>`;
    };
    return `<div class="card">
      <p class="small muted" style="margin-top:0;">I can work out a calorie target from your own results — what you eat vs. how your weight actually moves — once there's about four weeks to go on:</p>
      ${row("Days with food logged (last 4 weeks)", est.foodDays, est.need.foodDays)}
      ${row("Weigh-ins", est.weighIns, est.need.weighIns)}
      ${row("Days between first and last weigh-in", est.spanDays, est.need.spanDays)}
      <p class="small faint" style="margin-bottom:0;">Log everything you eat (even the bad days) and weigh yourself a couple of times a week.</p>
    </div>`;
  }
  if (est.status === "implausible") {
    return `<div class="card"><p class="small" style="margin:0;">The numbers don't add up yet — they suggest burning about ${fmt(est.burnPerDay)} kcal a day, which usually means some days weren't fully logged. I'd rather not give a target from that. Keep logging everything for a couple more weeks.</p></div>`;
  }
  const rate = est.kgPerWeek;
  const rateText = Math.abs(rate) < 0.05 ? "roughly steady" : `${rate > 0 ? "up" : "down"} ${Math.abs(rate)} ${unit} a week`;
  const goalTxt = settings.goalBodyWeight ? `${settings.goalBodyWeight} ${unit}` : "";
  const why =
    est.direction === "lose"
      ? `That includes a gentle ${fmt(Math.abs(est.adjustment))} kcal a day deficit towards ${goalTxt}${est.weeksToGoal ? ` — roughly ${est.weeksToGoal} weeks at your current pace` : ""}.`
      : est.direction === "gain"
        ? `That includes a gentle ${fmt(est.adjustment)} kcal a day surplus towards ${goalTxt}.`
        : `That's about what it takes to hold your weight${goalTxt ? ` (you're at your ${goalTxt} goal)` : ""}.`;
  const action = est.close
    ? `<div class="small" style="color:var(--success); font-weight:700;">${icons.check} Your current target of ${fmt(est.current)} kcal is about right.</div>`
    : `<div class="small muted mb-8">Your target now: ${est.current ? fmt(est.current) + " kcal" : "not set"}</div>
       <button class="btn btn-primary btn-block" id="apply-target" data-kcal="${est.suggested}">Use ${fmt(est.suggested)} kcal</button>
       <p class="small faint mt-8" style="margin-bottom:0;">Nothing changes unless you tap this. You can edit it any time in More → Goals.</p>`;
  return `<div class="card">
    <p class="small muted" style="margin:0 0 12px;">Over the last 4 weeks you logged an average of <b>${fmt(est.avgIntake)} kcal</b> a day, and your weight trend is <b>${rateText}</b> (about ${est.trendWeight} ${unit} now). That points to you burning around <b>${fmt(est.burnPerDay)} kcal</b> a day${est.avgBurned ? `, including about ${est.avgBurned} from exercise you've logged` : ""}.</p>
    <div style="background:var(--surface-2); border-radius:12px; padding:12px; margin-bottom:12px;">
      <div class="small muted">Suggested daily target</div>
      <div style="font-size:26px; font-weight:800;">${fmt(est.suggested)} kcal</div>
      <div class="small muted">before exercise — workouts you log add to it each day on the Food page</div>
    </div>
    <p class="small" style="margin:0 0 10px;">${why}</p>
    ${est.flooredAt ? `<p class="small" style="color:var(--warning);">⚠ That worked out below ${fmt(est.flooredAt)} kcal, which is too low to recommend, so it's held at ${fmt(est.flooredAt)}. If you really burn this little, double-check that everything is being logged.</p>` : ""}
    ${action}
    <p class="small faint mt-8" style="margin-bottom:0;">Based on ${est.foodDays} logged days and ${est.weighIns} weigh-ins (${est.confidence} confidence). It's only as accurate as your logging — missed meals make it come out too low. A general guide, not medical advice; not for under-18s, pregnancy or medical conditions.</p>
  </div>`;
}
