// Turn a recipe link (or a Gousto dish name) into a meal-plan entry. Browsers
// can't read other websites directly (CORS), so it goes through a reader:
//
//  * Gousto: their own recipe data (nutrition per portion, ingredients, method)
//    read via Jina Reader (https://r.jina.ai — free, ~20 reads a minute).
//    This is an unofficial Gousto endpoint, so it could change. Gousto's weekly
//    menu pop-ups have no link of their own, hence lookup by dish name; brand
//    new dishes may not be in their cookbook yet.
//  * Other sites: Microlink (https://microlink.io — free tier, only a handful
//    of reads a day), which returns the page's schema.org "Recipe" data.
//
// Privacy: only the recipe link or dish name is sent to those services.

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

const READER = "https://r.jina.ai/";
const GOUSTO_API = "https://production-api.gousto.co.uk/cmsreadbroker/v1/recipe/";

const slugify = (s) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’&]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

// The address slugs a typed dish name could live under ("&" is simply dropped
// from Gousto's addresses, so also try without a typed "and").
const nameSlugs = (name) => [...new Set([slugify(name), slugify(name.replace(/\band\b/gi, " "))].filter(Boolean))];

const isGousto = (url) => /(^|\.)gousto\.co\.uk$/.test(new URL(url).hostname);

// Only /cookbook/<category>/<recipe> pages are a single recipe.
function goustoUrlSlug(url) {
  const parts = new URL(url).pathname.split("/").filter(Boolean);
  return parts[0] === "cookbook" && parts.length >= 3 ? parts[parts.length - 1] : null;
}

// Returns the recipe entry, or null if Gousto has no recipe at that slug.
async function readGousto(slug) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(READER + GOUSTO_API + encodeURIComponent(slug), {
      headers: { "X-Return-Format": "text" },
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(res.status === 429 ? "too many lookups — wait a minute" : `HTTP ${res.status}`);
    // Plain-text mode is the JSON itself with the method's HTML already turned
    // into line breaks; those are raw control characters, which JSON.parse
    // rejects inside strings, so flatten them to spaces first.
    const text = await res.text();
    const body = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1).replace(/[\u0000-\u001f]+/g, " ");
    const json = JSON.parse(body);
    return json.data?.entry || null;
  } finally {
    clearTimeout(timer);
  }
}

function goustoRecipe(entry, slug) {
  const n = entry.nutritional_information?.per_portion || {};
  const grams = (mg) => (mg == null ? null : Math.round(mg / 100) / 10);
  // Ingredient amounts for the 2-person box, written like Gousto's own list.
  const two = entry.portion_sizes?.find((p) => p.portions === 2);
  const counts = new Map((two?.ingredients_skus || []).map((s) => [s.id, s.quantities?.in_box ?? 1]));
  const ingredients = (entry.ingredients || [])
    .filter((i) => !two || counts.get(i.gousto_uuid) > 0)
    .map((i) => {
      const count = counts.get(i.gousto_uuid) || 1;
      // Some labels already say how many ("Spring onion x2").
      return count > 1 && !/\sx\s*\d+$/i.test(i.label) ? `${i.label} x ${count}` : i.label;
    })
    .concat((entry.basics || []).map((b) => b.title));
  const images = entry.media?.images || [];
  const steps = [...(entry.cooking_instructions || [])]
    .sort((a, b) => a.order - b.order)
    .map((s) => String(s.instruction || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  return {
    url: `https://www.gousto.co.uk/cookbook/recipes/${slug}`,
    host: "gousto.co.uk",
    name: entry.title,
    image: (images.find((i) => i.width === 700) || images[0])?.image || null,
    description: entry.description || null,
    calories: n.energy_kcal ?? null,
    protein: grams(n.protein_mg),
    carbs: grams(n.carbs_mg),
    fat: grams(n.fat_mg),
    fibre: grams(n.fibre_mg),
    sugar: grams(n.carbs_sugars_mg),
    salt: grams(n.salt_mg),
    ingredients,
    steps,
    timeMin: entry.prep_times?.for_2 || null,
    servingsText: "2 servings",
    serves: 2,
    hasNutrition: n.energy_kcal != null,
  };
}

async function findGousto(slugs) {
  for (const slug of slugs) {
    const entry = await readGousto(slug);
    if (entry) return goustoRecipe(entry, slug);
  }
  return null;
}

const NOT_IN_COOKBOOK =
  "Gousto's cookbook has no recipe by that name (brand new menu dishes often aren't there yet). Check the spelling, type the nutrition in from Gousto's pop-up, or tap “Estimate nutrition with AI”.";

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

// `input` is a recipe link or a Gousto dish name; `name` is the meal name
// already typed, used when the link is Gousto's menu (or there's no link).
// Returns { url, host, name, image, description, calories, protein, carbs,
// fat, fibre, sugar, salt, ingredients, steps, timeMin, servingsText, serves,
// hasNutrition }.
export async function fetchRecipe(input, { name = "" } = {}) {
  const text = (input || "").trim();
  const url = text && !/\s/.test(text) ? cleanUrl(text) : null;
  const dish = (url ? name : text || name).trim();

  if (!url || isGousto(url)) {
    const slug = url ? goustoUrlSlug(url) : null;
    if (!slug && !dish) {
      throw new Error(
        "That link is Gousto's menu, not one recipe (the menu pop-ups don't have their own link). Type the dish name in “Meal name”, then tap Fetch."
      );
    }
    let found = null;
    try {
      found = await findGousto(slug ? [slug] : nameSlugs(dish));
    } catch (err) {
      // For a real recipe link we can still try the general reader below.
      if (!slug) throw new Error(`Couldn't reach Gousto's recipes just now (${err.message}). Try again shortly.`);
    }
    if (found) return found;
    if (!slug) throw new Error(NOT_IN_COOKBOOK);
  }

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
