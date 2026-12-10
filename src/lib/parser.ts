import type { Food, ParseItem } from "./types";
import { normalizeNutrients, scaleNutrients } from "./nutrients";
import { normalizeText, round, titleCase } from "./utils";

const UNIT_ALIASES: Record<string, string> = {
  g: "g",
  gm: "g",
  gms: "g",
  gram: "g",
  grams: "g",
  kg: "kg",
  kgs: "kg",
  ml: "ml",
  millilitre: "ml",
  milliliter: "ml",
  litre: "l",
  liter: "l",
  l: "l",
  cup: "cup",
  cups: "cup",
  tbsp: "tbsp",
  tablespoon: "tbsp",
  tablespoons: "tbsp",
  tsp: "tsp",
  teaspoon: "tsp",
  teaspoons: "tsp",
  piece: "piece",
  pieces: "piece",
  pc: "piece",
  pcs: "piece",
  slice: "slice",
  slices: "slice",
  serving: "serving",
  servings: "serving",
  scoop: "scoop",
  scoops: "scoop",
  bowl: "bowl",
  bowls: "bowl",
  can: "can",
  cans: "can",
  bottle: "bottle",
  bottles: "bottle",
  packet: "packet",
  packets: "packet",
  egg: "egg",
  eggs: "egg",
  banana: "banana",
  bananas: "banana",
  apple: "apple",
  apples: "apple",
  roti: "roti",
  rotis: "roti",
  chapati: "chapati",
  chapatis: "chapati",
  chappati: "chapati",
  chappatis: "chapati",
  idli: "idli",
  idlis: "idli",
  dosa: "dosa",
  dosas: "dosa"
};

const UNIT_PATTERN = Object.keys(UNIT_ALIASES)
  .sort((a, b) => b.length - a.length)
  .join("|");

const FOOD_STOP_WORDS = new Set([
  "a",
  "an",
  "the",
  "some",
  "of",
  "with",
  "and",
  "plus",
  "my",
  "today",
  "for",
  "breakfast",
  "lunch",
  "dinner",
  "snack",
  "whole",
  "boiled",
  "cooked",
  "raw",
  "fresh",
  "plain",
  "fried",
  "grilled",
  "steamed",
  "baked",
  "scrambled",
  "organic",
  "large",
  "medium",
  "small"
]);

const UNIT_GRAMS: Record<string, number> = {
  g: 1,
  kg: 1000,
  ml: 1,
  l: 1000,
  cup: 240,
  tbsp: 15,
  tsp: 5,
  piece: 100,
  slice: 30,
  serving: 100,
  scoop: 30,
  bowl: 250,
  can: 330,
  bottle: 500,
  packet: 100,
  egg: 50,
  banana: 118,
  apple: 182,
  roti: 60,
  chapati: 60,
  idli: 40,
  dosa: 80
};

function singularizeWord(word: string) {
  if (word.endsWith("ies") && word.length > 4) return `${word.slice(0, -3)}y`;
  if (word.endsWith("oes")) return word.slice(0, -2);
  if (/(ses|xes|zes|ches|shes)$/.test(word)) return word.slice(0, -2);
  if (word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

export function foodQueryVariants(query: string) {
  const normalized = normalizeText(query);
  const withoutStates = normalized
    .split(" ")
    .filter((word) => word && !FOOD_STOP_WORDS.has(word))
    .join(" ");
  const singular = withoutStates
    .split(" ")
    .map((word, index, words) => (index === words.length - 1 ? singularizeWord(word) : word))
    .join(" ");
  return Array.from(new Set([normalized, withoutStates, singular].filter(Boolean)));
}

function splitByQuantities(part: string) {
  const tokens = part.split(/\s+/).filter(Boolean);
  const chunks: string[] = [];
  let current: string[] = [];

  for (const token of tokens) {
    const startsItem = /^\d+(?:[.,/]\d+)?(?:g|gm|gms|kg|ml|l|cup|cups|tbsp|tsp|piece|pieces|slice|slices|egg|eggs|roti|rotis|chapati|chapatis)?$/i.test(token);
    const previous = current[current.length - 1]?.toLowerCase().replace(/[^a-z]/g, "") ?? "";
    const connector = ["with", "and", "of", "plus", "contains", "around", "about", "at"].includes(previous);
    if (startsItem && current.length && !connector) {
      chunks.push(current.join(" "));
      current = [token];
    } else {
      current.push(token);
    }
  }
  if (current.length) chunks.push(current.join(" "));
  return chunks;
}

const LEADING_QUANTITY =
  /^((?:\d+(?:[.,]\d+)?)|(?:\d+\s*\/\s*\d+)|(?:½)|(?:¼)|(?:¾))\s*(.*)$/i;

function parseQuantity(token: string) {
  if (token === "½") return 0.5;
  if (token === "¼") return 0.25;
  if (token === "¾") return 0.75;
  if (token.includes("/")) {
    const [top, bottom] = token.split("/").map((part) => Number(part.trim()));
    return bottom ? top / bottom : 1;
  }
  return Number(token.replace(",", "."));
}

export type ParsedFragment = {
  quantity: number;
  unit: string | null;
  name: string;
  original: string;
};

export function parseFragment(fragment: string): ParsedFragment {
  const original = fragment.trim();
  const cleaned = original.replace(/^[-•*]\s*/, "").trim();
  const match = cleaned.match(LEADING_QUANTITY);
  if (!match) {
    return { quantity: 1, unit: null, name: cleaned, original };
  }

  const quantity = parseQuantity(match[1]) || 1;
  let rest = match[2].trim();
  if (!rest) return { quantity, unit: null, name: cleaned, original };

  const unitMatch = rest.match(new RegExp(`^(${UNIT_PATTERN})\\b\\s*(.*)$`, "i"));
  if (unitMatch) {
    const afterUnit = unitMatch[2].trim();
    if (afterUnit) {
      return {
        quantity,
        unit: UNIT_ALIASES[unitMatch[1].toLowerCase()] ?? unitMatch[1].toLowerCase(),
        name: afterUnit,
        original
      };
    }
    // "4 eggs" means the food is eggs, not four units of nothing.
    return { quantity, unit: null, name: rest, original };
  }

  return { quantity, unit: null, name: rest, original };
}

export function splitMealInput(text: string) {
  return text
    .split(/\r?\n|,|;|\+|(?:^|\s)and\s+/gi)
    .map((part) => part.replace(/^[-•*]\s*/, "").trim())
    .flatMap((part) => splitByQuantities(part))
    .map((part) => part.trim())
    .filter((part) => part.length > 1);
}

// A sentence like "200 g masala made with 50 g soya and 100 g chickpeas" is
// one dish, not three log entries. Detect it before splitMealInput is allowed
// to chop it into ingredient lookups.
const RECIPE_CLAUSE =
  /\b(?:made\s+(?:from|with|using|of)|ingredients?|recipe|contains|total\s+cooked(?:\s+(?:weight|yield))?|cooked\s+(?:weight|yield)|portion\s+of)\b/i;

const MEASURED =
  String.raw`\d+(?:[.,]\d+)?\s*(?:g|gm|gms|kg|ml|l|tbsp|tablespoons?|tsp|teaspoons?|cups?|scoops?|bowls?|slices?)`;

const MULTIPLE_MEASURED = new RegExp(
  String.raw`\b${MEASURED}\b[\s\S]*\b(?:and|,)\b[\s\S]*\b${MEASURED}\b`,
  "i"
);

/** True when a single input describes one dish built from several ingredients. */
export function isRecipeSegment(text: string) {
  return RECIPE_CLAUSE.test(text) || MULTIPLE_MEASURED.test(text);
}

/** Split a free-form entry into top-level foods, before ingredient parsing. */
export function splitTopLevelSegments(text: string) {
  return text
    .split(/\r?\n|;/)
    .map((part) => part.replace(/^[-•*]\s*/, "").trim())
    .filter((part) => part.length > 1);
}

function singularUnit(unit: string) {
  const normalized = UNIT_ALIASES[unit.toLowerCase()] ?? unit.toLowerCase();
  return normalized;
}

export function itemFromFood(food: Food, quantity: number, unit: string | null): ParseItem | null {
  const normalizedUnit = unit ? singularUnit(unit) : null;
  let grams: number;

  if (normalizedUnit === "g") {
    grams = quantity;
  } else if (normalizedUnit === "kg") {
    grams = quantity * 1000;
  } else if (normalizedUnit === "ml") {
    grams = quantity;
  } else if (normalizedUnit === "l") {
    grams = quantity * 1000;
  } else {
    const resolvedUnit = normalizedUnit ?? food.default_unit;
    const mapping = food.unit_grams ?? {};
    const direct = mapping[resolvedUnit] ?? mapping[resolvedUnit.replace(/s$/, "")];
    const fallback =
      direct ??
      (resolvedUnit === food.default_unit ? food.serving_grams : null) ??
      food.serving_grams;
    if (!fallback) return null;
    grams = quantity * fallback;
  }

  if (!Number.isFinite(grams) || grams <= 0) return null;
  const unitLabel = normalizedUnit ?? food.default_unit;
  return {
    name: food.name,
    brand: food.brand,
    quantity,
    unit: unitLabel,
    grams: round(grams, 1),
    state: null,
    per100g: food.per100g,
    unit_grams: food.unit_grams,
    default_unit: food.default_unit,
    aliases: [food.name],
    confidence: food.confidence ?? 1,
    food_id: food.id,
    matched: true,
    notes: null
  };
}

export function totalsForItems(items: ParseItem[]) {
  const totals = items.reduce(
    (acc, item) => {
      const scaled = scaleNutrients(item.per100g, item.grams);
      acc.calories += scaled.calories;
      acc.carbs += scaled.carbs;
      acc.protein += scaled.protein;
      acc.fat += scaled.fat;
      acc.fiber += scaled.fiber;
      acc.sugar += scaled.sugar;
      return acc;
    },
    { calories: 0, carbs: 0, protein: 0, fat: 0, fiber: 0, sugar: 0 }
  );
  return {
    calories: Math.round(totals.calories),
    carbs: round(totals.carbs, 1),
    protein: round(totals.protein, 1),
    fat: round(totals.fat, 1),
    fiber: round(totals.fiber, 1),
    sugar: round(totals.sugar, 1)
  };
}

export function normalizeAiItem(raw: unknown): ParseItem | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const name = String(value.name ?? "").trim();
  if (!name) return null;
  const grams = Number(value.grams);
  if (!Number.isFinite(grams) || grams <= 0) return null;
  const nutrients = normalizeNutrients(
    (value.per100g ?? value.per_100g ?? value.nutrients) as Record<string, number> | undefined
  );
  if (nutrients.calories <= 0) return null;
  const quantity = Number(value.quantity);
  const unit = String(value.unit ?? "g").trim() || "g";
  const unitGramsRaw = value.unit_grams ?? value.unitGrams;
  const unitGrams: Record<string, number> = {};
  if (unitGramsRaw && typeof unitGramsRaw === "object") {
    for (const [key, val] of Object.entries(unitGramsRaw as Record<string, unknown>)) {
      const numeric = Number(val);
      if (Number.isFinite(numeric) && numeric > 0) unitGrams[key.toLowerCase()] = numeric;
    }
  }
  const aliases = Array.isArray(value.aliases)
    ? value.aliases.map((alias) => String(alias)).filter(Boolean)
    : [];
  return {
    name,
    brand: value.brand ? String(value.brand) : null,
    quantity: Number.isFinite(quantity) && quantity > 0 ? quantity : 1,
    unit,
    grams: round(grams, 1),
    state: value.state ? String(value.state) : null,
    per100g: nutrients,
    unit_grams: unitGrams,
    default_unit: String(value.default_unit ?? unit),
    aliases,
    confidence: Math.max(0, Math.min(1, Number(value.confidence) || 0.5)),
    food_id: typeof value.food_id === "string" ? value.food_id : null,
    matched: Boolean(value.food_id),
    notes: value.notes ? String(value.notes) : null
  };
}

export function displayItemName(item: Pick<ParseItem, "name" | "quantity" | "unit">) {
  const quantity = Number.isInteger(item.quantity) ? String(item.quantity) : String(item.quantity);
  return `${item.name} (${quantity} ${item.unit})`;
}

export function fallbackNameFromUnknown(fragment: string) {
  return titleCase(normalizeText(parseFragment(fragment).name));
}

function fallbackUnitForName(name: string) {
  const normalized = normalizeText(name);
  if (/\begg whites?\b/.test(normalized)) return "egg";
  if (/\beggs?\b/.test(normalized)) return "egg";
  if (/\b(chapatis?|chappatis?|rotis?|parathas?|idlis?|dosas?)\b/.test(normalized)) return "piece";
  if (/\b(slices?|pieces?)\b/.test(normalized)) return "piece";
  return "serving";
}

function fallbackGramsPerUnit(unit: string, name: string) {
  if (unit === "kg" || unit === "l") return 1000;
  if (unit === "g" || unit === "ml") return 1;
  if (unit === "egg" && /\bwhites?\b/.test(normalizeText(name))) return 33;
  if (unit === "piece") {
    const normalized = normalizeText(name);
    if (/chapati|chappati|roti|paratha|phulka/.test(normalized)) return 60;
    if (/idli|idly/.test(normalized)) return 40;
    if (/dosa|dosai/.test(normalized)) return 80;
    if (/slice/.test(normalized)) return 30;
  }
  return UNIT_GRAMS[unit] ?? 100;
}

export function localFallbackItem(fragment: string): ParseItem {
  const parsed = parseFragment(fragment);
  const name = titleCase(parsed.name || fragment);
  const unit = parsed.unit ?? fallbackUnitForName(name);
  const gramsPerUnit = fallbackGramsPerUnit(unit, name);
  const grams = round(parsed.quantity * gramsPerUnit, 1);
  return {
    name,
    quantity: parsed.quantity,
    unit,
    grams,
    per100g: {
      calories: 140,
      carbs: 16,
      protein: 8,
      fat: 5,
      fiber: 2,
      sugar: 3,
      added_sugar: 1,
      sugar_alcohol: 0,
      saturated_fat: 1.5,
      trans_fat: 0,
      polyunsaturated_fat: 1,
      monounsaturated_fat: 1.5,
      cholesterol_mg: 10,
      sodium_mg: 250,
      calcium_mg: 40,
      iron_mg: 1,
      potassium_mg: 150,
      vitamin_a_iu: 100,
      vitamin_c_mg: 1,
      vitamin_d_iu: 0
    },
    unit_grams: { [unit]: gramsPerUnit },
    default_unit: unit,
    aliases: [name, parsed.name].filter(Boolean),
    confidence: 0.25,
    food_id: null,
    matched: false,
    notes: "Rough estimate — edit the portion or ingredients before saving."
  };
}
