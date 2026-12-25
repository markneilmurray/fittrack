// Modal for viewing and editing a session that's already been logged —
// reached from the Calendar day sheet, Train's "Recent sessions" and the
// History page. Edits a deep copy and only writes back on Save.
import { getSession, updateSession, deleteSession, getAllExercises, getData } from "../store.js";
import { openModal, closeModal, confirmDialog } from "./modal.js";
import { toast } from "./toast.js";
import { escapeHtml } from "../utils.js";

export function openSessionEditor(sessionId, { onChange } = {}) {
  const original = getSession(sessionId);
  if (!original) return;
  const unit = getData().settings.unit;
  const work = JSON.parse(JSON.stringify(original));
  const nameOf = (id) => getAllExercises().find((e) => e.id === id)?.name || "Removed exercise";

  function html() {
    return `
      <div class="modal-title">Edit session</div>
      <div class="input-row">
        <div class="field"><label>Name</label><input class="input" id="se-name" value="${escapeHtml(work.name || "")}" /></div>
        <div class="field"><label>Date</label><input class="input" id="se-date" type="date" value="${work.date}" /></div>
      </div>
      <div class="stack mb-12">
        ${work.exercises.map((e, i) => exerciseBlock(e, i)).join("")}
      </div>
      <div class="modal-actions" style="justify-content:space-between;">
        <button class="btn btn-ghost" id="se-delete" style="color:var(--danger);">Delete</button>
        <div class="row" style="gap:8px;">
          <button class="btn btn-ghost" data-close-modal>Cancel</button>
          <button class="btn btn-primary" id="se-save">Save</button>
        </div>
      </div>`;
  }

  function exerciseBlock(e, i) {
    if (e.type === "strength") {
      return `
        <div class="session-ex-row">
          <div class="session-ex-name mb-8">${escapeHtml(nameOf(e.exerciseId))}</div>
          <table class="set-table">
            <thead><tr><th></th><th>${unit}</th><th>Reps</th><th></th></tr></thead>
            <tbody>
              ${(e.sets || [])
                .map(
                  (s, si) => `
                <tr>
                  <td class="set-num">${si + 1}</td>
                  <td><input class="input" type="number" inputmode="decimal" value="${s.weight ?? ""}" data-set="${i}:${si}:weight" /></td>
                  <td><input class="input" type="number" inputmode="numeric" value="${s.reps ?? ""}" data-set="${i}:${si}:reps" /></td>
                  <td><button class="btn-icon" data-remove-set="${i}:${si}" title="Remove set" style="width:32px;height:32px;">×</button></td>
                </tr>`
                )
                .join("")}
            </tbody>
          </table>
          <button class="btn btn-ghost btn-sm mt-8" data-add-set="${i}">+ Add set</button>
        </div>`;
    }
    return `
      <div class="session-ex-row">
        <div class="session-ex-name mb-8">${escapeHtml(nameOf(e.exerciseId))}</div>
        <div class="input-row">
          <div class="field" style="margin-bottom:0;"><label>Duration (min)</label><input class="input" type="number" min="0" value="${e.durationMin ?? ""}" data-cardio="${i}:durationMin" /></div>
          <div class="field" style="margin-bottom:0;"><label>Distance (km)</label><input class="input" type="number" step="0.1" min="0" value="${e.distanceKm ?? ""}" data-cardio="${i}:distanceKm" /></div>
        </div>
        <div class="field mt-8" style="margin-bottom:0;"><label>Calories burned</label><input class="input" type="number" min="0" value="${e.caloriesBurned ?? ""}" data-cardio="${i}:caloriesBurned" /></div>
      </div>`;
  }

  function mount() {
    const card = openModal(html(), { onMount: wire });
    return card;
  }

  function wire(card) {
    card.querySelector("#se-name").addEventListener("input", (ev) => (work.name = ev.target.value));
    card.querySelector("#se-date").addEventListener("input", (ev) => (work.date = ev.target.value));
    card.querySelectorAll("[data-set]").forEach((input) =>
      input.addEventListener("input", () => {
        const [i, si, field] = input.dataset.set.split(":");
        work.exercises[Number(i)].sets[Number(si)][field] = input.value;
      })
    );
    card.querySelectorAll("[data-cardio]").forEach((input) =>
      input.addEventListener("input", () => {
        const [i, field] = input.dataset.cardio.split(":");
        work.exercises[Number(i)][field] = input.value === "" ? null : Number(input.value);
      })
    );
    card.querySelectorAll("[data-add-set]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const sets = work.exercises[Number(btn.dataset.addSet)].sets;
        const prev = sets[sets.length - 1];
        sets.push({ weight: prev?.weight ?? "", reps: prev?.reps ?? "", done: true });
        mount();
      })
    );
    card.querySelectorAll("[data-remove-set]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const [i, si] = btn.dataset.removeSet.split(":").map(Number);
        work.exercises[i].sets.splice(si, 1);
        mount();
      })
    );
    card.querySelector("#se-save").addEventListener("click", () => {
      if (!work.date) {
        toast("Pick a date first", { type: "danger" });
        return;
      }
      updateSession(sessionId, { name: work.name?.trim() || original.name, date: work.date, exercises: work.exercises });
      closeModal();
      toast("Session updated", { type: "success" });
      if (onChange) onChange();
    });
    card.querySelector("#se-delete").addEventListener("click", async () => {
      const ok = await confirmDialog("Delete this whole session? This can't be undone.");
      if (ok) {
        deleteSession(sessionId);
        toast("Session deleted");
        if (onChange) onChange();
      } else {
        mount(); // cancelled — back to the editor (it was replaced by the dialog)
      }
    });
  }

  mount();
}
