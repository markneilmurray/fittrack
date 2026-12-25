// Free food-database search (Open Food Facts) — a non-AI way to find calories
// for packaged/branded foods. No API key; both endpoints send CORS headers so
// the browser can call them directly. Generic foods ("a banana") are patchy
// in this database, which is why the AI lookup stays the main route.
//
// Two endpoints are queried in parallel and merged: the newer
// search-a-licious one (fast, ~200ms) and the legacy search.pl (slower but
// ranks differently). Either can fail or rate-limit without breaking search.

const FIELDS = "code,product_name,brands,nutriments,serving_size,serving_quantity";

const num = (v) => {
  const n = typeof v === "string" ? parseFloat(v) : v;
  return Number.isFinite(n) ? n : null;
};

const round = (v) => (v == null ? 0 : Math.round(v));
const round1 = (v) => (v == null ? 0 : Math.round(v * 10) / 10);
// For fibre/sugar/salt: keep "unknown" as null instead of pretending it's 0.
const roundN = (v) => (v == null ? null : Math.round(v * 10) / 10);

// "15 g (15 g)" -> "15 g": drop a bracketed repeat of what's just before it.
function tidyServing(raw) {
  const label = (raw || "").trim();
  const m = label.match(/^(.+?)\s*\((.+)\)$/);
  if (m && m[1].replace(/\s+/g, "").toLowerCase() === m[2].replace(/\s+/g, "").toLowerCase()) return m[1].trim();
  return label;
}

function normalise(p) {
  const nu = p.nutriments || {};
  const kcal100 = num(nu["energy-kcal_100g"]);
  const name = (p.product_name || "").trim();
  // No name or no calories = nothing useful to log.
  if (!name || kcal100 == null) return null;

  const brandRaw = Array.isArray(p.brands) ? p.brands[0] : (p.brands || "").split(",")[0];
  // search-a-licious prefixes unknown-language brands with "xx:".
  const brand = (brandRaw || "").replace(/^[a-z]{2}:/i, "").trim();

  const per100 = {
    calories: round(kcal100),
    protein: round1(num(nu["proteins_100g"])),
    carbs: round1(num(nu["carbohydrates_100g"])),
    fat: round1(num(nu["fat_100g"])),
    fibre: roundN(num(nu["fiber_100g"])),
    sugar: roundN(num(nu["sugars_100g"])),
    salt: roundN(num(nu["salt_100g"])),
  };

  // Per-serving values: prefer the database's own *_serving numbers, else
  // scale per-100g by the serving weight in grams (only when it's a weight).
  const servingG = num(p.serving_quantity);
  let perServing = null;
  const kcalServing = num(nu["energy-kcal_serving"]);
  if (kcalServing != null) {
    perServing = {
      calories: round(kcalServing),
      protein: round1(num(nu["proteins_serving"])),
      carbs: round1(num(nu["carbohydrates_serving"])),
      fat: round1(num(nu["fat_serving"])),
      fibre: roundN(num(nu["fiber_serving"])),
      sugar: roundN(num(nu["sugars_serving"])),
      salt: roundN(num(nu["salt_serving"])),
    };
  } else if (servingG && servingG > 0 && servingG < 2000) {
    const k = servingG / 100;
    perServing = {
      calories: round(per100.calories * k),
      protein: round1(per100.protein * k),
      carbs: round1(per100.carbs * k),
      fat: round1(per100.fat * k),
      fibre: per100.fibre == null ? null : roundN(per100.fibre * k),
      sugar: per100.sugar == null ? null : roundN(per100.sugar * k),
      salt: per100.salt == null ? null : roundN(per100.salt * k),
    };
  }

  return {
    code: p.code || `${name}|${brand}`,
    name,
    brand,
    per100,
    perServing,
    servingLabel: tidyServing(p.serving_size),
  };
}

async function fetchJson(url, timeoutMs = 8000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function searchOpenFoodFacts(query, limit = 8) {
  const q = encodeURIComponent(query.trim());
  const sources = [
    fetchJson(`https://search.openfoodfacts.org/search?q=${q}&page_size=20&fields=${FIELDS}&langs=en`).then(
      (j) => j.hits || []
    ),
    fetchJson(
      `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${q}&search_simple=1&action=process&json=1&page_size=20&fields=${FIELDS}`
    ).then((j) => j.products || []),
  ];
  const settled = await Promise.allSettled(sources);
  if (settled.every((s) => s.status === "rejected")) {
    throw new Error("Couldn't reach the food database — check your connection");
  }

  const seen = new Set();
  const results = [];
  // Interleave so both sources get a fair share of the top spots.
  const lists = settled.map((s) => (s.status === "fulfilled" ? s.value : []));
  const longest = Math.max(...lists.map((l) => l.length));
  for (let i = 0; i < longest; i++) {
    for (const list of lists) {
      const item = list[i] && normalise(list[i]);
      if (!item) continue;
      const key = `${item.name.toLowerCase()}|${item.brand.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      results.push(item);
    }
  }
  return results.slice(0, limit);
}
