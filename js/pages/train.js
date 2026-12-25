import { TEMPLATES } from "../data/templates.js";
import { getData, setDraft, clearDraft, isTemplateCustomized, getUserTemplates, deleteUserTemplate, getActiveProgramme } from "../store.js";
import { navigate } from "../router.js";
import { icons } from "../components/icons.js";
import { confirmDialog } from "../components/modal.js";
import { toast } from "../components/toast.js";
import { openSessionEditor } from "../components/sessionEditor.js";
import { formatDate, escapeHtml } from "../utils.js";

const TYPE_BADGE = { cardio: "badge-cardio", strength: "badge-strength", mixed: "badge-muted" };

export function renderTrain(main) {
  const data = getData();
  const draft = data.draft;
  const recent = data.sessions.slice(0, 5);
  const userTemplates = getUserTemplates();

  main.innerHTML = `
    ${
      draft
        ? `<div class="card section" style="border-color:var(--primary);">
            <div class="row-between">
              <div>
                <div style="font-weight:800;">${draft.status === "active" ? "Workout in progress" : "Session being built"}</div>
                <div class="muted small mt-8">${draft.exercises.length} exercise${draft.exercises.length === 1 ? "" : "s"} · ${escapeHtml(draft.name || "Custom Session")}</div>
              </div>
              <div class="row" style="gap:8px;">
                <button class="btn btn-primary btn-sm" id="resume-btn">Resume</button>
                <button class="btn-icon" id="dismiss-draft-btn" title="Discard this session">${icons.x}</button>
              </div>
            </div>
          </div>`
        : ""
    }

    <div class="section">
      <div class="section-head"><div class="section-title">Start a session</div></div>
      <div class="grid-2">
        ${TEMPLATES.map(
          (t) => `
          <div class="template-card card-tap" data-template="${t.id}">
            <div class="row-between" style="margin-bottom:8px;">
              <span class="badge ${TYPE_BADGE[t.type] || "badge-strength"}">${t.type}</span>
              ${isTemplateCustomized(t.id) ? `<span class="badge badge-muted">Edited</span>` : ""}
            </div>
            <div class="template-name">${t.name}</div>
            <div class="template-blurb">${t.blurb}</div>
          </div>
        `
        ).join("")}
        ${userTemplates
          .map(
            (t) => `
          <div class="template-card card-tap" data-template="${t.id}">
            <div class="row-between" style="margin-bottom:8px;">
              <span class="badge ${TYPE_BADGE[t.type] || "badge-strength"}">${t.type}</span>
              <button class="btn-icon" style="width:26px; height:26px;" data-delete-template="${t.id}" title="Delete template">${icons.trash}</button>
            </div>
            <div class="template-name">${escapeHtml(t.name)}</div>
            <div class="template-blurb">${escapeHtml(t.blurb)}</div>
          </div>
        `
          )
          .join("")}
      </div>
      <button class="btn btn-secondary btn-block mt-12" id="custom-btn">${icons.plus} Custom session</button>
    </div>

    <a href="#/programmes" class="list-item section" style="text-decoration:none; color:inherit;">
      <div class="list-item-body">
        <div class="list-item-title">Programmes</div>
        <div class="list-item-sub">${getActiveProgramme() ? `Following: ${escapeHtml(getActiveProgramme().name)}` : "Follow a multi-week plan — it tells you what's on each day"}</div>
      </div>
      <span class="faint">${icons.chevronRight}</span>
    </a>

    <a href="#/progress" class="list-item section" style="text-decoration:none; color:inherit;">
      <div class="list-item-body">
        <div class="list-item-title">Progress &amp; charts</div>
        <div class="list-item-sub">Lift progress, weekly volume, muscle balance, calories vs weight</div>
      </div>
      <span class="faint">${icons.chevronRight}</span>
    </a>

    <div class="section">
      <div class="section-head">
        <div class="section-title">Exercise library</div>
        <a href="#/library" class="section-link">Browse all</a>
      </div>
    </div>

    ${
      recent.length
        ? `<div class="section">
            <div class="section-head"><div class="section-title">Recent sessions</div><a href="#/history" class="section-link">See all</a></div>
            <div class="stack">
              ${recent
                .map(
                  (s) => `
                <div class="list-item">
                  <div class="list-item-body" data-edit-session="${s.id}" style="cursor:pointer;">
                    <div class="list-item-title">${escapeHtml(s.name || "Session")}</div>
                    <div class="list-item-sub">${formatDate(s.date)} · ${s.exercises.length} exercises</div>
                  </div>
                  <button class="btn btn-secondary btn-sm" data-repeat="${s.id}">Repeat</button>
                </div>
              `
                )
                .join("")}
            </div>
          </div>`
        : ""
    }
  `;

  document.getElementById("resume-btn")?.addEventListener("click", () => {
    navigate(draft.status === "active" ? "/session/active" : "/session/build");
  });
  document.getElementById("dismiss-draft-btn")?.addEventListener("click", async () => {
    const ok = await confirmDialog(
      draft.status === "active" ? "Discard this workout? Nothing logged will be saved." : "Discard this session?",
      { okLabel: "Discard" }
    );
    if (ok) {
      clearDraft();
      toast("Session discarded");
      renderTrain(main);
    }
  });
  document.getElementById("custom-btn").addEventListener("click", () => navigate("/session/build"));
  main.querySelectorAll("[data-template]").forEach((el) =>
    el.addEventListener("click", () => navigate(`/session/build?template=${el.dataset.template}`))
  );
  main.querySelectorAll("[data-delete-template]").forEach((btn) =>
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const ok = await confirmDialog("Delete this template?", { okLabel: "Delete" });
      if (ok) {
        deleteUserTemplate(btn.dataset.deleteTemplate);
        renderTrain(main);
      }
    })
  );
  main.querySelectorAll("[data-edit-session]").forEach((el) =>
    el.addEventListener("click", () => openSessionEditor(el.dataset.editSession, { onChange: () => renderTrain(main) }))
  );
  main.querySelectorAll("[data-repeat]").forEach((el) =>
    el.addEventListener("click", () => repeatSession(el.dataset.repeat))
  );

  function repeatSession(sessionId) {
    const s = data.sessions.find((x) => x.id === sessionId);
    if (!s) return;
    const newDraft = {
      date: new Date().toISOString().slice(0, 10),
      name: s.name,
      exercises: s.exercises.map((e) =>
        e.type === "strength"
          ? { ...e, sets: e.sets.map(() => ({ weight: "", reps: "", done: false })) }
          : { ...e, distanceKm: null }
      ),
    };
    setDraft(newDraft);
    navigate("/session/build");
  }
}
