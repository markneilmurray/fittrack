import { getData, getAllExercises, setDraft, clearDraft, addSession, getLastPerformance } from "../store.js";
import { navigate } from "../router.js";
import { icons } from "../components/icons.js";
import { confirmDialog } from "../components/modal.js";
import { toast } from "../components/toast.js";
import { escapeHtml, exerciseThumbHtml } from "../utils.js";
import { createRestTimer } from "../components/restTimer.js";
import { priorBest, e1rm, findPRs } from "../records.js";
import { suggestNext } from "../progression.js";

function exerciseOf(id) {
  return getAllExercises().find((e) => e.id === id);
}

export function renderActiveSession(main) {
  const draft = getData().draft;
  if (!draft) {
    navigate("/train");
    return;
  }
  const unit = getData().settings.unit;
  const restTimer = createRestTimer();
  // Sets already flagged as a PR this workout, so the badge survives a redraw.
  const prExercises = new Set();

  function persist() {
    setDraft(draft);
  }

  function countSets() {
    const totalSets = draft.exercises.reduce((n, e) => n + (e.type === "strength" ? e.sets.length : 1), 0);
    const doneSets = draft.exercises.reduce(
      (n, e) => n + (e.type === "strength" ? e.sets.filter((s) => s.done).length : e.done ? 1 : 0),
      0
    );
    return { totalSets, doneSets };
  }

  function updateProgress() {
    const { totalSets, doneSets } = countSets();
    const el = document.getElementById("sets-progress");
    if (el) el.textContent = `${doneSets}/${totalSets} sets logged`;
  }

  function draw() {
    const { totalSets, doneSets } = countSets();

    main.innerHTML = `
      <div class="row-between mb-12">
        <div>
          <div class="page-title" style="font-size:20px;">${escapeHtml(draft.name)}</div>
          <div class="muted small" id="sets-progress">${doneSets}/${totalSets} sets logged</div>
        </div>
        <button class="btn-icon" id="edit-btn" title="Edit exercises">${icons.edit}</button>
      </div>

      <div class="stack">
        ${draft.exercises.map((e, i) => exerciseCard(e, i)).join("")}
      </div>

      <button class="btn btn-primary btn-block mt-24" id="finish-btn">${icons.check} Finish Session</button>
      <button class="btn btn-ghost btn-block mt-8" id="cancel-btn">Discard workout</button>
    `;

    attachHandlers();
  }

  function exerciseCard(e, i) {
    const ex = exerciseOf(e.exerciseId);
    const last = getLastPerformance(e.exerciseId);
    if (e.type === "strength") {
      const hint = suggestNext(getData().sessions, e.exerciseId, e.targetReps, { unit, equipment: ex.equipment });
      return `
        <div class="session-ex-row" data-ex-card="${i}">
          <div class="session-ex-head">
            ${exerciseThumbHtml({ images: ex.images, className: "session-ex-thumb", alt: ex.name, placeholderIcon: ex.category === "cardio" ? icons.heart : icons.dumbbell })}
            <div class="spacer">
              <div class="session-ex-name">${escapeHtml(ex.name)}</div>
              <div class="session-ex-sub">Target ${e.targetReps} reps</div>
              ${last ? `<div class="last-time-pill">${icons.flame} Last: ${last.weight} ${unit} × ${last.reps}</div>` : ""}
              ${prExercises.has(i) ? `<div class="pr-pill">🏆 New PR</div>` : ""}
              ${
                hint
                  ? `<button type="button" class="hint-pill" data-hint="${i}" title="${escapeHtml(hint.reason)}">${hint.kind === "up" ? "⬆" : "➕"} Try ${hint.weight} ${unit} × ${hint.reps}</button>
                     <div class="small faint" style="margin-top:3px;">${escapeHtml(hint.reason)}</div>`
                  : ""
              }
            </div>
          </div>
          <table class="set-table">
            <thead><tr><th></th><th>${unit}</th><th>Reps</th><th></th></tr></thead>
            <tbody>
              ${e.sets
                .map(
                  (s, si) => `
                <tr>
                  <td class="set-num">${si + 1}</td>
                  <td><input class="input" type="number" inputmode="decimal" placeholder="${last ? last.weight : "0"}" value="${s.weight}" data-ex="${i}" data-set="${si}" data-field="weight" /></td>
                  <td><input class="input" type="number" inputmode="numeric" placeholder="${last ? last.reps : ex.default.reps}" value="${s.reps}" data-ex="${i}" data-set="${si}" data-field="reps" /></td>
                  <td><button class="set-done-btn ${s.done ? "done" : ""}" data-toggle-set="${i}:${si}">${icons.check}</button></td>
                </tr>
              `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      `;
    }
    return `
      <div class="session-ex-row">
        <div class="session-ex-head">
          ${exerciseThumbHtml({ images: ex.images, className: "session-ex-thumb", alt: ex.name, placeholderIcon: icons.heart })}
          <div class="spacer">
            <div class="session-ex-name">${escapeHtml(ex.name)}</div>
            <div class="session-ex-sub">Cardio</div>
            ${last ? `<div class="last-time-pill">${icons.flame} Last: ${last.durationMin} min</div>` : ""}
          </div>
          <button class="set-done-btn ${e.done ? "done" : ""}" data-toggle-cardio="${i}">${icons.check}</button>
        </div>
        <div class="input-row mt-8">
          <div class="field" style="margin-bottom:0;">
            <label>Duration (min)</label>
            <input class="input" type="number" min="0" value="${e.durationMin ?? ""}" data-cardio-field="${i}:durationMin" />
          </div>
          <div class="field" style="margin-bottom:0;">
            <label>Distance (km, optional)</label>
            <input class="input" type="number" step="0.1" min="0" value="${e.distanceKm ?? ""}" data-cardio-field="${i}:distanceKm" />
          </div>
        </div>
        <div class="field mt-8" style="margin-bottom:0;">
          <label>Calories burned (optional)</label>
          <input class="input" type="number" min="0" inputmode="numeric" placeholder="e.g. 250" value="${e.caloriesBurned ?? ""}" data-cardio-field="${i}:caloriesBurned" />
          <p class="small faint mt-8" style="margin-bottom:0;">Added back to today's food allowance once you finish this session.</p>
        </div>
      </div>
    `;
  }

  // Ticking a set done with the boxes left empty = "same as last time":
  // copy the previous set in this workout, else what you lifted last session.
  function autofillSet(exercise, ei, si) {
    const set = exercise.sets[si];
    const prev = si > 0 ? exercise.sets[si - 1] : null;
    const last = getLastPerformance(exercise.exerciseId);
    const fill = (field, value) => {
      if (set[field] !== "" && set[field] != null) return;
      if (value === "" || value == null) return;
      set[field] = String(value);
      const input = main.querySelector(`[data-ex="${ei}"][data-set="${si}"][data-field="${field}"]`);
      if (input) input.value = set[field];
    };
    fill("weight", prev?.weight || last?.weight);
    fill("reps", prev?.reps || last?.reps);
  }

  // Flags a set that beats everything lifted before (history + earlier sets
  // today) — only when there's history to beat.
  function checkPR(exercise, ei, si) {
    const set = exercise.sets[si];
    if (!(Number(set.weight) > 0 && Number(set.reps) > 0)) return;
    const before = priorBest(getData().sessions, exercise.exerciseId);
    if (!before) return;
    const mine = e1rm(set.weight, set.reps);
    const earlierToday = exercise.sets
      .slice(0, si)
      .filter((s) => s.done && Number(s.weight) > 0 && Number(s.reps) > 0)
      .map((s) => e1rm(s.weight, s.reps));
    const bar = Math.max(before.e1rm, ...earlierToday);
    if (mine <= bar + 1e-9) return;
    toast(`🏆 New PR! ${set.weight} ${unit} × ${set.reps}`, { type: "success" });
    if (!prExercises.has(ei)) {
      prExercises.add(ei);
      const head = main.querySelector(`[data-ex-card="${ei}"] .spacer`);
      if (head) head.insertAdjacentHTML("beforeend", `<div class="pr-pill">🏆 New PR</div>`);
    }
  }

  function attachHandlers() {
    main.querySelectorAll("[data-field]").forEach((input) =>
      input.addEventListener("input", () => {
        const ei = Number(input.dataset.ex);
        const si = Number(input.dataset.set);
        draft.exercises[ei].sets[si][input.dataset.field] = input.value;
        persist();
      })
    );
    main.querySelectorAll("[data-hint]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const ei = Number(btn.dataset.hint);
        const exercise = draft.exercises[ei];
        const hint = suggestNext(getData().sessions, exercise.exerciseId, exercise.targetReps, {
          unit,
          equipment: exerciseOf(exercise.exerciseId)?.equipment,
        });
        if (!hint) return;
        exercise.sets.forEach((set, si) => {
          if (set.done) return; // never overwrite a logged set
          set.weight = String(hint.weight);
          set.reps = String(hint.reps);
          const w = main.querySelector(`[data-ex="${ei}"][data-set="${si}"][data-field="weight"]`);
          const r = main.querySelector(`[data-ex="${ei}"][data-set="${si}"][data-field="reps"]`);
          if (w) w.value = set.weight;
          if (r) r.value = set.reps;
        });
        persist();
        toast(`Filled in ${hint.weight} ${unit} × ${hint.reps}`, { type: "success" });
      })
    );
    main.querySelectorAll("[data-toggle-set]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const [ei, si] = btn.dataset.toggleSet.split(":").map(Number);
        const exercise = draft.exercises[ei];
        const set = exercise.sets[si];
        set.done = !set.done;
        if (set.done) {
          autofillSet(exercise, ei, si);
          checkPR(exercise, ei, si);
          restTimer.start(getData().settings.restSeconds ?? 90);
        }
        persist();
        btn.classList.toggle("done", set.done);
        updateProgress();
      })
    );
    main.querySelectorAll("[data-toggle-cardio]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const ei = Number(btn.dataset.toggleCardio);
        draft.exercises[ei].done = !draft.exercises[ei].done;
        persist();
        btn.classList.toggle("done", draft.exercises[ei].done);
        updateProgress();
      })
    );
    main.querySelectorAll("[data-cardio-field]").forEach((input) =>
      input.addEventListener("input", () => {
        const [ei, field] = input.dataset.cardioField.split(":");
        draft.exercises[Number(ei)][field] = input.value === "" ? null : Number(input.value);
        persist();
      })
    );
    document.getElementById("edit-btn").addEventListener("click", () => navigate("/session/build"));
    document.getElementById("finish-btn").addEventListener("click", finish);
    document.getElementById("cancel-btn").addEventListener("click", async () => {
      const ok = await confirmDialog("Discard this workout? Nothing will be saved.", { okLabel: "Discard" });
      if (ok) {
        restTimer.stop();
        clearDraft();
        navigate("/dashboard");
      }
    });
  }

  function determineType() {
    const hasStrength = draft.exercises.some((e) => e.type === "strength");
    const hasCardio = draft.exercises.some((e) => e.type === "cardio");
    if (hasStrength && hasCardio) return "mixed";
    return hasCardio ? "cardio" : "strength";
  }

  function finish() {
    const session = {
      date: draft.date,
      name: draft.name,
      type: determineType(),
      templateId: draft.templateId || null,
      exercises: draft.exercises,
    };
    restTimer.stop();
    const saved = addSession(session);
    const prs = findPRs(saved, getData().sessions);
    clearDraft();
    toast(prs.length ? `Workout saved 💪 — ${prs.length} new PR${prs.length > 1 ? "s" : ""} 🏆` : "Workout saved 💪", {
      type: "success",
      duration: prs.length ? 4000 : 2600,
    });
    navigate("/dashboard");
  }

  draw();
  // Router calls this when leaving the page so the rest bar never lingers.
  return () => restTimer.stop();
}
