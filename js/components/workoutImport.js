// "Import workouts" flow: pick files -> review (type, calories, which to keep)
// -> save as cardio sessions. Calories imported here feed the day's food
// allowance exactly like calories typed into a cardio exercise by hand.
import { getData, getAllExercises, addSession } from "../store.js";
import { parseWorkoutFile, guessExerciseId } from "../importWorkouts.js";
import { openModal, closeModal } from "./modal.js";
import { toast } from "./toast.js";
import { escapeHtml, formatDate, todayStr, addDays } from "../utils.js";

export function openWorkoutImport({ onDone } = {}) {
  const input = document.createElement("input");
  input.type = "file";
  input.multiple = true;
  input.accept = ".gpx,.tcx,.xml,application/gpx+xml,application/xml,text/xml";
  input.addEventListener("change", async () => {
    const files = [...input.files];
    if (!files.length) return;
    const card = openModal(`<div class="modal-title">Import workouts</div><p id="wi-status" class="small muted">Reading…</p>`);
    const status = card.querySelector("#wi-status");
    const activities = [];
    let skipped = 0;
    const errors = [];
    for (const f of files) {
      try {
        const r = await parseWorkoutFile(f, (p) => (status.textContent = `Reading ${f.name}… ${Math.round(p * 100)}%`));
        activities.push(...r.activities);
        skipped += r.skipped || 0;
      } catch (err) {
        errors.push(err.message);
      }
    }
    showReview(activities, skipped, errors);
  });
  input.click();

  function showReview(all, skipped, errors) {
    // Drop anything already imported (same start time + duration), and
    // duplicates within the selected files themselves.
    const existing = new Set(getData().sessions.map((s) => s.importKey).filter(Boolean));
    const seen = new Set();
    let dupes = 0;
    const fresh = all
      .filter((a) => {
        if (existing.has(a.key) || seen.has(a.key)) {
          dupes++;
          return false;
        }
        seen.add(a.key);
        return true;
      })
      .sort((a, b) => b.startISO.localeCompare(a.startISO));

    const cutoff = addDays(todayStr(), -180);
    let showOlder = false;
    const cardioExercises = getAllExercises().filter((e) => e.category === "cardio");
    const state = fresh.map((a) => ({
      a,
      on: a.date >= cutoff,
      exerciseId: guessExerciseId(a.sport) || guessExerciseId(a.name) || "Running_Outdoor",
      calories: a.calories ?? "",
    }));

    function render() {
      const visible = state.filter((s) => showOlder || s.a.date >= cutoff);
      const hiddenOlder = state.length - state.filter((s) => s.a.date >= cutoff).length;
      const card = openModal(
        `
        <div class="modal-title">Import workouts</div>
        ${errors.map((e) => `<p class="small" style="color:var(--danger);">${escapeHtml(e)}</p>`).join("")}
        ${
          visible.length
            ? `<p class="small muted mb-8">Check the exercise type for each and add calories if you have them — calories are added to that day's food allowance.</p>
               <div class="stack mb-12">${visible
                 .map((s, i) => {
                   const idx = state.indexOf(s);
                   return `<div class="list-item" style="align-items:flex-start; flex-direction:column; gap:8px;">
                    <label class="row" style="gap:10px; width:100%;">
                      <input type="checkbox" data-wi-on="${idx}" ${s.on ? "checked" : ""} style="width:20px;height:20px;" />
                      <div class="list-item-body"><div class="list-item-title" style="font-size:13px;">${formatDate(s.a.date)} · ${s.a.durationMin} min${s.a.distanceKm ? ` · ${s.a.distanceKm} km` : ""}</div></div>
                    </label>
                    <div class="input-row" style="width:100%;">
                      <select class="input" data-wi-ex="${idx}">${cardioExercises
                        .map((e) => `<option value="${e.id}" ${e.id === s.exerciseId ? "selected" : ""}>${escapeHtml(e.name)}</option>`)
                        .join("")}</select>
                      <input class="input" type="number" min="0" inputmode="numeric" placeholder="kcal" value="${s.calories}" data-wi-cal="${idx}" style="max-width:90px;" />
                    </div>
                  </div>`;
                 })
                 .join("")}</div>`
            : `<p class="small muted">No new workouts found in ${hiddenOlder ? "the last 6 months" : "those files"}.</p>`
        }
        ${hiddenOlder && !showOlder ? `<button class="btn btn-ghost btn-sm mb-8" id="wi-older">Show ${hiddenOlder} older workout${hiddenOlder === 1 ? "" : "s"}</button>` : ""}
        <p class="small faint">${dupes ? `${dupes} already imported (skipped). ` : ""}${skipped ? `${skipped} non-cardio or unsupported workouts ignored.` : ""}</p>
        <div class="modal-actions">
          <button class="btn btn-ghost" data-close-modal>Cancel</button>
          <button class="btn btn-primary" id="wi-save" ${state.some((s) => s.on) ? "" : "disabled"}>Import ${state.filter((s) => s.on).length}</button>
        </div>`
      );
      card.querySelectorAll("[data-wi-on]").forEach((c) =>
        c.addEventListener("change", () => {
          state[Number(c.dataset.wiOn)].on = c.checked;
          const n = state.filter((s) => s.on).length;
          const btn = card.querySelector("#wi-save");
          btn.textContent = `Import ${n}`;
          btn.disabled = n === 0;
        })
      );
      card.querySelectorAll("[data-wi-ex]").forEach((sel) =>
        sel.addEventListener("change", () => (state[Number(sel.dataset.wiEx)].exerciseId = sel.value))
      );
      card.querySelectorAll("[data-wi-cal]").forEach((inp) =>
        inp.addEventListener("input", () => (state[Number(inp.dataset.wiCal)].calories = inp.value))
      );
      card.querySelector("#wi-older")?.addEventListener("click", () => {
        showOlder = true;
        for (const s of state) if (s.a.date < cutoff) s.on = false; // older ones start unticked
        render();
      });
      card.querySelector("#wi-save").addEventListener("click", () => {
        const picked = state.filter((s) => s.on);
        for (const s of picked) {
          const ex = getAllExercises().find((e) => e.id === s.exerciseId);
          addSession({
            date: s.a.date,
            completedAt: s.a.startISO,
            name: ex ? ex.name : s.a.name,
            type: "cardio",
            importKey: s.a.key,
            exercises: [
              {
                exerciseId: s.exerciseId,
                type: "cardio",
                durationMin: s.a.durationMin,
                distanceKm: s.a.distanceKm,
                caloriesBurned: s.calories === "" ? null : Number(s.calories),
                done: true,
              },
            ],
          });
        }
        closeModal();
        toast(`Imported ${picked.length} workout${picked.length === 1 ? "" : "s"}`, { type: "success" });
        if (onDone) onDone();
      });
    }
    render();
  }
}
