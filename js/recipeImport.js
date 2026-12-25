// Turn a recipe link into a meal-plan entry. Browsers can't read other
// websites directly (CORS), so the page is fetched through Microlink
// (https://microlink.io — free tier, no key), which returns the page's title,
// photo and its schema.org "Recipe" data (ingredients, steps, and — on sites
// like Gousto — calories and macros per portion).
//
// Privacy: the recipe URL you paste is sent to Microlink; nothing else from
// the app is. If it can't be read we fall back to just saving the link.

import { saltFromSodium } from "./nutrition.js";

const API = "https://api.microlink.io/";

export function cleanUrl(input) {
  let s = (input || "").trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = "https://" + s;
  try {
    const u = new URL(s);
    return /^https?:$/.test(u.protocol) && u.hostname.includes(".") ? u.toString() : null;
  } catch {
    return null;
  }
}

const num = (v) => {
  if (v == null) return null;
  const n = parseFloat(String(v).replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
};

// ISO-8601 duration ("PT1H20M") -> minutes
function minutes(iso) {
  const m = /^P(?:\d+D)?T?(?:(\d+)H)?(?:(\d+)M)?/.exec(iso || "");
  if (!m) return null;
  const total = (Number(m[1]) || 0) * 60 + (Number(m[2]) || 0);
  return total || null;
}

function findRecipe(node) {
  if (!node) return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const r = findRecipe(n);
      if (r) return r;
    }
    return null;
  }
  if (typeof node !== "object") return null;
  const type = node["@type"];
  if (type === "Recipe" || (Array.isArray(type) && type.includes("Recipe"))) return node;
  return findRecipe(node["@graph"]);
}

function textOf(step) {
  if (!step) return [];
  if (typeof step === "string") return [step.replace(/<[^>]+>/g, "").trim()];
  if (Array.isArray(step)) return step.flatMap(textOf);
  if (step.itemListElement) return textOf(step.itemListElement); // HowToSection
  return [String(step.text || step.name || "").replace(/<[^>]+>/g, "").trim()];
}

function imageOf(img) {
  if (!img) return null;
  if (typeof img === "string") return img;
  if (Array.isArray(img)) return imageOf(img[0]);
  return img.url || null;
}

function parseRecipe(ld) {
  const candidates = (Array.isArray(ld) ? ld : [ld]).map((x) => {
    if (typeof x !== "string") return x;
    try {
      return JSON.parse(x);
    } catch {
      return null;
    }
  });
  const r = findRecipe(candidates);
  if (!r) return null;
  const n = r.nutrition || {};
  return {
    name: r.name || null,
    image: imageOf(r.image),
    description: r.description || null,
    calories: num(n.calories),
    protein: num(n.proteinContent),
    carbs: num(n.carbohydrateContent),
    fat: num(n.fatContent),
    fibre: num(n.fiberContent),
    sugar: num(n.sugarContent),
    salt: saltFromSodium(n.sodiumContent),
    ingredients: (r.recipeIngredient || []).map((i) => String(i).trim()).filter(Boolean),
    steps: textOf(r.recipeInstructions).filter(Boolean),
    timeMin: minutes(r.totalTime) || minutes(r.cookTime),
    servingsText: Array.isArray(r.recipeYield) ? r.recipeYield.join(", ") : r.recipeYield ? String(r.recipeYield) : null,
  };
}

async function callMicrolink(url, prerender) {
  const q = new URLSearchParams({ url });
  if (prerender) q.set("prerender", "true");
  q.set("data.ld.selectorAll", 'script[type="application/ld+json"]');
  q.set("data.ld.attr", "text");
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(`${API}?${q}`, { signal: ctrl.signal });
    const json = await res.json().catch(() => ({}));
    if (json.status !== "success") {
      const why = res.status === 429 ? "the free link-reader limit was reached for today" : json.message || `HTTP ${res.status}`;
      throw new Error(why);
    }
    const data = json.data || {};
    if (Number(data.statusCode) >= 400) throw new Error("that page wasn't found — check the link");
    return data;
  } finally {
    clearTimeout(timer);
  }
}

// Returns { url, host, name, image, description, calories, protein, carbs,
// fat, ingredients, steps, timeMin, servingsText, hasNutrition }.
export async function fetchRecipe(rawUrl) {
  const url = cleanUrl(rawUrl);
  if (!url) throw new Error("That doesn't look like a web link");
  let data;
  try {
    data = await callMicrolink(url, false);
    // Some sites only add their recipe data once the page's scripts have run.
    if (!parseRecipe(data.ld)) {
      try {
        const rendered = await callMicrolink(url, true);
        if (parseRecipe(rendered.ld)) data = rendered;
      } catch {
        /* keep the basic result */
      }
    }
  } catch (err) {
    throw new Error(`Couldn't read that link (${err.message}). You can still add it by typing the details in.`);
  }
  const rec = parseRecipe(data.ld) || {};
  const host = new URL(url).hostname.replace(/^www\./, "");
  const title = (rec.name || data.title || "").replace(/\s*[|–-]\s*(Gousto|BBC Good Food).*$/i, "").trim();
  return {
    url,
    host,
    name: title || host,
    image: rec.image || data.image?.url || null,
    description: rec.description || data.description || null,
    calories: rec.calories != null ? Math.round(rec.calories) : null,
    protein: rec.protein != null ? Math.round(rec.protein * 10) / 10 : null,
    carbs: rec.carbs != null ? Math.round(rec.carbs * 10) / 10 : null,
    fat: rec.fat != null ? Math.round(rec.fat * 10) / 10 : null,
    fibre: rec.fibre != null ? Math.round(rec.fibre * 10) / 10 : null,
    sugar: rec.sugar != null ? Math.round(rec.sugar * 10) / 10 : null,
    salt: rec.salt != null ? Math.round(rec.salt * 10) / 10 : null,
    ingredients: rec.ingredients || [],
    steps: rec.steps || [],
    timeMin: rec.timeMin || null,
    servingsText: rec.servingsText || null,
    // "2 or 4 servings" / "Serves 4" / "4" -> the first number (the amounts in
    // the ingredient list are normally for the smaller / stated serving count).
    serves: (() => {
      const m = /\d+/.exec(rec.servingsText || "");
      return m ? Number(m[0]) : null;
    })(),
    hasNutrition: rec.calories != null,
  };
}
