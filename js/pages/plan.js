import { cleanUrl } from "../recipeImport.js";
import {
  getMealPlan,
  savePlanItem,
  removePlanItem,
  logPlanItem,
  unlogPlanItem,
  isPlanItemLogged,
  getOtherProfiles,
  getPlanShareDefault,
  setPlanShareDefault,
  profilesSharing,
  getRecipes,
  findRecipeFor,
  saveRecipe,
  deleteRecipe,
  getCurrentProfileId,
} from "../store.js";
import { todayStr, addDays, startOfWeek, escapeHtml, MEAL_SLOTS } from "../utils.js";
import { openModal, closeModal } from "../components/modal.js";
import { icons } from "../components/icons.js";
import { toast } from "../components/toast.js";
import { friendlyAiError } from "../aiError.js";
import { buildShoppingList } from "../shopping.js";

const slotLabel = (id) => MEAL_SLOTS.find((s) => s.id === id)?.label || "Meal";
const dayLabel = (d) =>
  new Date(d + "T00:00:00").toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
const short = (d) => new Date(d + "T00:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short" });
const numOrNull = (v) => (v === "" || v == null ? null : Number.isFinite(Number(v)) ? Number(v) : null);
const has = (v) => v !== null && v !== undefined && v !== "";

// Which shopping-list lines are ticked off (per profile, per week).
const tickKey = () => `fittrack:shop:${getCurrentProfileId()}`;
const readTicks = () => {
  try {
    return JSON.parse(localStorage.getItem(tickKey()) || "{}");
  } catch {
    return {};
  }
};
const writeTicks = (t) => localStorage.setItem(tickKey(), JSON.stringify(t));

export function renderPlan(main) {
  let weekStart = startOfWeek(todayStr());

  function thumb(item, size = 52) {
    return item.image
      ? `<img src="${escapeHtml(item.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'plan-thumb-ph'}))" style="width:${size}px;height:${size}px;border-radius:10px;object-fit:cover;flex:0 0 auto;" />`
      : `<div class="plan-thumb-ph" style="width:${size}px;height:${size}px;">${icons.food}</div>`;
  }

  const profileName = (id) => getOtherProfiles().find((p) => p.id === id)?.name || "";

  function draw() {
    const today = todayStr();
    const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
    const plan = getMealPlan().filter((m) => m.date >= days[0] && m.date <= days[6]);
    const isThisWeek = weekStart === startOfWeek(today);
    const label = isThisWeek ? "This week" : `${short(days[0])} – ${short(days[6])}`;
    const kcalOf = (m) => (Number(m.calories) || 0) * (m.quantity || 1);

    main.innerHTML = `
      <div class="row-between section">
        <button class="btn-icon" id="prev-week">${icons.chevronLeft}</button>
        <div style="font-weight:800;">${label}</div>
        <button class="btn-icon" id="next-week">${icons.chevronRight}</button>
      </div>
      <div class="grid-2 section" style="gap:8px;">
        <button class="btn btn-secondary" id="shop-btn">Shopping list</button>
        <button class="btn btn-secondary" id="fav-btn">${icons.star} Favourite recipes</button>
        <button class="btn btn-secondary" id="copy-week-btn">Copy last week</button>
        <a class="btn btn-secondary" href="#/food">Food log</a>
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
                        <div class="list-item-sub">${slotLabel(m.slot)}${m.calories ? ` · ${kcalOf(m)} kcal` : ""}${m.url ? " · 🔗" : ""}${m.shareId ? " · 👥" : ""}</div>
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
      ${getOtherProfiles().length ? `<p class="small faint">👥 = shared with ${getOtherProfiles().map((p) => escapeHtml(p.name)).join(", ")}. Add or change a shared meal and it updates in both plans.</p>` : ""}
    `;

    document.getElementById("prev-week").addEventListener("click", () => {
      weekStart = addDays(weekStart, -7);
      draw();
    });
    document.getElementById("next-week").addEventListener("click", () => {
      weekStart = addDays(weekStart, 7);
      draw();
    });
    document.getElementById("shop-btn").addEventListener("click", () => openShoppingList(days));
    document.getElementById("fav-btn").addEventListener("click", () => openFavourites());
    document.getElementById("copy-week-btn").addEventListener("click", copyLastWeek);
    main.querySelectorAll("[data-add-day]").forEach((b) => b.addEventListener("click", () => openEditor({ date: b.dataset.addDay })));
    main.querySelectorAll("[data-plan-item]").forEach((el) => el.addEventListener("click", () => openDetail(el.dataset.planItem)));
  }

  // ---- copy last week ---------------------------------------------------
  function copyLastWeek() {
    const prevStart = addDays(weekStart, -7);
    const prevEnd = addDays(weekStart, -1);
    const source = getMealPlan().filter((m) => m.date >= prevStart && m.date <= prevEnd);
    if (!source.length) {
      toast("Nothing planned in the week before to copy");
      return;
    }
    const existing = getMealPlan();
    let n = 0;
    for (const m of source) {
      const date = addDays(m.date, 7);
      if (existing.some((x) => x.date === date && x.slot === m.slot && x.name === m.name)) continue;
      const { id, date: _d, loggedEntryId, shareId, ...fields } = m;
      savePlanItem({ ...fields, date }, { shareWith: profilesSharing(shareId) });
      n++;
    }
    toast(n ? `Copied ${n} meal${n === 1 ? "" : "s"} from last week` : "Already copied — nothing new to add", { type: n ? "success" : undefined });
    draw();
  }

  // ---- detail -----------------------------------------------------------
  function nutrientLine(m) {
    const bits = [];
    for (const [k, label] of [["fibre", "Fibre"], ["sugar", "Sugar"], ["salt", "Salt"]]) {
      if (has(m[k])) bits.push(`${label} ${Math.round(m[k] * (m.quantity || 1) * 10) / 10}g`);
    }
    return bits.join(" · ");
  }

  function openDetail(id) {
    const m = getMealPlan().find((x) => x.id === id);
    if (!m) return;
    const q = m.quantity || 1;
    const logged = isPlanItemLogged(m);
    const sharedWith = profilesSharing(m.shareId).map(profileName).filter(Boolean);
    const fav = findRecipeFor(m);
    const macro = m.calories
      ? `${(Number(m.calories) || 0) * q} kcal${m.protein || m.carbs || m.fat ? ` · P ${Math.round(m.protein * q)}g · C ${Math.round(m.carbs * q)}g · F ${Math.round(m.fat * q)}g` : ""}`
      : "No calories added yet";
    const nl = nutrientLine(m);
    const card = openModal(`
      ${m.image ? `<img src="${escapeHtml(m.image)}" alt="" referrerpolicy="no-referrer" style="width:100%; height:170px; object-fit:cover; border-radius:12px; margin-bottom:12px;" onerror="this.remove()" />` : ""}
      <div class="modal-title" style="margin-bottom:4px;">${escapeHtml(m.name)}</div>
      <div class="small muted mb-8">${slotLabel(m.slot)} · ${dayLabel(m.date)}${m.timeMin ? ` · ${m.timeMin} min` : ""}${q > 1 ? ` · you: ${q} portions` : ""}${m.cookFor ? ` · cooking for ${m.cookFor}` : ""}</div>
      <div class="small mb-8" style="font-weight:700;">${macro}</div>
      ${nl ? `<div class="small muted mb-8">${nl}</div>` : ""}
      ${sharedWith.length ? `<div class="small mb-8">👥 Shared with ${sharedWith.map(escapeHtml).join(", ")}</div>` : ""}
      ${m.url ? `<a class="btn btn-secondary btn-block mb-8" href="${escapeHtml(m.url)}" target="_blank" rel="noopener noreferrer">Open recipe${m.host ? ` on ${escapeHtml(m.host)}` : ""} ↗</a>` : ""}
      ${
        m.ingredients?.length
          ? `<details class="mb-8"><summary style="font-weight:700; cursor:pointer;">Ingredients (${m.ingredients.length})</summary><ul style="margin:8px 0 0 18px; font-size:13.5px;">${m.ingredients.map((i) => `<li>${escapeHtml(i)}</li>`).join("")}</ul>${m.recipeServes ? `<p class="small faint" style="margin:6px 0 0;">As written for ${m.recipeServes}.</p>` : ""}</details>`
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
      <button class="btn btn-ghost btn-block mb-8" id="pd-fav">${fav ? icons.starFilled + " Saved in favourites — tap to remove" : icons.star + " Save to favourite recipes"}</button>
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
    card.querySelector("#pd-fav").addEventListener("click", () => {
      if (fav) deleteRecipe(fav.id);
      else saveRecipe(m);
      toast(fav ? "Removed from favourites" : "Saved to favourite recipes", { type: "success" });
      openDetail(id);
    });
    card.querySelector("#pd-edit").addEventListener("click", () => openEditor(m));
    card.querySelector("#pd-delete").addEventListener("click", () => {
      if (!sharedWith.length) {
        removePlanItem(m.id);
        closeModal();
        draw();
        return;
      }
      const c2 = openModal(
        `<p class="modal-message">This meal is shared with ${sharedWith.map(escapeHtml).join(", ")}. Remove it from…</p>
         <div class="stack">
           <button class="btn btn-danger btn-block" id="rm-all">Everyone's plan</button>
           <button class="btn btn-secondary btn-block" id="rm-me">Just mine</button>
           <button class="btn btn-ghost btn-block" data-close-modal>Cancel</button>
         </div>`,
        { size: "modal-sm" }
      );
      c2.querySelector("#rm-all").addEventListener("click", () => {
        removePlanItem(m.id, { everyone: true });
        closeModal();
        draw();
      });
      c2.querySelector("#rm-me").addEventListener("click", () => {
        removePlanItem(m.id);
        closeModal();
        draw();
      });
    });
  }

  // ---- favourites -------------------------------------------------------
  const seedFromRecipe = (r, date) => {
    const { id, ...rest } = r;
    return { ...rest, date };
  };

  // pick: when given, tapping a recipe calls pick(recipe) instead of opening the editor.
  function openFavourites({ pick = null } = {}) {
    const recipes = getRecipes();
    const card = openModal(`
      <div class="modal-title">Favourite recipes</div>
      ${
        recipes.length
          ? `<div class="stack mb-12">${recipes
              .map(
                (r) => `<div class="list-item" data-recipe="${r.id}" style="cursor:pointer; padding:8px;">
                  ${thumb(r, 44)}
                  <div class="list-item-body"><div class="list-item-title" style="font-size:14px;">${escapeHtml(r.name)}</div>
                  <div class="list-item-sub">${r.calories ? `${r.calories} kcal` : "No calories"}${r.host ? ` · ${escapeHtml(r.host)}` : ""}</div></div>
                  ${pick ? "" : `<button class="btn-icon" data-del-recipe="${r.id}" title="Remove">${icons.trash}</button>`}
                </div>`
              )
              .join("")}</div>
             ${pick ? "" : `<p class="small faint mb-12">Tap a recipe to plan it.</p>`}`
          : `<p class="small muted mb-12">No favourites yet. Open any planned meal and tap “Save to favourite recipes”, then reuse it here in one tap.</p>`
      }
      <div class="modal-actions"><button class="btn btn-ghost" data-close-modal>Close</button></div>
    `);
    const defaultDate = todayStr() >= weekStart && todayStr() <= addDays(weekStart, 6) ? todayStr() : weekStart;
    card.querySelectorAll("[data-recipe]").forEach((el) =>
      el.addEventListener("click", (e) => {
        if (e.target.closest("[data-del-recipe]")) return;
        const r = recipes.find((x) => x.id === el.dataset.recipe);
        if (!r) return;
        if (pick) pick(r);
        else openEditor(seedFromRecipe(r, defaultDate));
      })
    );
    card.querySelectorAll("[data-del-recipe]").forEach((b) =>
      b.addEventListener("click", () => {
        deleteRecipe(b.dataset.delRecipe);
        openFavourites({ pick });
      })
    );
  }

  // ---- add / edit -------------------------------------------------------
  function openEditor(seed) {
    const editing = !!seed.id;
    const others = getOtherProfiles();
    const shareIds = new Set(editing ? profilesSharing(seed.shareId) : getPlanShareDefault());
    const recipe = {
      url: seed.url || "",
      host: seed.host || "",
      image: seed.image || "",
      ingredients: seed.ingredients || [],
      steps: seed.steps || [],
      timeMin: seed.timeMin || null,
    };
    let cookTouched = !!seed.cookFor;
    const card = openModal(`
      <div class="modal-title">${editing ? "Edit planned meal" : "Plan a meal"}</div>
      ${!editing && getRecipes().length ? `<button type="button" class="btn btn-ghost btn-sm mb-12" id="pl-favs">${icons.star} Pick from favourite recipes</button>` : ""}
      <div class="field">
        <label>Recipe link or Gousto dish name (optional)</label>
        <div class="input-row">
          <input class="input" id="pl-url" autocapitalize="off" autocorrect="off" placeholder="Paste a link, or type a dish name" value="${escapeHtml(recipe.url)}" />
          <button type="button" class="btn btn-secondary" id="pl-fetch" style="flex:0 0 auto;">Fetch</button>
        </div>
        <p class="small faint mt-8" id="pl-status" style="margin-bottom:0;">Pulls in the photo, nutrition and ingredients. For Gousto, paste the dish’s share link or type its name. Only the link or name is sent (via Jina or Microlink).</p>
        <div id="pl-preview" class="mt-8"></div>
      </div>
      <div class="field"><label>Meal name</label><input class="input" id="pl-name" value="${escapeHtml(seed.name || "")}" placeholder="e.g. Chicken biryani" autocomplete="off" /></div>
      <div class="input-row">
        <div class="field"><label>Day</label><input class="input" id="pl-date" type="date" value="${seed.date}" /></div>
        <div class="field"><label>My portions</label><input class="input" id="pl-qty" type="number" min="1" step="1" inputmode="numeric" value="${seed.quantity || 1}" /></div>
      </div>
      <div class="field">
        <label>Which meal</label>
        <div class="row" style="gap:8px; flex-wrap:wrap;">
          ${MEAL_SLOTS.map((s) => `<div class="chip ${s.id === (seed.slot || "dinner") ? "active" : ""}" data-slot="${s.id}">${s.label}</div>`).join("")}
        </div>
      </div>
      ${
        others.length
          ? `<div class="field">
              <label>Eating together</label>
              <div class="stack" style="gap:6px;">${others
                .map(
                  (p) => `<label class="list-item" style="cursor:pointer; padding:8px 12px;">
                    <input type="checkbox" data-share="${p.id}" ${shareIds.has(p.id) ? "checked" : ""} style="width:20px;height:20px;" />
                    <div class="list-item-body"><div class="list-item-title" style="font-size:14px;">Also in ${escapeHtml(p.name)}'s plan</div></div>
                  </label>`
                )
                .join("")}</div>
              <p class="small faint mt-8" style="margin-bottom:0;">Each of you logs it separately, with your own portions.</p>
            </div>`
          : ""
      }
      <div class="input-row">
        <div class="field"><label>Cooking for (portions)</label><input class="input" id="pl-cook" type="number" min="1" step="1" inputmode="numeric" value="${seed.cookFor || 1 + shareIds.size}" /></div>
        <div class="field"><label>Recipe is written for</label><input class="input" id="pl-serves" type="number" min="1" step="1" inputmode="numeric" value="${seed.recipeServes ?? ""}" placeholder="portions" /></div>
      </div>
      <p class="small faint" style="margin:-6px 0 12px;">The shopping list scales the ingredients by cooking-for ÷ written-for.</p>
      <div class="input-row">
        <div class="field"><label>Calories (per portion)</label><input class="input" id="pl-cal" type="number" min="0" inputmode="numeric" value="${seed.calories ?? ""}" /></div>
        <div class="field"><label>Protein (g)</label><input class="input" id="pl-protein" type="number" min="0" value="${seed.protein ?? ""}" /></div>
      </div>
      <div class="input-row">
        <div class="field"><label>Carbs (g)</label><input class="input" id="pl-carbs" type="number" min="0" value="${seed.carbs ?? ""}" /></div>
        <div class="field"><label>Fat (g)</label><input class="input" id="pl-fat" type="number" min="0" value="${seed.fat ?? ""}" /></div>
      </div>
      <div class="input-row">
        <div class="field"><label>Fibre (g)</label><input class="input" id="pl-fibre" type="number" min="0" step="0.1" value="${seed.fibre ?? ""}" /></div>
        <div class="field"><label>Sugar (g)</label><input class="input" id="pl-sugar" type="number" min="0" step="0.1" value="${seed.sugar ?? ""}" /></div>
        <div class="field"><label>Salt (g)</label><input class="input" id="pl-salt" type="number" min="0" step="0.1" value="${seed.salt ?? ""}" /></div>
      </div>
      <button type="button" class="btn btn-ghost btn-sm mb-12" id="pl-ai">${icons.sparkle} Estimate nutrition with AI</button>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-close-modal>Cancel</button>
        <button class="btn btn-primary" id="pl-save">${editing ? "Save" : "Add to plan"}</button>
      </div>
    `);
    let slot = seed.slot || "dinner";
    const $ = (sel) => card.querySelector(sel);
    card.querySelectorAll("[data-slot]").forEach((c) =>
      c.addEventListener("click", () => {
        slot = c.dataset.slot;
        card.querySelectorAll("[data-slot]").forEach((x) => x.classList.toggle("active", x === c));
      })
    );
    $("#pl-cook").addEventListener("input", () => (cookTouched = true));
    card.querySelectorAll("[data-share]").forEach((c) =>
      c.addEventListener("change", () => {
        if (c.checked) shareIds.add(c.dataset.share);
        else shareIds.delete(c.dataset.share);
        if (!cookTouched) $("#pl-cook").value = 1 + shareIds.size;
      })
    );
    $("#pl-favs")?.addEventListener("click", () =>
      openFavourites({
        pick: (r) => openEditor(seedFromRecipe(r, $("#pl-date")?.value || seed.date)),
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
      const typedName = $("#pl-name").value.trim();
      if (!link && !typedName) {
        $("#pl-url").focus();
        return;
      }
      btn.disabled = true;
      btn.textContent = "Fetching…";
      status.style.color = "";
      status.textContent = "Reading the recipe…";
      try {
        const { fetchRecipe } = await import("../recipeImport.js");
        const r = await fetchRecipe(link, { name: typedName });
        Object.assign(recipe, { url: r.url, host: r.host, image: r.image || "", ingredients: r.ingredients, steps: r.steps, timeMin: r.timeMin });
        $("#pl-url").value = r.url;
        if (!$("#pl-name").value.trim()) $("#pl-name").value = r.name;
        if (r.serves) $("#pl-serves").value = r.serves;
        if (r.hasNutrition) {
          $("#pl-cal").value = r.calories ?? "";
          $("#pl-protein").value = r.protein ?? "";
          $("#pl-carbs").value = r.carbs ?? "";
          $("#pl-fat").value = r.fat ?? "";
          $("#pl-fibre").value = r.fibre ?? "";
          $("#pl-sugar").value = r.sugar ?? "";
          $("#pl-salt").value = r.salt ?? "";
        }
        showPreview();
        status.textContent = r.hasNutrition
          ? "Got it — nutrition filled in from the recipe site (normally per portion). Check it looks right."
          : "Got the recipe, but the site doesn't list calories — add them, or tap “Estimate nutrition with AI”.";
      } catch (err) {
        status.style.color = "var(--danger)";
        status.textContent = err.message;
      } finally {
        btn.disabled = false;
        btn.textContent = "Fetch";
      }
    });

    // Pasting a link (or pressing Enter) fetches straight away.
    $("#pl-url").addEventListener("paste", () =>
      setTimeout(() => {
        if (cleanUrl($("#pl-url").value)) $("#pl-fetch").click();
      }, 0)
    );
    $("#pl-url").addEventListener("keydown", (e) => {
      if (e.key === "Enter") $("#pl-fetch").click();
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
        $("#pl-fibre").value = est.fibre ?? "";
        $("#pl-sugar").value = est.sugar ?? "";
        $("#pl-salt").value = est.salt ?? "";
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
        cookFor: Math.max(1, Math.round(Number($("#pl-cook").value) || 1)),
        recipeServes: numOrNull($("#pl-serves").value),
        calories: n("#pl-cal"),
        protein: n("#pl-protein"),
        carbs: n("#pl-carbs"),
        fat: n("#pl-fat"),
        fibre: numOrNull($("#pl-fibre").value),
        sugar: numOrNull($("#pl-sugar").value),
        salt: numOrNull($("#pl-salt").value),
        url: recipe.url || cleanUrl($("#pl-url").value) || "",
        host: recipe.host,
        image: recipe.image,
        ingredients: recipe.ingredients,
        steps: recipe.steps,
        timeMin: recipe.timeMin,
      };
      savePlanItem(fields, { id: editing ? seed.id : null, shareWith: [...shareIds] });
      if (!editing) setPlanShareDefault([...shareIds]);
      weekStart = startOfWeek(fields.date);
      closeModal();
      toast(
        editing ? "Updated" : shareIds.size ? `Added for you and ${[...shareIds].map(profileName).join(", ")}` : "Added to your plan",
        { type: "success" }
      );
      draw();
    });
  }

  // ---- shopping list ----------------------------------------------------
  function openShoppingList(days) {
    const today = todayStr();
    const wk = days[0];
    const upcoming = getMealPlan()
      .filter((m) => m.date >= days[0] && m.date <= days[6] && m.date >= today && !isPlanItemLogged(m))
      .sort((a, b) => a.date.localeCompare(b.date));
    const { lines, without, scaled } = buildShoppingList(upcoming);
    const ticks = readTicks();
    const isTicked = (l) => !!ticks[`${wk}|${l.key}`];

    const card = openModal(`
      <div class="modal-title">Shopping list</div>
      ${
        upcoming.length
          ? `<p class="small muted mb-8">For the meals still to come this week (${upcoming.length}). Amounts are added together across recipes${scaled.length ? " and scaled to how many portions you're cooking" : ""}.</p>
             ${scaled.length ? `<p class="small faint mb-8">Scaled: ${scaled.map((s) => `${escapeHtml(s.name)} ×${Math.round(s.factor * 100) / 100}`).join(", ")}</p>` : ""}
             <div class="stack mb-12" id="sl-lines">${lines
               .map(
                 (l, i) => `<label class="list-item" style="cursor:pointer; padding:8px 12px;">
                   <input type="checkbox" data-line="${i}" ${isTicked(l) ? "checked" : ""} style="width:20px;height:20px;" />
                   <div class="list-item-body"><div class="list-item-title" style="font-size:14px;${isTicked(l) ? "text-decoration:line-through; opacity:.55;" : ""}">${escapeHtml(l.label)}</div>
                   <div class="list-item-sub">${l.from.map(escapeHtml).join(", ")}</div></div>
                 </label>`
               )
               .join("")}</div>
             ${without.length ? `<p class="small muted mb-12">No ingredient list for: ${without.map(escapeHtml).join(", ")}.</p>` : ""}`
          : `<p class="small muted">Nothing left to plan for this week.</p>`
      }
      <div class="modal-actions">
        <button class="btn btn-ghost" data-close-modal>Close</button>
        ${lines.length ? `<button class="btn btn-secondary" id="sl-clear">Clear ticks</button><button class="btn btn-primary" id="sl-copy">Copy list</button>` : ""}
      </div>
    `);
    card.querySelectorAll("[data-line]").forEach((c) =>
      c.addEventListener("change", () => {
        const l = lines[Number(c.dataset.line)];
        const t = readTicks();
        if (c.checked) t[`${wk}|${l.key}`] = 1;
        else delete t[`${wk}|${l.key}`];
        writeTicks(t);
        const title = c.closest("label").querySelector(".list-item-title");
        title.style.textDecoration = c.checked ? "line-through" : "";
        title.style.opacity = c.checked ? ".55" : "";
      })
    );
    card.querySelector("#sl-clear")?.addEventListener("click", () => {
      const t = readTicks();
      for (const k of Object.keys(t)) if (k.startsWith(`${wk}|`)) delete t[k];
      writeTicks(t);
      openShoppingList(days);
    });
    card.querySelector("#sl-copy")?.addEventListener("click", async () => {
      const t = readTicks();
      const text = lines.filter((l) => !t[`${wk}|${l.key}`]).map((l) => `- ${l.label}`).join("\n");
      try {
        await navigator.clipboard.writeText(text || "Everything's ticked off!");
        toast("List copied", { type: "success" });
      } catch {
        toast("Couldn't copy — select the text instead", { type: "danger" });
      }
    });
  }

  draw();
}
