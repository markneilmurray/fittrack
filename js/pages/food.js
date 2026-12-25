import {
  getData,
  addFoodEntry,
  deleteFoodEntry,
  updateFoodEntry,
  setFoodEntryQuantity,
  getWaterCount,
  setWaterCount,
  getFruitVegCount,
  setFruitVegCount,
  getFoodSearchCache,
  searchFoodCache,
  getExactFoodSearch,
  getFavoriteFoodSearches,
  saveFoodSearch,
  toggleFavoriteFoodSearch,
  getCaloriesBurnedForDate,
  getSavedMeals,
  getPlannedForDate,
  isPlanItemLogged,
  logPlanItem,
  saveMeal,
  deleteSavedMeal,
  addSavedMealToDay,
} from "../store.js";
import { compressImage, blobToBase64 } from "../db.js";
import { todayStr, addDays, formatDate, escapeHtml, MEAL_SLOTS, mealForTime, entryMeal } from "../utils.js";
import { ring } from "../components/charts.js";
import { openModal, closeModal, confirmDialog } from "../components/modal.js";
import { icons } from "../components/icons.js";
import { toast } from "../components/toast.js";
import { friendlyAiError } from "../aiError.js";
import { assessDay, NUTRIENTS, toNum } from "../nutrition.js";

const TONE_COLOR = { good: "var(--success)", warn: "var(--warning, #f59e0b)", bad: "var(--danger)", neutral: "var(--primary)" };
const numOrNull = (v) => (v === "" || v == null ? null : Number.isFinite(Number(v)) ? Number(v) : null);

export function renderFood(main) {
  let viewDate = todayStr();

  function draw() {
    const data = getData();
    const entries = data.food.filter((f) => f.date === viewDate).sort((a, b) => (a.time || "").localeCompare(b.time || ""));
    const planned = getPlannedForDate(viewDate);
    const calGoal = data.settings.calorieGoal || 0;
    const calSum = entries.reduce((s, e) => s + (Number(e.calories) || 0) * (e.quantity || 1), 0);
    const r1 = (n) => Math.round(n * 10) / 10;
    const proteinSum = r1(entries.reduce((s, e) => s + (Number(e.protein) || 0) * (e.quantity || 1), 0));
    const carbsSum = r1(entries.reduce((s, e) => s + (Number(e.carbs) || 0) * (e.quantity || 1), 0));
    const fatSum = r1(entries.reduce((s, e) => s + (Number(e.fat) || 0) * (e.quantity || 1), 0));
    const savedMeals = getSavedMeals();
    const nutri = assessDay(entries, data.settings, { inProgress: viewDate === todayStr() });
    const nutriTip = Object.values(nutri.items).find((i) => i.tip);
    const macroGoals = [
      { label: "Protein", short: "P", value: proteinSum, goal: data.settings.proteinGoal, color: "var(--primary)" },
      { label: "Carbs", short: "C", value: carbsSum, goal: data.settings.carbsGoal, color: "var(--warning, #f59e0b)" },
      { label: "Fat", short: "F", value: fatSum, goal: data.settings.fatGoal, color: "var(--success)" },
    ];
    const anyMacroGoal = macroGoals.some((m) => m.goal);
    const burnedToday = getCaloriesBurnedForDate(viewDate);
    const adjustedGoal = calGoal + burnedToday;

    const waterGoal = data.settings.waterGoalDrops || 8;
    const waterCount = getWaterCount(viewDate);
    const waterRowSize = Math.max(waterGoal, waterCount);
    const fruitVegGoal = data.settings.fruitVegGoal || 5;
    const fruitVegCount = getFruitVegCount(viewDate);
    const fruitVegRowSize = Math.max(fruitVegGoal, fruitVegCount);
    const favoriteSearches = getFavoriteFoodSearches();

    main.innerHTML = `
      <div class="row-between section">
        <button class="btn-icon" id="prev-day">${icons.chevronLeft}</button>
        <div style="font-weight:800;">${viewDate === todayStr() ? "Today" : formatDate(viewDate)}</div>
        <button class="btn-icon" id="next-day" ${viewDate >= todayStr() ? "disabled" : ""}>${icons.chevronRight}</button>
      </div>

      <div class="card section">
        <div class="row" style="gap:18px;">
          ${ring({ value: calSum, max: adjustedGoal || calSum || 1, size: 78, stroke: 9, label: `${calSum}` })}
          <div>
            <div style="font-weight:800; font-size:15px;">${calSum} ${adjustedGoal ? `/ ${adjustedGoal}` : ""} kcal</div>
            ${anyMacroGoal ? "" : `<div class="muted small mt-8">P ${proteinSum}g · C ${carbsSum}g · F ${fatSum}g</div>`}
            ${burnedToday > 0 ? `<div class="small mt-8" style="color:var(--success); font-weight:600;">${icons.flame} +${burnedToday} kcal earned from exercise</div>` : ""}
            ${adjustedGoal && calSum > adjustedGoal ? `<div class="small mt-8" style="color:var(--danger); font-weight:600;">${calSum - adjustedGoal} kcal over allowance</div>` : ""}
          </div>
        </div>
        ${
          anyMacroGoal
            ? `<div class="row mt-12" style="gap:10px; align-items:flex-start;">
                ${macroGoals
                  .map((m) => {
                    const pct = m.goal ? Math.min(100, Math.round((m.value / m.goal) * 100)) : 0;
                    return `<div style="flex:1;">
                      <div class="small" style="font-weight:700;">${m.label}</div>
                      <div class="small muted">${m.value}${m.goal ? ` / ${m.goal}` : ""}g</div>
                      <div style="height:6px; border-radius:99px; background:var(--surface-2); margin-top:4px; overflow:hidden;">
                        <div style="height:100%; width:${pct}%; background:${m.goal && m.value > m.goal ? "var(--danger)" : m.color};"></div>
                      </div>
                    </div>`;
                  })
                  .join("")}
              </div>`
            : ""
        }
      </div>

      <div class="card section">
        <div class="row-between mb-8">
          <div style="font-weight:800; font-size:15px;">Fibre, sugar &amp; salt</div>
          <a class="section-link" href="#/more" style="font-size:12px;">Targets</a>
        </div>
        ${Object.entries(nutri.items)
          .map(([key, it]) => {
            const color = TONE_COLOR[it.tone];
            const unit = NUTRIENTS[key].kind === "min" ? `of ${nutri.targets[key]} g` : `of ${nutri.targets[key]} g max`;
            return `<div style="margin-bottom:10px;">
              <div class="row-between" style="align-items:baseline;">
                <div class="small" style="font-weight:700;">${NUTRIENTS[key].label} <span class="faint" style="font-weight:500;">${it.status === "none" ? `· ${NUTRIENTS[key].kind === "min" ? "goal" : "limit"} ${nutri.targets[key]} g` : `· ${nutri.totals[key]} g ${unit}`}</span></div>
                ${it.label ? `<div class="small" style="font-weight:800; color:${it.status === "none" ? "var(--text-muted)" : color};">${it.label}</div>` : ""}
              </div>
              <div style="height:6px; border-radius:99px; background:var(--surface-2); margin-top:4px; overflow:hidden;">
                <div style="height:100%; width:${it.pct}%; background:${color};"></div>
              </div>
              ${it.note ? `<div class="small faint" style="margin-top:2px;">${it.note}</div>` : ""}
            </div>`;
          })
          .join("")}
        ${nutriTip ? `<p class="small muted" style="margin:0 0 6px;">💡 ${nutriTip.tip}</p>` : ""}
        ${!nutri.count ? `<p class="small faint" style="margin:0;">Log some food to see how you're doing.</p>` : Object.values(nutri.known).every((n) => !n) ? `<p class="small faint" style="margin:0;">None of today's foods have fibre, sugar or salt yet — AI lookups, the food database and recipe imports include them, or add them when editing an entry.</p>` : ""}
        <p class="small faint" style="margin:6px 0 0;">UK adult guide: at least 30 g fibre, no more than 6 g salt. Sugar counts total sugars (incl. fruit &amp; milk). General guidance, not medical advice.</p>
      </div>

      <div class="card section">
        <div class="row-between mb-8">
          <div class="row" style="gap:6px; font-weight:800; font-size:15px;">${icons.water} Water</div>
          <span class="small muted">${waterCount}/${waterGoal} drops (${waterCount * 0.25}L)${waterCount >= waterGoal ? " " + icons.check : ""}</span>
        </div>
        <div class="row" style="gap:6px; flex-wrap:wrap;">
          ${Array.from({ length: waterRowSize }, (_, i) => `<button class="water-bottle-btn ${i < waterCount ? "filled" : ""}" data-bottle="${i}">${icons.water}</button>`).join("")}
          <button class="water-bottle-btn" id="add-water-btn" title="Add another">${icons.plus}</button>
        </div>
        <p class="small faint mt-8" style="margin-bottom:0;">Each drop is 250ml — aim for 2-2.5L a day. Tap a drop to mark up to it, or + to log one more.</p>
      </div>

      <div class="card section">
        <div class="row-between mb-8">
          <div class="row" style="gap:6px; font-weight:800; font-size:15px;">${icons.fruitVeg} Fruit &amp; veg</div>
          <span class="small muted">${fruitVegCount}/${fruitVegGoal} portions${fruitVegCount >= fruitVegGoal ? " " + icons.check : ""}</span>
        </div>
        <div class="row" style="gap:6px; flex-wrap:wrap;">
          ${Array.from(
            { length: fruitVegRowSize },
            (_, i) => `<button class="water-bottle-btn fruitveg-btn ${i < fruitVegCount ? "filled" : ""}" data-fruitveg="${i}">${icons.fruitVeg}</button>`
          ).join("")}
          <button class="water-bottle-btn fruitveg-btn" id="add-fruitveg-btn" title="Add another">${icons.plus}</button>
        </div>
        <p class="small faint mt-8" style="margin-bottom:0;">Fills in automatically when you add fruit or veg via AI lookup — tap a portion to mark up to it, or + to add more.</p>
      </div>

      ${
        favoriteSearches.length
          ? `
      <div class="section">
        <div class="section-title mb-8">Quick add</div>
        <div class="row" style="gap:8px; flex-wrap:wrap;">
          ${favoriteSearches
            .map(
              (f) => `
            <button class="btn btn-secondary" data-quick-add="${f.id}" style="font-weight:600;">
              ${icons.starFilled} ${escapeHtml(f.name)} · ${f.calories || 0} kcal
            </button>
          `
            )
            .join("")}
        </div>
      </div>
      `
          : ""
      }

      <div class="section">
        <div class="section-head">
          <div class="section-title">Planned meals</div>
          <a class="section-link" href="#/plan">Meal plan</a>
        </div>
        ${
          planned.length
            ? `<div class="stack">${planned
                .map((m) => {
                  const logged = isPlanItemLogged(m);
                  const kcal = (Number(m.calories) || 0) * (m.quantity || 1);
                  return `<div class="list-item" style="padding:8px;">
                    ${m.image ? `<img src="${escapeHtml(m.image)}" alt="" referrerpolicy="no-referrer" loading="lazy" onerror="this.remove()" style="width:44px;height:44px;border-radius:10px;object-fit:cover;flex:0 0 auto;" />` : ""}
                    <div class="list-item-body">
                      <div class="list-item-title" style="font-size:14px;">${escapeHtml(m.name)}</div>
                      <div class="list-item-sub">${{ breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner", snack: "Snack" }[m.slot] || "Meal"}${kcal ? ` · ${kcal} kcal` : ""}${m.url ? ` · <a href="${escapeHtml(m.url)}" target="_blank" rel="noopener noreferrer">recipe ↗</a>` : ""}</div>
                    </div>
                    ${logged ? `<span class="badge badge-success">${icons.check} Logged</span>` : `<button class="btn btn-primary btn-sm" data-log-plan="${m.id}">Log</button>`}
                  </div>`;
                })
                .join("")}</div>`
            : `<p class="small faint" style="margin:0;">Nothing planned for this day. <a href="#/plan">Plan your week</a> — paste a recipe link and log it here in one tap.</p>`
        }
      </div>

      <div class="section">
        <div class="section-head">
          <div class="section-title">Meals</div>
          <div class="row" style="gap:12px;">
            ${entries.length ? `<a class="section-link" href="javascript:void(0)" id="save-meal-btn">Save today as a meal</a>` : ""}
            ${savedMeals.length ? `<a class="section-link" href="javascript:void(0)" id="manage-meals-btn">Manage</a>` : ""}
          </div>
        </div>
        ${
          savedMeals.length
            ? `<div class="row" style="gap:8px; flex-wrap:wrap;">
                ${savedMeals
                  .map((m) => {
                    const kcal = m.items.reduce((n, i) => n + (i.calories || 0) * (i.quantity || 1), 0);
                    return `<button class="btn btn-secondary" data-add-meal="${m.id}" style="font-weight:600;">${icons.plus} ${escapeHtml(m.name)} · ${kcal} kcal</button>`;
                  })
                  .join("")}
              </div>`
            : `<p class="small faint" style="margin:0;">Log a few foods, then tap “Save today as a meal” to re-add the whole lot in one tap next time.</p>`
        }
      </div>

      <div class="section">
        <div class="section-head">
          <div class="section-title">Entries</div>
          <a class="section-link" href="javascript:void(0)" id="copy-day-btn">Copy from a past day</a>
        </div>
        <div id="food-list">
          ${MEAL_SLOTS.map((slot) => {
            const rows = entries.filter((e) => entryMeal(e) === slot.id);
            const kcal = rows.reduce((n, e) => n + (Number(e.calories) || 0) * (e.quantity || 1), 0);
            return `<div style="margin-bottom:14px;">
              <div class="row-between" style="margin-bottom:6px;">
                <div style="font-weight:800; font-size:14px;">${slot.label}${rows.length ? ` <span class="small faint" style="font-weight:500;">· ${kcal} kcal</span>` : ""}</div>
                <button class="btn btn-ghost btn-sm" data-add-slot="${slot.id}" style="padding:4px 8px;">${icons.plus} Add</button>
              </div>
              ${
                rows.length
                  ? `<div class="stack">${rows
                      .map((e) => {
                        const qty = e.quantity || 1;
                        return `
              <div class="list-item">
                <div class="list-item-body" data-edit-food="${e.id}" style="cursor:pointer;" title="Tap to edit">
                  <div class="list-item-title">${escapeHtml(e.name)}</div>
                  <div class="list-item-sub">${(e.calories || 0) * qty} kcal${e.time ? " · " + e.time : ""}</div>
                </div>
                <div class="row" style="gap:2px; flex:0 0 auto;">
                  <button class="btn-icon" data-qty-minus="${e.id}" style="width:32px; height:32px;" title="Remove one">${icons.minus}</button>
                  <span class="small" style="min-width:18px; text-align:center; font-weight:700;">${qty}</span>
                  <button class="btn-icon" data-qty-plus="${e.id}" style="width:32px; height:32px;" title="Add another">${icons.plus}</button>
                  <button class="btn-icon swipe-delete" data-delete="${e.id}">${icons.trash}</button>
                </div>
              </div>`;
                      })
                      .join("")}</div>`
                  : `<p class="small faint" style="margin:0 0 0 2px;">Nothing yet</p>`
              }
            </div>`;
          }).join("")}
        </div>
      </div>

      <button class="btn btn-primary btn-block mt-16" id="add-food-btn">${icons.plus} Add food</button>
    `;

    document.getElementById("prev-day").addEventListener("click", () => {
      viewDate = addDays(viewDate, -1);
      draw();
    });
    document.getElementById("next-day").addEventListener("click", () => {
      if (viewDate < todayStr()) {
        viewDate = addDays(viewDate, 1);
        draw();
      }
    });
    document.getElementById("add-food-btn").addEventListener("click", () => openAddModal());
    main.querySelectorAll("[data-add-slot]").forEach((b) => b.addEventListener("click", () => openAddModal(b.dataset.addSlot)));
    document.getElementById("copy-day-btn").addEventListener("click", openCopyModal);
    main.querySelectorAll("[data-quick-add]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const fav = getFoodSearchCache().find((s) => s.id === btn.dataset.quickAdd);
        if (!fav) return;
        // Already logged today? Bump its quantity instead of adding a
        // duplicate row — repeated taps then read as "another one of this".
        const existing = entries.find((e) => e.name === fav.name);
        if (existing) {
          setFoodEntryQuantity(existing.id, (existing.quantity || 1) + 1);
          toast(`${fav.name} ×${(existing.quantity || 1) + 1}`, { type: "success" });
        } else {
          addFoodEntry({
            date: viewDate,
            name: fav.name,
            calories: fav.calories,
            protein: fav.protein,
            carbs: fav.carbs,
            fat: fav.fat,
            fibre: fav.fibre ?? null,
            sugar: fav.sugar ?? null,
            salt: fav.salt ?? null,
            meal: mealForTime(new Date().toTimeString().slice(0, 5)),
            time: new Date().toTimeString().slice(0, 5),
          });
          toast(`Added ${fav.name}`, { type: "success" });
        }
        if (fav.fruitVegPortions) {
          setFruitVegCount(viewDate, getFruitVegCount(viewDate) + fav.fruitVegPortions);
        }
        saveFoodSearch(fav);
        draw();
      })
    );
    main.querySelectorAll("[data-qty-plus]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const entry = entries.find((e) => e.id === btn.dataset.qtyPlus);
        if (!entry) return;
        setFoodEntryQuantity(entry.id, (entry.quantity || 1) + 1);
        draw();
      })
    );
    main.querySelectorAll("[data-qty-minus]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const entry = entries.find((e) => e.id === btn.dataset.qtyMinus);
        if (!entry) return;
        setFoodEntryQuantity(entry.id, (entry.quantity || 1) - 1);
        draw();
      })
    );
    main.querySelectorAll("[data-bottle]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const i = Number(btn.dataset.bottle);
        setWaterCount(viewDate, i + 1 === waterCount ? i : i + 1);
        draw();
      })
    );
    document.getElementById("add-water-btn").addEventListener("click", () => {
      setWaterCount(viewDate, waterCount + 1);
      draw();
    });
    main.querySelectorAll("[data-fruitveg]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const i = Number(btn.dataset.fruitveg);
        setFruitVegCount(viewDate, i + 1 === fruitVegCount ? i : i + 1);
        draw();
      })
    );
    document.getElementById("add-fruitveg-btn").addEventListener("click", () => {
      setFruitVegCount(viewDate, fruitVegCount + 1);
      draw();
    });
    main.querySelectorAll("[data-add-meal]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const n = addSavedMealToDay(btn.dataset.addMeal, viewDate, mealForTime(new Date().toTimeString().slice(0, 5)));
        toast(`Added ${n} item${n === 1 ? "" : "s"}`, { type: "success" });
        draw();
      })
    );
    document.getElementById("save-meal-btn")?.addEventListener("click", () => openSaveMealModal(entries));
    document.getElementById("manage-meals-btn")?.addEventListener("click", openManageMealsModal);
    main.querySelectorAll("[data-log-plan]").forEach((b) =>
      b.addEventListener("click", () => {
        const item = getPlannedForDate(viewDate).find((m) => m.id === b.dataset.logPlan);
        if (!logPlanItem(b.dataset.logPlan)) return;
        toast(`Logged ${item?.name || "meal"}`, { type: "success" });
        draw();
      })
    );
    main.querySelectorAll("[data-edit-food]").forEach((el) =>
      el.addEventListener("click", () => {
        const entry = entries.find((e) => e.id === el.dataset.editFood);
        if (entry) openEditModal(entry);
      })
    );
    main.querySelectorAll("[data-delete]").forEach((btn) =>
      btn.addEventListener("click", async () => {
        const ok = await confirmDialog("Delete this entry?");
        if (ok) {
          deleteFoodEntry(btn.dataset.delete);
          draw();
        }
      })
    );
  }

  // The foods you've logged most recently (one row per distinct food), so
  // repeat meals are one tap.
  function recentFoods() {
    const seen = new Set();
    const out = [];
    const all = [...getData().food].sort((a, b) => `${b.date} ${b.time || ""}`.localeCompare(`${a.date} ${a.time || ""}`));
    for (const e of all) {
      const key = (e.name || "").trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(e);
      if (out.length >= 10) break;
    }
    return out;
  }

  // Copy foods from another day (yesterday by default) onto the day you're viewing.
  function openCopyModal() {
    let from = addDays(viewDate, -1);
    const card = openModal(`
      <div class="modal-title">Copy from a past day</div>
      <div class="row-between mb-12">
        <button class="btn-icon" id="cp-prev">${icons.chevronLeft}</button>
        <div id="cp-label" style="font-weight:800;"></div>
        <button class="btn-icon" id="cp-next">${icons.chevronRight}</button>
      </div>
      <div id="cp-list" class="mb-12"></div>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-close-modal>Cancel</button>
        <button class="btn btn-primary" id="cp-go">Copy</button>
      </div>
    `);
    function paint() {
      const items = getData().food.filter((f) => f.date === from).sort((a, b) => (a.time || "").localeCompare(b.time || ""));
      card.querySelector("#cp-label").textContent = from === addDays(viewDate, -1) ? "Yesterday" : formatDate(from);
      card.querySelector("#cp-next").disabled = addDays(from, 1) >= viewDate;
      card.querySelector("#cp-go").disabled = !items.length;
      card.querySelector("#cp-list").innerHTML = items.length
        ? MEAL_SLOTS.map((slot) => {
            const rows = items.filter((e) => entryMeal(e) === slot.id);
            if (!rows.length) return "";
            return `<div style="font-weight:800; font-size:13px; margin:8px 0 4px;">${slot.label}</div>
              <div class="stack">${rows
                .map(
                  (e) => `<label class="list-item" style="cursor:pointer; padding:8px 12px;">
                    <input type="checkbox" data-cp="${e.id}" checked style="width:20px;height:20px;" />
                    <div class="list-item-body"><div class="list-item-title" style="font-size:14px;">${escapeHtml(e.name)}${(e.quantity || 1) > 1 ? ` ×${e.quantity}` : ""}</div>
                    <div class="list-item-sub">${(Number(e.calories) || 0) * (e.quantity || 1)} kcal</div></div>
                  </label>`
                )
                .join("")}</div>`;
          }).join("")
        : `<p class="small faint">Nothing was logged on this day.</p>`;
    }
    card.querySelector("#cp-prev").addEventListener("click", () => {
      from = addDays(from, -1);
      paint();
    });
    card.querySelector("#cp-next").addEventListener("click", () => {
      if (addDays(from, 1) < viewDate) from = addDays(from, 1);
      paint();
    });
    card.querySelector("#cp-go").addEventListener("click", () => {
      const ids = new Set([...card.querySelectorAll("[data-cp]:checked")].map((c) => c.dataset.cp));
      const picked = getData().food.filter((f) => f.date === from && ids.has(f.id));
      if (!picked.length) {
        toast("Tick at least one item");
        return;
      }
      for (const e of picked) {
        const { id, date, ...rest } = e;
        addFoodEntry({ ...rest, meal: entryMeal(e), date: viewDate });
      }
      closeModal();
      toast(`Copied ${picked.length} item${picked.length === 1 ? "" : "s"}`, { type: "success" });
      draw();
    });
    paint();
  }

  // Pick which of the day's entries make up a meal, give it a name.
  function openSaveMealModal(entries) {
    const card = openModal(`
      <div class="modal-title">Save as a meal</div>
      <div class="field"><label>Meal name</label><input class="input" id="m-name" placeholder="e.g. Usual breakfast" autocomplete="off" /></div>
      <div class="stack mb-12">
        ${entries
          .map(
            (e) => `<label class="list-item" style="cursor:pointer;">
              <input type="checkbox" data-meal-item="${e.id}" checked style="width:20px;height:20px;" />
              <div class="list-item-body"><div class="list-item-title">${escapeHtml(e.name)}${(e.quantity || 1) > 1 ? ` ×${e.quantity}` : ""}</div>
              <div class="list-item-sub">${(Number(e.calories) || 0) * (e.quantity || 1)} kcal</div></div>
            </label>`
          )
          .join("")}
      </div>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-close-modal>Cancel</button>
        <button class="btn btn-primary" id="m-save">Save meal</button>
      </div>
    `);
    card.querySelector("#m-save").addEventListener("click", () => {
      const name = card.querySelector("#m-name").value.trim();
      const picked = [...card.querySelectorAll("[data-meal-item]:checked")].map((c) => entries.find((e) => e.id === c.dataset.mealItem)).filter(Boolean);
      if (!name) {
        card.querySelector("#m-name").focus();
        return;
      }
      if (!picked.length) {
        toast("Tick at least one item");
        return;
      }
      saveMeal({ name, items: picked });
      closeModal();
      toast(`Saved “${name}”`, { type: "success" });
      draw();
    });
  }

  function openManageMealsModal() {
    const meals = getSavedMeals();
    const card = openModal(`
      <div class="modal-title">Your meals</div>
      <div class="stack mb-12">
        ${
          meals.length
            ? meals
                .map(
                  (m) => `<div class="list-item"><div class="list-item-body"><div class="list-item-title">${escapeHtml(m.name)}</div>
                  <div class="list-item-sub">${m.items.map((i) => escapeHtml(i.name)).join(", ")}</div></div>
                  <button class="btn-icon" data-del-meal="${m.id}">${icons.trash}</button></div>`
                )
                .join("")
            : `<p class="small faint">No saved meals.</p>`
        }
      </div>
      <div class="modal-actions"><button class="btn btn-primary" data-close-modal>Done</button></div>
    `);
    card.querySelectorAll("[data-del-meal]").forEach((btn) =>
      btn.addEventListener("click", () => {
        deleteSavedMeal(btn.dataset.delMeal);
        closeModal();
        draw();
        if (getSavedMeals().length) openManageMealsModal();
      })
    );
  }

  // Fix a logged entry after the fact: wrong calories, forgot to scale the
  // portion, logged on the wrong day. Numbers are per unit; quantity multiplies.
  function openEditModal(entry) {
    const card = openModal(`
      <div class="modal-title">Edit entry</div>
      <div class="field"><label>Food / meal</label><input class="input" id="e-name" value="${escapeHtml(entry.name)}" /></div>
      <div class="input-row">
        <div class="field"><label>Calories (each)</label><input class="input" id="e-cal" type="number" min="0" inputmode="numeric" value="${entry.calories ?? ""}" /></div>
        <div class="field"><label>Quantity</label><input class="input" id="e-qty" type="number" min="1" step="1" inputmode="numeric" value="${entry.quantity || 1}" /></div>
      </div>
      <div class="input-row">
        <div class="field"><label>Protein (g)</label><input class="input" id="e-protein" type="number" min="0" value="${entry.protein ?? ""}" /></div>
        <div class="field"><label>Carbs (g)</label><input class="input" id="e-carbs" type="number" min="0" value="${entry.carbs ?? ""}" /></div>
        <div class="field"><label>Fat (g)</label><input class="input" id="e-fat" type="number" min="0" value="${entry.fat ?? ""}" /></div>
      </div>
      <div class="input-row">
        <div class="field"><label>Fibre (g)</label><input class="input" id="e-fibre" type="number" min="0" step="0.1" value="${entry.fibre ?? ""}" /></div>
        <div class="field"><label>Sugar (g)</label><input class="input" id="e-sugar" type="number" min="0" step="0.1" value="${entry.sugar ?? ""}" /></div>
        <div class="field"><label>Salt (g)</label><input class="input" id="e-salt" type="number" min="0" step="0.1" value="${entry.salt ?? ""}" /></div>
      </div>
      <div class="field"><label>Meal</label>
        <div class="row" style="gap:8px; flex-wrap:wrap;">${MEAL_SLOTS.map((s) => `<div class="chip ${s.id === entryMeal(entry) ? "active" : ""}" data-e-meal="${s.id}">${s.label}</div>`).join("")}</div>
      </div>
      <div class="input-row">
        <div class="field"><label>Date</label><input class="input" id="e-date" type="date" value="${entry.date}" /></div>
        <div class="field"><label>Time</label><input class="input" id="e-time" type="time" value="${entry.time || ""}" /></div>
      </div>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-close-modal>Cancel</button>
        <button class="btn btn-primary" id="e-save">Save</button>
      </div>
    `);
    let editMeal = entryMeal(entry);
    card.querySelectorAll("[data-e-meal]").forEach((c) =>
      c.addEventListener("click", () => {
        editMeal = c.dataset.eMeal;
        card.querySelectorAll("[data-e-meal]").forEach((x) => x.classList.toggle("active", x === c));
      })
    );
    card.querySelector("#e-save").addEventListener("click", () => {
      const name = card.querySelector("#e-name").value.trim();
      if (!name) {
        card.querySelector("#e-name").focus();
        return;
      }
      updateFoodEntry(entry.id, {
        name,
        calories: card.querySelector("#e-cal").value || 0,
        protein: card.querySelector("#e-protein").value || 0,
        carbs: card.querySelector("#e-carbs").value || 0,
        fat: card.querySelector("#e-fat").value || 0,
        fibre: numOrNull(card.querySelector("#e-fibre").value),
        sugar: numOrNull(card.querySelector("#e-sugar").value),
        salt: numOrNull(card.querySelector("#e-salt").value),
        quantity: Math.max(1, Math.round(Number(card.querySelector("#e-qty").value) || 1)),
        meal: editMeal,
        date: card.querySelector("#e-date").value || entry.date,
        time: card.querySelector("#e-time").value,
      });
      closeModal();
      draw();
    });
  }

  function openAddModal(initialMeal) {
    let addMeal = initialMeal || mealForTime(new Date().toTimeString().slice(0, 5));
    const recent = recentFoods();
    const card = openModal(
      `
      <div class="modal-title">Add food</div>
      <div class="row" style="gap:8px; flex-wrap:wrap; margin-bottom:12px;">${MEAL_SLOTS.map((s) => `<div class="chip ${s.id === addMeal ? "active" : ""}" data-a-meal="${s.id}">${s.label}</div>`).join("")}</div>
      ${
        recent.length
          ? `<div class="field"><label>Recent — tap to add</label><div class="row" style="gap:6px; flex-wrap:wrap;">${recent
              .map((r, i) => `<button type="button" class="chip" data-recent="${i}" style="max-width:100%; text-align:left;">${escapeHtml(r.name)} · ${(Number(r.calories) || 0) * 1} kcal</button>`)
              .join("")}</div></div>`
          : ""
      }
      <div class="field">
        <label>Food / meal</label>
        <input class="input" id="f-name" placeholder="e.g. Chicken salad, a bourbon biscuit, cup of tea" autocomplete="off" />
        <div id="food-suggestions" class="stack" style="gap:4px; margin-top:6px;"></div>
      </div>
      <button type="button" class="btn btn-primary btn-block" id="lookup-btn">${icons.sparkle} Look up calories for this</button>
      <p class="small faint mt-8 mb-12">Uses AI, nothing saved but the numbers. Rough guess — check the fields below.</p>
      <button type="button" class="btn btn-secondary btn-block" id="db-search-btn">${icons.search} Search food database</button>
      <p class="small faint mt-8 mb-12">No AI — searches Open Food Facts, best for packaged and branded foods.</p>
      <div id="db-results" class="stack" style="gap:4px; margin-bottom:12px;"></div>

      <div class="input-row">
        <button type="button" class="btn btn-secondary btn-block" id="ai-camera-btn">${icons.camera} Take a photo</button>
        <button type="button" class="btn btn-secondary btn-block" id="ai-library-btn">${icons.upload} Choose from library</button>
      </div>
      <!-- Two inputs on purpose: capture="environment" opens the camera
           directly, while the plain one gives the photo library — one input
           can't reliably offer both explicitly across iOS/Android. -->
      <input type="file" accept="image/*" capture="environment" id="ai-camera-input" style="display:none;" />
      <input type="file" accept="image/*" id="ai-library-input" style="display:none;" />
      <p class="small faint mt-8 mb-12">Estimate calories from a photo of your meal. It's sent once for the estimate and never saved anywhere.</p>

      <div class="input-row">
        <div class="field"><label>Calories</label><input class="input" id="f-cal" type="number" min="0" inputmode="numeric" /></div>
        <div class="field"><label>Time</label><input class="input" id="f-time" type="time" value="${new Date().toTimeString().slice(0, 5)}" /></div>
      </div>
      <div class="input-row">
        <div class="field"><label>Protein (g)</label><input class="input" id="f-protein" type="number" min="0" /></div>
        <div class="field"><label>Carbs (g)</label><input class="input" id="f-carbs" type="number" min="0" /></div>
        <div class="field"><label>Fat (g)</label><input class="input" id="f-fat" type="number" min="0" /></div>
      </div>
      <div class="input-row">
        <div class="field"><label>Fibre (g)</label><input class="input" id="f-fibre" type="number" min="0" step="0.1" /></div>
        <div class="field"><label>Sugar (g)</label><input class="input" id="f-sugar" type="number" min="0" step="0.1" /></div>
        <div class="field"><label>Salt (g)</label><input class="input" id="f-salt" type="number" min="0" step="0.1" /></div>
      </div>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-close-modal>Cancel</button>
        <button class="btn btn-primary" id="save-food">Save</button>
      </div>
    `,
      { onMount: setup }
    );

    function setup(card) {
      card.querySelectorAll("[data-a-meal]").forEach((c) =>
        c.addEventListener("click", () => {
          addMeal = c.dataset.aMeal;
          card.querySelectorAll("[data-a-meal]").forEach((x) => x.classList.toggle("active", x === c));
        })
      );
      card.querySelectorAll("[data-recent]").forEach((c) =>
        c.addEventListener("click", () => {
          const r = recent[Number(c.dataset.recent)];
          if (!r) return;
          addFoodEntry({
            date: viewDate,
            name: r.name,
            calories: r.calories,
            protein: r.protein,
            carbs: r.carbs,
            fat: r.fat,
            fibre: r.fibre ?? null,
            sugar: r.sugar ?? null,
            salt: r.salt ?? null,
            meal: addMeal,
            time: new Date().toTimeString().slice(0, 5),
          });
          closeModal();
          toast(`Added ${r.name} to ${MEAL_SLOTS.find((s) => s.id === addMeal).label.toLowerCase()}`, { type: "success" });
          draw();
        })
      );
      const nameInput = card.querySelector("#f-name");
      const suggestionsBox = card.querySelector("#food-suggestions");
      // Tracks the fruit/veg portions of whatever's currently filled in
      // (from a cache hit, suggestion, or fresh AI lookup) so Save can bump
      // the day's fruit & veg count automatically — stays 0 for anything
      // typed in manually without ever going through fillFields.
      let currentFruitVegPortions = 0;

      function fillFields(entry) {
        card.querySelector("#f-cal").value = entry.calories ?? "";
        card.querySelector("#f-protein").value = entry.protein ?? "";
        card.querySelector("#f-carbs").value = entry.carbs ?? "";
        card.querySelector("#f-fat").value = entry.fat ?? "";
        card.querySelector("#f-fibre").value = entry.fibre ?? "";
        card.querySelector("#f-sugar").value = entry.sugar ?? "";
        card.querySelector("#f-salt").value = entry.salt ?? "";
        currentFruitVegPortions = entry.fruitVegPortions || 0;
      }

      function renderSuggestions() {
        const matches = searchFoodCache(nameInput.value);
        suggestionsBox.innerHTML = matches
          .map(
            (m) => `
          <div class="list-item" data-suggestion="${m.id}" style="cursor:pointer; padding:8px 12px;">
            <div class="list-item-body">
              <div class="list-item-title" style="font-size:13px;">${escapeHtml(m.name)}</div>
              <div class="list-item-sub">${m.calories || 0} kcal · from a past search</div>
            </div>
            <button type="button" class="btn-icon fav-btn-inline ${m.favorite ? "active" : ""}" data-fav-toggle="${m.id}" title="Favourite">${
              m.favorite ? icons.starFilled : icons.star
            }</button>
          </div>
        `
          )
          .join("");
        suggestionsBox.querySelectorAll("[data-suggestion]").forEach((row) =>
          row.addEventListener("click", (e) => {
            if (e.target.closest("[data-fav-toggle]")) return;
            const entry = matches.find((m) => m.id === row.dataset.suggestion);
            if (!entry) return;
            nameInput.value = entry.name;
            fillFields(entry);
            saveFoodSearch(entry);
            suggestionsBox.innerHTML = "";
            toast("Filled in from a saved search — no AI call needed", { type: "success" });
          })
        );
        suggestionsBox.querySelectorAll("[data-fav-toggle]").forEach((btn) =>
          btn.addEventListener("click", (e) => {
            e.stopPropagation();
            toggleFavoriteFoodSearch(btn.dataset.favToggle);
            renderSuggestions();
          })
        );
      }
      nameInput.addEventListener("input", renderSuggestions);

      const lookupBtn = card.querySelector("#lookup-btn");
      const lookupBtnLabel = lookupBtn.innerHTML;
      lookupBtn.addEventListener("click", async () => {
        const query = nameInput.value.trim();
        if (!query) {
          nameInput.focus();
          toast("Type what you ate first");
          return;
        }
        const cached = getExactFoodSearch(query);
        if (cached) {
          fillFields(cached);
          saveFoodSearch(cached);
          suggestionsBox.innerHTML = "";
          toast("Filled in from a saved search — no AI call needed", { type: "success" });
          return;
        }
        lookupBtn.disabled = true;
        lookupBtn.innerHTML = `${icons.sparkle} Looking up…`;
        try {
          const { estimateMealFromText } = await import("../firebase.js");
          const est = await estimateMealFromText(query);
          fillFields(est);
          saveFoodSearch({
            query,
            name: query,
            calories: est.calories,
            protein: est.protein,
            carbs: est.carbs,
            fat: est.fat,
            fibre: est.fibre,
            sugar: est.sugar,
            salt: est.salt,
            fruitVegPortions: est.fruitVegPortions,
          });
          toast("Estimate filled in — check it looks right", { type: "success" });
        } catch (err) {
          console.error(err);
          toast(friendlyAiError(err, "Couldn't look that up — try rewording or enter it manually"), { type: "danger" });
          // AI is down/busy/limited: fall back to the free food database.
          runDbSearch(query);
        } finally {
          lookupBtn.disabled = false;
          lookupBtn.innerHTML = lookupBtnLabel;
        }
      });

      // --- Open Food Facts database search (no AI) -----------------------
      const dbBtn = card.querySelector("#db-search-btn");
      const dbBtnLabel = dbBtn.innerHTML;
      const dbResultsBox = card.querySelector("#db-results");

      function renderDbResults(items) {
        if (!items.length) {
          dbResultsBox.innerHTML = `<p class="small faint">Nothing found in the food database — try different words, or use the AI lookup.</p>`;
          return;
        }
        dbResultsBox.innerHTML = items
          .map((it, i) => {
            const main = it.perServing
              ? `${it.perServing.calories} kcal per serving${it.servingLabel ? ` · ${escapeHtml(it.servingLabel)}` : ""}`
              : `${it.per100.calories} kcal per 100g`;
            const extra = it.perServing ? ` · ${it.per100.calories} kcal per 100g` : "";
            return `
          <div class="list-item" data-db="${i}" style="cursor:pointer; padding:8px 12px;">
            <div class="list-item-body">
              <div class="list-item-title" style="font-size:13px;">${escapeHtml(it.name)}${
                it.brand ? ` <span class="faint">· ${escapeHtml(it.brand)}</span>` : ""
              }</div>
              <div class="list-item-sub">${main}${extra}</div>
            </div>
          </div>`;
          })
          .join("");
        dbResultsBox.querySelectorAll("[data-db]").forEach((row) =>
          row.addEventListener("click", () => {
            const it = items[Number(row.dataset.db)];
            const vals = it.perServing || it.per100;
            const label = it.perServing ? it.servingLabel || "1 serving" : "per 100g";
            const fullName = `${it.brand ? it.brand + " " : ""}${it.name}`.trim();
            nameInput.value = `${fullName} — ${label}`;
            fillFields({ calories: vals.calories, protein: vals.protein, carbs: vals.carbs, fat: vals.fat, fibre: vals.fibre, sugar: vals.sugar, salt: vals.salt });
            saveFoodSearch({
              query: nameInput.value,
              name: nameInput.value,
              calories: vals.calories,
              protein: vals.protein,
              carbs: vals.carbs,
              fat: vals.fat,
              fibre: vals.fibre,
              sugar: vals.sugar,
              salt: vals.salt,
              fruitVegPortions: 0,
            });
            dbResultsBox.innerHTML = "";
            suggestionsBox.innerHTML = "";
            toast(it.perServing ? "Filled in per serving — check the amount" : "Filled in per 100g — adjust for your portion", {
              type: "success",
            });
          })
        );
      }

      async function runDbSearch(query) {
        dbBtn.disabled = true;
        dbBtn.innerHTML = `Searching…`;
        try {
          const { searchOpenFoodFacts } = await import("../openFoodFacts.js");
          renderDbResults(await searchOpenFoodFacts(query));
        } catch (err) {
          console.error(err);
          dbResultsBox.innerHTML = "";
          toast(err.message || "Couldn't search the food database", { type: "danger" });
        } finally {
          dbBtn.disabled = false;
          dbBtn.innerHTML = dbBtnLabel;
        }
      }

      dbBtn.addEventListener("click", () => {
        const query = nameInput.value.trim();
        if (!query) {
          nameInput.focus();
          toast("Type what you ate first");
          return;
        }
        runDbSearch(query);
      });

      const cameraBtn = card.querySelector("#ai-camera-btn");
      const libraryBtn = card.querySelector("#ai-library-btn");
      const cameraInput = card.querySelector("#ai-camera-input");
      const libraryInput = card.querySelector("#ai-library-input");
      const cameraBtnLabel = cameraBtn.innerHTML;
      const libraryBtnLabel = libraryBtn.innerHTML;
      cameraBtn.addEventListener("click", () => cameraInput.click());
      libraryBtn.addEventListener("click", () => libraryInput.click());

      async function estimateFromFile(file, activeBtn) {
        if (!file) return;
        cameraBtn.disabled = true;
        libraryBtn.disabled = true;
        activeBtn.innerHTML = `${icons.sparkle} Estimating…`;
        try {
          const compressed = await compressImage(file, 800, 0.7);
          const base64 = await blobToBase64(compressed);
          const { estimateMealFromPhoto } = await import("../firebase.js");
          const est = await estimateMealFromPhoto(base64, "image/jpeg");
          nameInput.value = est.name || "";
          fillFields(est);
          if (est.name) {
            saveFoodSearch({
              query: est.name,
              name: est.name,
              calories: est.calories,
              protein: est.protein,
              carbs: est.carbs,
              fat: est.fat,
              fibre: est.fibre,
              sugar: est.sugar,
              salt: est.salt,
              fruitVegPortions: est.fruitVegPortions,
            });
          }
          toast("Estimate filled in — check it looks right", { type: "success" });
        } catch (err) {
          console.error(err);
          // compressImage rejects with a bare Event when the browser can't
          // decode the file (e.g. an unsupported format) — no .message to show.
          const unreadable = typeof Event !== "undefined" && err instanceof Event;
          toast(
            unreadable
              ? "Couldn't read that photo — try a different one (JPEG or PNG works best)"
              : friendlyAiError(err, "Couldn't estimate that photo — try again or enter it manually"),
            { type: "danger" }
          );
        } finally {
          cameraBtn.disabled = false;
          libraryBtn.disabled = false;
          cameraBtn.innerHTML = cameraBtnLabel;
          libraryBtn.innerHTML = libraryBtnLabel;
        }
      }

      for (const [input, btn] of [
        [cameraInput, cameraBtn],
        [libraryInput, libraryBtn],
      ]) {
        input.addEventListener("change", () => {
          const file = input.files[0];
          input.value = "";
          estimateFromFile(file, btn);
        });
      }

      card.querySelector("#save-food").addEventListener("click", async () => {
        const name = nameInput.value.trim();
        if (!name) {
          nameInput.focus();
          return;
        }
        const entry = {
          date: viewDate,
          name,
          calories: card.querySelector("#f-cal").value || 0,
          protein: card.querySelector("#f-protein").value || 0,
          carbs: card.querySelector("#f-carbs").value || 0,
          fat: card.querySelector("#f-fat").value || 0,
          fibre: numOrNull(card.querySelector("#f-fibre").value),
          sugar: numOrNull(card.querySelector("#f-sugar").value),
          salt: numOrNull(card.querySelector("#f-salt").value),
          meal: addMeal,
          time: card.querySelector("#f-time").value,
        };
        addFoodEntry(entry);
        if (currentFruitVegPortions > 0) {
          setFruitVegCount(viewDate, getFruitVegCount(viewDate) + currentFruitVegPortions);
        }
        closeModal();
        draw();
      });
    }
  }

  draw();
}
