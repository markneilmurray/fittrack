import {
  getData,
  getProgrammes,
  getActiveProgramme,
  saveProgramme,
  deleteProgramme,
  setActiveProgramme,
  getUserTemplates,
} from "../store.js";
import { STARTERS, WEEKDAYS, WEEKDAYS_SHORT, allTemplates, templateName, programmeState } from "../programmes.js";
import { todayStr, escapeHtml } from "../utils.js";
import { navigate } from "../router.js";
import { openModal, closeModal, confirmDialog } from "../components/modal.js";
import { icons } from "../components/icons.js";
import { toast } from "../components/toast.js";

const dayLabel = (d) => new Date(d + "T00:00:00").toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

// Starts a template workout (or sends you back to a session already in progress).
export function startTemplateWorkout(templateId) {
  const draft = getData().draft;
  if (draft) {
    toast("Finish or discard the session you have in progress first");
    navigate(draft.status === "active" ? "/session/active" : "/session/build");
    return;
  }
  navigate(`/session/build?template=${templateId}`);
}

export function renderProgrammes(main) {
  function draw() {
    const data = getData();
    const today = todayStr();
    const userTemplates = getUserTemplates();
    const programmes = getProgrammes();
    const active = getActiveProgramme();
    const st = active ? programmeState(active, today, data.sessions, userTemplates) : null;
    const others = programmes.filter((p) => !active || p.id !== active.id);

    main.innerHTML = `
      <div class="row-between section">
        <a href="#/train" class="btn-icon" aria-label="Back">${icons.chevronLeft}</a>
        <div style="font-weight:800;">Programmes</div>
        <span style="width:36px;"></span>
      </div>

      ${
        active
          ? `<div class="card section" style="border-color:var(--primary);">
              <div class="row-between mb-8">
                <div>
                  <div style="font-weight:800; font-size:16px;">${escapeHtml(active.name)}</div>
                  <div class="small muted">${
                    st.status === "active"
                      ? `Week ${st.weekNo} of ${st.totalWeeks} · ${st.done} of ${st.planned} workouts done this week`
                      : st.status === "upcoming"
                        ? `Starts ${dayLabel(st.startsOn)} (${st.totalWeeks} weeks)`
                        : `Finished — ${st.totalWeeks} weeks complete 🎉`
                  }</div>
                </div>
                <button class="btn-icon" id="edit-active" title="Edit">${icons.edit}</button>
              </div>
              ${
                st.status === "active"
                  ? `<div class="stack">${st.week
                      .map((d, i) => {
                        const name = d.templateId ? templateName(d.templateId, userTemplates) : d.beforeStart ? "Before you started" : "Rest";
                        return `<div class="list-item" style="padding:8px 12px; ${d.isToday ? "border-color:var(--primary);" : ""}">
                          <div style="width:38px; font-weight:800; font-size:13px;" class="${d.isToday ? "" : "muted"}">${WEEKDAYS_SHORT[i]}</div>
                          <div class="list-item-body"><div class="list-item-title" style="font-size:14px; ${d.templateId ? "" : "color:var(--text-muted); font-weight:500;"}${d.beforeStart ? " font-style:italic;" : ""}">${escapeHtml(name)}</div></div>
                          ${
                            d.done
                              ? `<span class="badge badge-success">${icons.check} Done</span>`
                              : d.templateId && d.date >= today
                                ? `<button class="btn btn-primary btn-sm" data-start="${d.templateId}">Start</button>`
                                : d.templateId
                                  ? `<span class="small faint">Missed</span>`
                                  : ""
                          }
                        </div>`;
                      })
                      .join("")}</div>`
                  : st.status === "finished"
                    ? `<p class="small muted" style="margin:0;">Pick another programme below, or run this one again from its edit screen.</p>`
                    : ""
              }
              <div class="row mt-12" style="gap:8px;">
                <button class="btn btn-ghost btn-sm" id="end-active">Stop following</button>
              </div>
            </div>`
          : `<div class="card section"><p class="small muted" style="margin:0;">No programme active. Pick one below and Home will show you what's on each day, tick it off as you train, and track how many weeks you've got through.</p></div>`
      }

      ${
        others.length
          ? `<div class="section"><div class="section-title mb-8">Your programmes</div><div class="stack">${others
              .map(
                (p) => `<div class="list-item" style="padding:10px 12px;">
                  <div class="list-item-body"><div class="list-item-title">${escapeHtml(p.name)}</div>
                  <div class="list-item-sub">${p.weeks} weeks · ${p.schedule.filter(Boolean).length} days a week</div></div>
                  <div class="row" style="gap:4px;">
                    <button class="btn btn-secondary btn-sm" data-follow="${p.id}">Follow</button>
                    <button class="btn-icon" data-edit="${p.id}">${icons.edit}</button>
                    <button class="btn-icon" data-del="${p.id}">${icons.trash}</button>
                  </div>
                </div>`
              )
              .join("")}</div></div>`
          : ""
      }

      <div class="section">
        <div class="section-title mb-8">Start a programme</div>
        <div class="stack">
          ${STARTERS.map(
            (s) => `<div class="list-item card-tap" data-starter="${s.id}" style="cursor:pointer; padding:10px 12px;">
              <div class="list-item-body"><div class="list-item-title">${escapeHtml(s.name)}</div>
              <div class="list-item-sub">${escapeHtml(s.blurb)}</div></div>
              <span class="faint">${icons.chevronRight}</span>
            </div>`
          ).join("")}
          <button class="btn btn-secondary btn-block" id="build-own">${icons.plus} Build my own</button>
        </div>
        <p class="small faint mt-8">You can change the days, the workouts and the length before you begin. Workouts come from your templates — edit those under Train.</p>
      </div>
    `;

    main.querySelectorAll("[data-start]").forEach((b) => b.addEventListener("click", () => startTemplateWorkout(b.dataset.start)));
    document.getElementById("edit-active")?.addEventListener("click", () => openEditor(active));
    document.getElementById("end-active")?.addEventListener("click", async () => {
      const ok = await confirmDialog("Stop following this programme? Your logged workouts stay.", { okLabel: "Stop", danger: false });
      if (ok) {
        setActiveProgramme(null);
        draw();
      }
    });
    main.querySelectorAll("[data-follow]").forEach((b) =>
      b.addEventListener("click", () => {
        const p = programmes.find((x) => x.id === b.dataset.follow);
        openEditor(p, { restart: true });
      })
    );
    main.querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => openEditor(programmes.find((x) => x.id === b.dataset.edit))));
    main.querySelectorAll("[data-del]").forEach((b) =>
      b.addEventListener("click", async () => {
        const ok = await confirmDialog("Delete this programme?");
        if (ok) {
          deleteProgramme(b.dataset.del);
          draw();
        }
      })
    );
    main.querySelectorAll("[data-starter]").forEach((el) => {
      el.addEventListener("click", () => {
        const s = STARTERS.find((x) => x.id === el.dataset.starter);
        openEditor({ name: s.name, weeks: s.weeks, schedule: [...s.schedule] }, { isNew: true });
      });
    });
    document.getElementById("build-own").addEventListener("click", () =>
      openEditor({ name: "My programme", weeks: 8, schedule: [null, null, null, null, null, null, null] }, { isNew: true })
    );
  }

  // seed: an existing programme (edit) or a blank/starter one (isNew).
  // restart: re-run an existing programme from this week.
  function openEditor(seed, { isNew = false, restart = false } = {}) {
    const userTemplates = getUserTemplates();
    const templates = allTemplates(userTemplates);
    const startDefault = todayStr();
    const startDate = isNew || restart ? startDefault : seed.startDate || startDefault;
    const makeActive = isNew || restart || (getActiveProgramme() && getActiveProgramme().id === seed.id);
    const card = openModal(`
      <div class="modal-title">${isNew ? "New programme" : restart ? "Follow this programme" : "Edit programme"}</div>
      <div class="field"><label>Name</label><input class="input" id="pg-name" value="${escapeHtml(seed.name)}" /></div>
      <div class="input-row">
        <div class="field"><label>Weeks</label><input class="input" id="pg-weeks" type="number" min="1" max="52" inputmode="numeric" value="${seed.weeks}" /></div>
        <div class="field"><label>Starts</label><input class="input" id="pg-start" type="date" value="${startDate}" /></div>
      </div>
      <p class="small faint" style="margin:-6px 0 12px;">Weeks run Monday to Sunday. If you start mid-week, the days before it are simply skipped.</p>
      <div class="field">
        <label>Weekly schedule</label>
        <div class="stack" style="gap:6px;">
          ${WEEKDAYS.map(
            (d, i) => `<div class="row" style="gap:10px;">
              <div style="width:92px; font-weight:700; font-size:14px;">${d}</div>
              <select class="input" data-day="${i}" style="flex:1;">
                <option value="">Rest</option>
                ${templates.map((t) => `<option value="${escapeHtml(t.id)}" ${seed.schedule[i] === t.id ? "selected" : ""}>${escapeHtml(t.name)}</option>`).join("")}
              </select>
            </div>`
          ).join("")}
        </div>
      </div>
      ${
        isNew || restart || !getActiveProgramme() || getActiveProgramme().id !== seed.id
          ? `<label class="list-item mb-12" style="cursor:pointer; padding:8px 12px;"><input type="checkbox" id="pg-active" ${makeActive ? "checked" : ""} style="width:20px;height:20px;" /><div class="list-item-body"><div class="list-item-title" style="font-size:14px;">Follow this programme now</div></div></label>`
          : ""
      }
      <div class="modal-actions">
        <button class="btn btn-ghost" data-close-modal>Cancel</button>
        <button class="btn btn-primary" id="pg-save">${isNew ? "Create" : "Save"}</button>
      </div>
    `);
    card.querySelector("#pg-save").addEventListener("click", () => {
      const name = card.querySelector("#pg-name").value.trim();
      if (!name) {
        card.querySelector("#pg-name").focus();
        return;
      }
      const schedule = [...card.querySelectorAll("[data-day]")].map((s) => s.value || null);
      if (!schedule.some(Boolean)) {
        toast("Pick at least one workout day");
        return;
      }
      const activeBox = card.querySelector("#pg-active");
      saveProgramme(
        {
          id: isNew ? null : seed.id,
          name,
          weeks: Number(card.querySelector("#pg-weeks").value),
          startDate: card.querySelector("#pg-start").value || startDefault,
          schedule,
        },
        { makeActive: activeBox ? activeBox.checked : makeActive }
      );
      closeModal();
      toast("Programme saved", { type: "success" });
      draw();
    });
  }

  draw();
}
