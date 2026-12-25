import {
  getMealPlan,
  addPlanItem,
  updatePlanItem,
  deletePlanItem,
  logPlanItem,
  unlogPlanItem,
  isPlanItemLogged,
} from "../store.js";
import { todayStr, addDays, startOfWeek, escapeHtml, MEAL_SLOTS } from "../utils.js";
import { openModal, closeModal, confirmDialog } from "../components/modal.js";
import { icons } from "../components/icons.js";
import { toast } from "../components/toast.js";
import { friendlyAiError } from "../aiError.js";

const slotLabel = (id) => MEAL_SLOTS.find((s) => s.id === id)?.label || "Meal";
const dayLabel = (d) =>
  new Date(d + "T00:00:00").toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

export function renderPlan(main) {
  let weekStart = startOfWeek(todayStr());

  function thumb(item, size = 52) {
    return item.image
      ? `<img src="${escapeHtml(item.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'plan-thumb-ph',innerHTML:''}))" style="width:${size}px;height:${size}px;border-radius:10px;object-fit:cover;flex:0 0 auto;" />`
      : `<div class="plan-thumb-ph" style="width:${size}px;height:${size}px;">${icons.food}</div>`;
  }

  function draw() {
    const today = todayStr();
    const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
    const plan = getMealPlan().filter((m) => m.date >= days[0] && m.date <= days[6]);
    const isThisWeek = weekStart === startOfWeek(today);
    const label = isThisWeek
      ? "This week"
      : `${new Date(days[0] + "T00:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short" })} – ${new Date(days[6] + "T00:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short" })}`;
    const kcalOf = (m) => (Number(m.calories) || 0) * (m.quantity || 1);

    main.innerHTML = `
      <div class="row-between section">
        <button class="btn-icon" id="prev-week">${icons.chevronLeft}</button>
        <div style="font-weight:800;">${label}</div>
        <button class="btn-icon" id="next-week">${icons.chevronRight}</button>
      </div>
      <div class="row section" style="gap:8px;">
        <button class="btn btn-secondary btn-block" id="shop-btn">Shopping list</button>
        <a class="btn btn-secondary btn-block" href="#/food">Food log</a>
      </div>
      ${days
        .map((d) => {
          const items = plan
            .filter((m) => m.date === d)
            .sort((a, b) => MEAL_SLOTS.findIndex((s) => s.id === a.slot) - MEAL_SLOTS.findIndex((s) => s.id === b.slot));
          const total = items.reduce((n, m) => n + kcalOf(m), 0);
          return `
        <div class="card section" style="${d === today ? "border-color:var(--primary);" : ""}">
          <div class="row-between mb-8">
            <div style="font-weight:800;">${dayLabel(d)}${d === today ? ` <span class="small faint">· today</span>` : ""}</div>
            <div class="row" style="gap:10px;">
              ${total ? `<span class="small muted">${total} kcal</span>` : ""}
              <button class="btn btn-secondary btn-sm" data-add-day="${d}">${icons.plus} Add</button>
            </div>
          </div>
          ${
            items.length
              ? `<div class="stack">${items
                  .map((m) => {
                    const logged = isPlanItemLogged(m);
                    return `<div class="list-item" data-plan-item="${m.id}" style="cursor:pointer; padding:8px;">
                      ${thumb(m)}
                      <div class="list-item-body">
                        <div class="list-item-title" style="font-size:14px;">${escapeHtml(m.name)}</div>
                        <div class="list-item-sub">${slotLabel(m.slot)}${m.calories ? ` · ${kcalOf(m)} kcal` : ""}${m.url ? " · 🔗" : ""}</div>
                      </div>
                      ${logged ? `<span class="badge badge-success">${icons.check} Logged</span>` : ""}
                    </div>`;
                  })
                  .join("")}</div>`
              : `<p class="small faint" style="margin:0;">Nothing planned.</p>`
          }
        </div>`;
        })
        .join("")}
    `;

    document.getElementById("prev-week").addEventListener("click", () => {
      weekStart = addDays(weekStart, -7);
      draw();
    });
    document.getElementById("next-week").addEventListener("click", () => {
      weekStart = addDays(weekStart, 7);
      draw();
    });
    document.getElementById("shop-btn").addEventListener("click", () => openShoppingList(plan, days));
    main.querySelectorAll("[data-add-day]").forEach((b) => b.addEventListener("click", () => openEditor({ date: b.dataset.addDay })));
    main.querySelectorAll("[data-plan-item]").forEach((el) =>
      el.addEventListener("click", () => openDetail(el.dataset.planItem))
    );
  }

  // ---- detail ---------------------------------------------------------
  function openDetail(id) {
    const m = getMealPlan().find((x) => x.id === id);
    if (!m) return;
    const logged = isPlanItemLogged(m);
    const macro = m.calories
      ? `${(Number(m.calories) || 0) * (m.quantity || 1)} kcal${m.protein || m.carbs || m.fat ? ` · P ${Math.round(m.protein * (m.quantity || 1))}g · C ${Math.round(m.carbs * (m.quantity || 1))}g · F ${Math.round(m.fat * (m.quantity || 1))}g` : ""}`
      : "No calories added yet";
    const card = openModal(`
      ${m.image ? `<img src="${escapeHtml(m.image)}" alt="" referrerpolicy="no-referrer" style="width:100%; height:170px; object-fit:cover; border-radius:12px; margin-bottom:12px;" onerror="this.remove()" />` : ""}
      <div class="modal-title" style="margin-bottom:4px;">${escapeHtml(m.name)}</div>
      <div class="small muted mb-8">${slotLabel(m.slot)} · ${dayLabel(m.date)}${m.timeMin ? ` · ${m.timeMin} min` : ""}${(m.quantity || 1) > 1 ? ` · ${m.quantity} portions` : ""}</div>
      <div class="small mb-12" style="font-weight:700;">${macro}</div>
      ${m.url ? `<a class="btn btn-secondary btn-block mb-8" href="${escapeHtml(m.url)}" target="_blank" rel="noopener noreferrer">Open recipe${m.host ? ` on ${escapeHtml(m.host)}` : ""} ↗</a>` : ""}
      ${
        m.ingredients?.length
          ? `<details class="mb-8"><summary style="font-weight:700; cursor:pointer;">Ingredients (${m.ingredients.length})</summary><ul style="margin:8px 0 0 18px; font-size:13.5px;">${m.ingredients.map((i) => `<li>${escapeHtml(i)}</li>`).join("")}</ul></details>`
          : ""
      }
      ${
        m.steps?.length
          ? `<details class="mb-12"><summary style="font-weight:700; cursor:pointer;">Method (${m.steps.length} steps)</summary><ol style="margin:8px 0 0 18px; font-size:13.5px;">${m.steps.map((s) => `<li style="margin-bottom:6px;">${escapeHtml(s)}</li>`).join("")}</ol></details>`
          : ""
      }
      ${
        logged
          ? `<div class="row mb-8" style="gap:8px;"><span class="badge badge-success">${icons.check} Logged as ${slotLabel(m.slot).toLowerCase()}</span><button class="btn btn-ghost btn-sm" id="pd-unlog">Undo</button></div>`
          : `<button class="btn btn-primary btn-block mb-8" id="pd-log">${icons.check} Log as ${slotLabel(m.slot).toLowerCase()}</button>`
      }
      <div class="modal-actions" style="justify-content:space-between;">
        <button class="btn btn-ghost" id="pd-delete" style="color:var(--danger);">Remove</button>
        <div class="row" style="gap:8px;">
          <button class="btn btn-ghost" data-close-modal>Close</button>
          <button class="btn btn-secondary" id="pd-edit">Edit</button>
        </div>
      </div>
    `);
    card.querySelector("#pd-log")?.addEventListener("click", () => {
      logPlanItem(m.id);
      closeModal();
      toast(`Logged ${m.name}`, { type: "success" });
      draw();
    });
    card.querySelector("#pd-unlog")?.addEventListener("click", () => {
      unlogPlanItem(m.id);
      closeModal();
      draw();
    });
    card.querySelector("#pd-edit").addEventListener("click", () => openEditor(m));
    card.querySelector("#pd-delete").addEventListener("click", async () => {
      const ok = await confirmDialog("Remove this from your plan?", { okLabel: "Remove" });
      if (ok) {
        deletePlanItem(m.id);
        draw();
      } else openDetail(id);
    });
  }

  // ---- add / edit -----------------------------------------------------
  function openEditor(seed) {
    const editing = !!seed.id;
    // `recipe` carries the richer fields (image, url, ingredients…) that
    // aren't in the visible form.
    const recipe = {
      url: seed.url || "",
      host: seed.host || "",
      image: seed.image || "",
      ingredients: seed.ingredients || [],
      steps: seed.steps || [],
      timeMin: seed.timeMin || null,
    };
    const card = openModal(`
      <div class="modal-title">${editing ? "Edit planned meal" : "Plan a meal"}</div>
      <div class="field">
        <label>Recipe link (optional)</label>
        <div class="input-row">
          <input class="input" id="pl-url" inputmode="url" autocapitalize="off" autocorrect="off" placeholder="Paste a Gousto (or other recipe) link" value="${escapeHtml(recipe.url)}" />
          <button type="button" class="btn btn-secondary" id="pl-fetch" style="flex:0 0 auto;">Fetch</button>
        </div>
        <p class="small faint mt-8" id="pl-status" style="margin-bottom:0;">Pulls in the photo, calories and ingredients when the site shares them. The link is read via Microlink; nothing else is sent.</p>
        <div id="pl-preview" class="mt-8"></div>
      </div>
      <div class="field"><label>Meal name</label><input class="input" id="pl-name" value="${escapeHtml(seed.name || "")}" placeholder="e.g. Chicken biryani" autocomplete="off" /></div>
      <div class="input-row">
        <div class="field"><label>Day</label><input class="input" id="pl-date" type="date" value="${seed.date}" /></div>
        <div class="field"><label>Portions</label><input class="input" id="pl-qty" type="number" min="1" step="1" inputmode="numeric" value="${seed.quantity || 1}" /></div>
      </div>
      <div class="field">
        <label>Which meal</label>
        <div class="row" style="gap:8px; flex-wrap:wrap;">
          ${MEAL_SLOTS.map((s) => `<div class="chip ${s.id === (seed.slot || "dinner") ? "active" : ""}" data-slot="${s.id}">${s.label}</div>`).join("")}
        </div>
      </div>
      <div class="input-row">
        <div class="field"><label>Calories (per portion)</label><input class="input" id="pl-cal" type="number" min="0" inputmode="numeric" value="${seed.calories ?? ""}" /></div>
        <div class="field"><label>Protein (g)</label><input class="input" id="pl-protein" type="number" min="0" value="${seed.protein ?? ""}" /></div>
      </div>
      <div class="input-row">
        <div class="field"><label>Carbs (g)</label><input class="input" id="pl-carbs" type="number" min="0" value="${seed.carbs ?? ""}" /></div>
        <div class="field"><label>Fat (g)</label><input class="input" id="pl-fat" type="number" min="0" value="${seed.fat ?? ""}" /></div>
      </div>
      <button type="button" class="btn btn-ghost btn-sm mb-12" id="pl-ai">${icons.sparkle} Estimate calories with AI</button>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-close-modal>Cancel</button>
        <button class="btn btn-primary" id="pl-save">${editing ? "Save" : "Add to plan"}</button>
      </div>
    `);
    let slot = seed.slot || "dinner";
    const $ = (id) => card.querySelector(id);
    card.querySelectorAll("[data-slot]").forEach((c) =>
      c.addEventListener("click", () => {
        slot = c.dataset.slot;
        card.querySelectorAll("[data-slot]").forEach((x) => x.classList.toggle("active", x === c));
      })
    );

    function showPreview() {
      $("#pl-preview").innerHTML = recipe.image
        ? `<div class="row" style="gap:10px;"><img src="${escapeHtml(recipe.image)}" alt="" referrerpolicy="no-referrer" style="width:64px;height:64px;border-radius:10px;object-fit:cover;" onerror="this.remove()" /><div class="small muted">${recipe.host ? escapeHtml(recipe.host) : ""}${recipe.timeMin ? ` · ${recipe.timeMin} min` : ""}${recipe.ingredients.length ? ` · ${recipe.ingredients.length} ingredients` : ""}</div></div>`
        : "";
    }
    showPreview();

    $("#pl-fetch").addEventListener("click", async () => {
      const btn = $("#pl-fetch");
      const status = $("#pl-status");
      const link = $("#pl-url").value.trim();
      if (!link) {
        $("#pl-url").focus();
        return;
      }
      btn.disabled = true;
      btn.textContent = "Fetching…";
      status.style.color = "";
      status.textContent = "Reading the recipe…";
      try {
        const { fetchRecipe } = await import("../recipeImport.js");
        const r = await fetchRecipe(link);
        Object.assign(recipe, { url: r.url, host: r.host, image: r.image || "", ingredients: r.ingredients, steps: r.steps, timeMin: r.timeMin });
        $("#pl-url").value = r.url;
        if (!$("#pl-name").value.trim()) $("#pl-name").value = r.name;
        if (r.hasNutrition) {
          $("#pl-cal").value = r.calories ?? "";
          $("#pl-protein").value = r.protein ?? "";
          $("#pl-carbs").value = r.carbs ?? "";
          $("#pl-fat").value = r.fat ?? "";
        }
        showPreview();
        status.textContent = r.hasNutrition
          ? "Got it — nutrition filled in from the recipe site (normally per portion). Check it looks right."
          : "Got the recipe, but the site doesn't list calories — add them, or tap “Estimate calories with AI”.";
      } catch (err) {
        status.style.color = "var(--danger)";
        status.textContent = err.message;
      } finally {
        btn.disabled = false;
        btn.textContent = "Fetch";
      }
    });

    $("#pl-ai").addEventListener("click", async () => {
      const name = $("#pl-name").value.trim();
      if (!name) {
        $("#pl-name").focus();
        toast("Add a meal name first");
        return;
      }
      const btn = $("#pl-ai");
      btn.disabled = true;
      try {
        const { estimateMealFromText } = await import("../firebase.js");
        const est = await estimateMealFromText(name);
        $("#pl-cal").value = est.calories ?? "";
        $("#pl-protein").value = est.protein ?? "";
        $("#pl-carbs").value = est.carbs ?? "";
        $("#pl-fat").value = est.fat ?? "";
        toast("Estimate filled in — check it looks right", { type: "success" });
      } catch (err) {
        console.error(err);
        toast(friendlyAiError(err, "Couldn't estimate that — enter it manually"), { type: "danger" });
      } finally {
        btn.disabled = false;
      }
    });

    $("#pl-save").addEventListener("click", () => {
      const name = $("#pl-name").value.trim();
      if (!name) {
        $("#pl-name").focus();
        return;
      }
      const n = (sel) => (card.querySelector(sel).value === "" ? 0 : Number(card.querySelector(sel).value) || 0);
      const fields = {
        name,
        date: $("#pl-date").value || seed.date,
        slot,
        quantity: Math.max(1, Math.round(Number($("#pl-qty").value) || 1)),
        calories: n("#pl-cal"),
        protein: n("#pl-protein"),
        carbs: n("#pl-carbs"),
        fat: n("#pl-fat"),
        url: recipe.url || $("#pl-url").value.trim(),
        host: recipe.host,
        image: recipe.image,
        ingredients: recipe.ingredients,
        steps: recipe.steps,
        timeMin: recipe.timeMin,
      };
      if (editing) updatePlanItem(seed.id, fields);
      else addPlanItem(fields);
      // jump to the week the meal landed in
      weekStart = startOfWeek(fields.date);
      closeModal();
      toast(editing ? "Updated" : "Added to your plan", { type: "success" });
      draw();
    });
  }

  // ---- shopping list ---------------------------------------------------
  function openShoppingList(plan, days) {
    const today = todayStr();
    const upcoming = plan.filter((m) => m.date >= today).sort((a, b) => a.date.localeCompare(b.date));
    const withIng = upcoming.filter((m) => m.ingredients?.length);
    const without = upcoming.filter((m) => !m.ingredients?.length);
    const text = [
      ...withIng.map((m) => `${m.name} (${dayLabel(m.date)})\n${m.ingredients.map((i) => `- ${i}`).join("\n")}`),
      ...(without.length ? [`Also planned (no ingredient list):\n${without.map((m) => `- ${m.name}`).join("\n")}`] : []),
    ].join("\n\n");
    const card = openModal(`
      <div class="modal-title">Shopping list</div>
      ${
        upcoming.length
          ? `<p class="small muted mb-8">Ingredients for meals still to come this week, grouped by recipe (ingredients are only available for meals added from a recipe link).</p>
             <div class="stack mb-12">
               ${withIng
                 .map(
                   (m) => `<div><div style="font-weight:700; font-size:14px;">${escapeHtml(m.name)} <span class="small faint">· ${dayLabel(m.date)}</span></div>
                   <ul style="margin:4px 0 0 18px; font-size:13px;">${m.ingredients.map((i) => `<li>${escapeHtml(i)}</li>`).join("")}</ul></div>`
                 )
                 .join("")}
               ${without.length ? `<div><div style="font-weight:700; font-size:14px;">Also planned</div><ul style="margin:4px 0 0 18px; font-size:13px;">${without.map((m) => `<li>${escapeHtml(m.name)}</li>`).join("")}</ul></div>` : ""}
             </div>`
          : `<p class="small muted">Nothing planned for the rest of this week.</p>`
      }
      <div class="modal-actions">
        <button class="btn btn-ghost" data-close-modal>Close</button>
        ${upcoming.length ? `<button class="btn btn-primary" id="sl-copy">Copy list</button>` : ""}
      </div>
    `);
    card.querySelector("#sl-copy")?.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(text);
        toast("List copied", { type: "success" });
      } catch {
        toast("Couldn't copy — select the text instead", { type: "danger" });
      }
    });
  }

  draw();
}
