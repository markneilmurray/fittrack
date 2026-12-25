import { getData, getAllExercises } from "../store.js";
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
        <div class="section-title mb-8">Calories &amp; body weight</div>
        <div class="card">
          <div class="small muted mb-8">Average daily calories (days you logged)${goal ? ` · goal ${goal}` : ""}</div>
          ${calBars.some((b) => b.value) ? barChart(calBars, { height: 130, showValues: true }) : `<p class="small faint" style="margin:0;">No food logged in this period.</p>`}
          <div class="small muted mt-12 mb-8">Body weight (${unit})</div>
          ${bw.length ? lineChart(bw, { height: 130, unit: ` ${unit}`, goal: data.settings.goalBodyWeight || null }) : `<p class="small faint" style="margin:0;">No weigh-ins in this period.</p>`}
        </div>
      </div>
    `;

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
