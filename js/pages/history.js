import { getData } from "../store.js";
import { findPRs } from "../records.js";
import { formatDate, escapeHtml } from "../utils.js";
import { icons } from "../components/icons.js";
import { openSessionEditor } from "../components/sessionEditor.js";

// Every logged workout, newest first, grouped by month. Tap one to view or
// edit it (fix a wrong weight, add a forgotten set, change the date, delete).
export function renderHistory(main) {
  function draw() {
    const all = getData().sessions;
    const sessions = [...all].sort(
      (a, b) => (b.date || "").localeCompare(a.date || "") || (b.completedAt || "").localeCompare(a.completedAt || "")
    );
    const groups = [];
    for (const s of sessions) {
      const key = (s.date || "").slice(0, 7);
      let g = groups[groups.length - 1];
      if (!g || g.key !== key) {
        g = { key, items: [] };
        groups.push(g);
      }
      g.items.push(s);
    }
    const monthLabel = (key) =>
      new Date(key + "-01T00:00:00").toLocaleDateString(undefined, { month: "long", year: "numeric" });

    main.innerHTML = `
      <div class="row-between section">
        <a href="#/train" class="btn-icon" aria-label="Back">${icons.chevronLeft}</a>
        <div style="font-weight:800;">Workout history</div>
        <span style="width:36px;"></span>
      </div>
      ${
        groups.length
          ? groups
              .map(
                (g) => `
        <div class="section">
          <div class="section-title mb-8">${monthLabel(g.key)}</div>
          <div class="stack">
            ${g.items
              .map(
                (s) => `
              <div class="list-item" data-edit-session="${s.id}" style="cursor:pointer;">
                <div class="list-item-body">
                  <div class="list-item-title">${escapeHtml(s.name || "Session")}</div>
                  <div class="list-item-sub">${formatDate(s.date)} · ${s.exercises.length} exercises${(() => { const n = findPRs(s, all).length; return n ? ` · 🏆 ${n} PR${n > 1 ? "s" : ""}` : ""; })()}</div>
                </div>
                <span class="faint">${icons.edit}</span>
              </div>`
              )
              .join("")}
          </div>
        </div>`
              )
              .join("")
          : `<div class="empty-state">${icons.dumbbell}<div class="empty-state-title">No workouts yet</div><p class="small">Finished sessions show up here.</p></div>`
      }
    `;
    main.querySelectorAll("[data-edit-session]").forEach((el) =>
      el.addEventListener("click", () => openSessionEditor(el.dataset.editSession, { onChange: draw }))
    );
  }
  draw();
}
