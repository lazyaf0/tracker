import { EMPTY_NUTRIENTS, type Food, type Nutrients } from "./types";
import { clamp, round } from "./utils";

const NUMERIC_KEYS: (keyof Nutrients)[] = [
  "calories",
  "carbs",
  "protein",
  "fat",
  "fiber",
  "sugar",
  "added_sugar",
  "sugar_alcohol",
  "saturated_fat",
  "trans_fat",
  "polyunsaturated_fat",
  "monounsaturated_fat",
  "cholesterol_mg",
  "sodium_mg",
  "calcium_mg",
  "iron_mg",
  "potassium_mg",
  "vitamin_a_iu",
  "vitamin_c_mg",
  "vitamin_d_iu"
];

export function normalizeNutrients(input: Partial<Nutrients> | null | undefined): Nutrients {
  const output = { ...EMPTY_NUTRIENTS };
  if (!input) return output;
  for (const key of NUMERIC_KEYS) {
    const value = Number(input[key]);
    output[key] = Number.isFinite(value) && value >= 0 ? value : 0;
  }
  return output;
}

export function sumNutrients(items: Nutrients[]): Nutrients {
  const total = { ...EMPTY_NUTRIENTS };
  for (const item of items) {
    for (const key of NUMERIC_KEYS) total[key] += Number(item[key]) || 0;
  }
  for (const key of NUMERIC_KEYS) total[key] = round(total[key], 2);
  return total;
}

export function scaleNutrients(per100g: Nutrients, grams: number): Nutrients {
  const factor = grams / 100;
  const output = { ...EMPTY_NUTRIENTS };
  for (const key of NUMERIC_KEYS) output[key] = round(per100g[key] * factor, 2);
  return output;
}

export function kcalFromMacros(nutrients: Pick<Nutrients, "carbs" | "protein" | "fat">) {
  return nutrients.carbs * 4 + nutrients.protein * 4 + nutrients.fat * 9;
}

export function nutrientKcalMismatch(nutrients: Nutrients) {
  const calculated = kcalFromMacros(nutrients);
  if (calculated <= 0 || nutrients.calories <= 0) return 0;
  return Math.abs(calculated - nutrients.calories) / Math.max(nutrients.calories, 1);
}

export function isNutrientPlausible(nutrients: Nutrients) {
  if (nutrients.calories > 1000) return false;
  if (nutrients.carbs > 100 || nutrients.protein > 100 || nutrients.fat > 100) return false;
  return nutrientKcalMismatch(nutrients) < 0.35;
}

export function netCarbs(nutrients: Nutrients) {
  return Math.max(0, nutrients.carbs - nutrients.fiber - nutrients.sugar_alcohol);
}

export function findUnitGrams(food: Pick<Food, "unit_grams" | "default_unit" | "serving_grams">, unit?: string) {
  const normalized = (unit ?? food.default_unit ?? "g").toLowerCase().trim();
  const mapping = food.unit_grams ?? {};
  const singular = normalized.replace(/s$/, "");
  const direct = mapping[normalized] ?? mapping[singular];
  if (Number.isFinite(direct) && direct > 0) return direct;
  if (["g", "gm", "gram", "grams"].includes(normalized)) return 1;
  if (["kg", "kilogram", "kilograms"].includes(normalized)) return 1000;
  if (["ml", "millilitre", "milliliter"].includes(normalized)) return 1;
  if (["l", "litre", "liter"].includes(normalized)) return 1000;
  if (["serving", "portion", "scoop"].includes(normalized) && food.serving_grams) {
    return food.serving_grams;
  }
  return food.serving_grams ?? null;
}

export function gramsForPortion(
  food: Pick<Food, "unit_grams" | "default_unit" | "serving_grams">,
  quantity: number,
  unit: string
) {
  const normalized = unit.toLowerCase().trim();
  if (["g", "gm", "gram", "grams"].includes(normalized)) return quantity;
  if (["kg", "kilogram", "kilograms"].includes(normalized)) return quantity * 1000;
  if (["ml", "millilitre", "milliliter"].includes(normalized)) return quantity;
  const unitGrams = findUnitGrams(food, normalized);
  return unitGrams === null ? null : quantity * unitGrams;
}

export function portionLabel(quantity: number, unit: string, grams: number) {
  const count = Number.isInteger(quantity) ? String(quantity) : String(round(quantity, 2));
  if (["g", "gm", "gram", "grams"].includes(unit.toLowerCase())) return `${count} g`;
  return `${count} ${unit}${quantity === 1 ? "" : "s"} (${round(grams)} g)`;
}

export function dominantMacro(nutrients: Nutrients) {
  const keto = nutrients.fat * 9;
  const protein = nutrients.protein * 4;
  const carbs = nutrients.carbs * 4;
  if (keto >= protein && keto >= carbs) return "fat";
  if (protein >= carbs) return "protein";
  return "carbs";
}

export function healthAnalysis(nutrients: Nutrients, goals?: { protein_g: number; fiber_g: number; sodium_mg: number } | null) {
  const parts: string[] = [];
  const proteinTarget = goals?.protein_g ?? 90;
  const sodiumTarget = goals?.sodium_mg ?? 2300;

  if (nutrients.protein >= proteinTarget * 0.35) {
    parts.push("This entry is a strong source of protein, which supports fullness and muscle maintenance.");
  } else if (nutrients.protein < 10) {
    parts.push("This entry is low in protein. Pairing it with curd, paneer, eggs or dal would make it more satisfying.");
  } else {
    parts.push("This entry contributes a moderate amount of protein.");
  }

  if (nutrients.fiber >= 8) {
    parts.push("The fibre content is good for digestion and steady energy.");
  } else if (nutrients.fiber < 3) {
    parts.push("Fibre is on the lower side; vegetables, fruit or whole grains would help.");
  }

  if (nutrients.sodium_mg > sodiumTarget * 0.5) {
    parts.push("Sodium is high for one entry, so keep the rest of the day lighter on packaged and restaurant food.");
  }

  if (nutrients.saturated_fat > 15) {
    parts.push("Saturated fat is elevated; choosing leaner proteins some of the time would improve balance.");
  }

  if (nutrients.sugar > 20) {
    parts.push("Sugar is fairly high in this entry.");
  }

  if (parts.length === 0) {
    parts.push("A balanced entry. Keep an eye on the day's totals rather than judging any single meal.");
  }

  return parts.join(" ");
}

export function clampNutrient(value: string | number) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? clamp(numeric, 0, 100000) : 0;
}
