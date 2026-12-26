// Turns the ingredient lines of several planned recipes into one shopping
// list: amounts are scaled to how many portions you're cooking, and the same
// ingredient from different recipes is added together ("Chicken breast
// strips — 500 g"). Ingredient text varies a lot between sites, so lines we
// can't read an amount from are kept as written (and merged only if the
// wording matches exactly).

const FRACTIONS = { "½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3, "⅛": 0.125 };

const UNITS = {
  g: "g", gram: "g", grams: "g", kg: "kg", kilo: "kg", kilos: "kg",
  ml: "ml", l: "l", litre: "l", litres: "l", liter: "l", liters: "l", cl: "cl",
  tsp: "tsp", teaspoon: "tsp", teaspoons: "tsp", tbsp: "tbsp", tablespoon: "tbsp", tablespoons: "tbsp",
  cup: "cup", cups: "cup", oz: "oz", lb: "lb", lbs: "lb",
  pinch: "pinch", clove: "clove", cloves: "clove", piece: "piece", pieces: "piece",
  slice: "slice", slices: "slice", can: "can", cans: "can", tin: "can", tins: "can",
  unit: "", units: "", pc: "", pcs: "", handful: "handful", bunch: "bunch", sprig: "sprig", sprigs: "sprig",
};
// Convert to a base unit so 250 g + 1 kg add up.
const TO_BASE = { kg: ["g", 1000], l: ["ml", 1000], cl: ["ml", 10] };

// "1", "1.5", "1/2", "1 1/2", "1½", "½"  ->  number (or null)
export function parseQty(str) {
  let s = String(str || "").trim();
  if (!s) return null;
  let total = 0;
  let matched = false;
  s = s.replace(/([0-9]*)\s*([½¼¾⅓⅔⅛])/, (_, whole, frac) => {
    total += (whole ? Number(whole) : 0) + FRACTIONS[frac];
    matched = true;
    return "";
  });
  if (matched) return s.trim() === "" ? total : null;
  const mixed = /^(\d+)\s+(\d+)\/(\d+)$/.exec(s);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const frac = /^(\d+)\/(\d+)$/.exec(s);
  if (frac) return Number(frac[1]) / Number(frac[2]);
  return /^\d*\.?\d+$/.test(s) ? Number(s) : null;
}

// -> { name, qty|null, unit, mult } or null if the line is "not included"
export function parseIngredient(raw) {
  let s = String(raw || "").replace(/\s+/g, " ").trim();
  if (!s) return null;
  let mult = 1;
  // Gousto-style trailing multiplier: "Stock mix (5.5g) x2"; x0 = not in this recipe.
  const xm = /\s+x\s*(\d+)$/i.exec(s);
  if (xm) {
    mult = Number(xm[1]);
    s = s.slice(0, xm.index);
  }
  if (mult === 0) return null;

  let qty = null;
  let unit = "";
  let name = s;

  // "Chicken breast strips (250g)"  /  "Garlic clove (2)"
  const tail = /^(.*?)\s*\(\s*([\d.\/½¼¾⅓⅔⅛ ]+?)\s*([a-zA-Z]*)\s*\)\s*$/.exec(s);
  if (tail && parseQty(tail[2]) != null && (tail[3] === "" || tail[3].toLowerCase() in UNITS)) {
    qty = parseQty(tail[2]);
    unit = UNITS[tail[3].toLowerCase()] ?? "";
    name = tail[1];
  } else {
    // "250g chicken", "2 tbsp olive oil", "1 1/2 cups flour", "2 large eggs"
    const lead = /^((?:\d+\s+\d+\/\d+)|(?:\d*\s*[½¼¾⅓⅔⅛])|(?:\d+\/\d+)|(?:\d*\.?\d+))\s*(?:x\s+)?([a-zA-Z]+)?\.?\s*(.*)$/.exec(s);
    if (lead && parseQty(lead[1].trim()) != null) {
      qty = parseQty(lead[1].trim());
      const word = (lead[2] || "").toLowerCase();
      if (word && word in UNITS) {
        unit = UNITS[word];
        name = lead[3];
      } else {
        name = `${lead[2] || ""} ${lead[3]}`.trim();
      }
    }
  }
  name = name
    .replace(/\(.*?\)/g, "")
    .split(",")[0]
    .replace(/^\s*(of|x)\s+/i, "")
    .trim()
    .toLowerCase();
  if (!name) name = String(raw).toLowerCase().trim();
  if (qty == null && mult > 1) qty = 1; // "Spring onion x2" means two of them
  return { name, qty: qty == null ? null : qty * mult, unit, mult };
}

function toBase(qty, unit) {
  const conv = TO_BASE[unit];
  return conv ? { qty: qty * conv[1], unit: conv[0] } : { qty, unit };
}

const r = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

export function formatQty(qty, unit) {
  if (qty == null) return "";
  if (unit === "g") return qty >= 1000 ? `${r(qty / 1000, 2)} kg` : `${Math.round(qty)} g`;
  if (unit === "ml") return qty >= 1000 ? `${r(qty / 1000, 2)} l` : `${Math.round(qty)} ml`;
  const plural = qty > 1 && ["can", "clove", "piece", "slice", "sprig", "bunch", "handful", "cup"].includes(unit) ? "s" : "";
  return `${r(qty, 2)}${unit ? " " + unit + plural : ""}`;
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

// items: planned meals ({ name, ingredients, cookFor, recipeServes }).
// -> { lines: [{ key, label, from: [mealName] }], without: [mealName], scaled: [{name, factor}] }
export function buildShoppingList(items) {
  const merged = new Map();
  const without = [];
  const scaled = [];
  for (const item of items) {
    if (!item.ingredients?.length) {
      without.push(item.name);
      continue;
    }
    const factor = item.cookFor > 0 && item.recipeServes > 0 ? item.cookFor / item.recipeServes : 1;
    if (factor !== 1) scaled.push({ name: item.name, factor });
    for (const rawLine of item.ingredients) {
      const p = parseIngredient(rawLine);
      if (!p) continue;
      let key;
      let qty = null;
      let unit = "";
      if (p.qty != null) {
        const b = toBase(p.qty * factor, p.unit);
        qty = b.qty;
        unit = b.unit;
        key = `${p.name}|${unit}`;
      } else {
        key = `${p.name}|raw`;
      }
      const cur = merged.get(key) || { key, name: p.name, unit, qty: null, count: 0, from: [] };
      if (qty != null) cur.qty = (cur.qty || 0) + qty;
      cur.count++;
      if (!cur.from.includes(item.name)) cur.from.push(item.name);
      merged.set(key, cur);
    }
  }
  const lines = [...merged.values()]
    .map((m) => {
      let label;
      if (m.qty == null) label = `${cap(m.name)}${m.count > 1 ? ` ×${m.count}` : ""}`;
      else if (m.unit === "") label = `${cap(m.name)} ×${r(m.qty, 2)}`;
      else label = `${cap(m.name)} — ${formatQty(m.qty, m.unit)}`;
      return { key: m.key, label, from: m.from };
    })
    .sort((a, b) => a.label.localeCompare(b.label));
  return { lines, without, scaled };
}
