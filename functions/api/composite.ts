export const NUTRIENT_KEYS = [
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
] as const;

export type NutrientMap = Record<string, number>;

export type CompositeComponent = {
  name: string;
  grams: number;
  state?: string | null;
  per100g: NutrientMap;
};

export type CompositeInput = {
  name: string;
  components: CompositeComponent[];
  /** Cooked weight of the whole dish, not the eaten portion. */
  totalCookedGrams: number;
  /** The portion the user actually ate. */
  eatenGrams?: number;
  /** Alternative to eatenGrams, e.g. "I ate 1/3 of the dish". */
  eatenFraction?: number;
  confidence: number;
  aliases?: string[];
  /** True when totalCookedGrams was guessed rather than stated. */
  estimatedYield?: boolean;
};

export type AggregatedComposite = {
  name: string;
  grams: number;
  per100g: NutrientMap;
  confidence: number;
  notes: string;
  aliases: string[];
};

function round2(value: number) {
  return Math.round(value * 100) / 100;
}

function round1(value: number) {
  return Math.round(value * 10) / 10;
}

/**
 * Turn a dish's ingredient list into one loggable item.
 *
 * The whole recipe is summed from its components, converted to per-100g of the
 * *cooked* dish, then reported at the eaten portion. This keeps the arithmetic
 * out of the language model: the model only identifies ingredients, the math
 * happens here.
 */
export function aggregateComposite(input: CompositeInput): AggregatedComposite {
  const totalCooked = Math.max(1, input.totalCookedGrams);
  const requestedFraction =
    input.eatenFraction && input.eatenFraction > 0 ? Math.min(1, input.eatenFraction) : 1;
  const eaten =
    input.eatenGrams && input.eatenGrams > 0 ? input.eatenGrams : totalCooked * requestedFraction;

  const whole: NutrientMap = {};
  for (const key of NUTRIENT_KEYS) whole[key] = 0;
  for (const component of input.components) {
    const factor = Math.max(0, component.grams) / 100;
    for (const key of NUTRIENT_KEYS) {
      whole[key] += (component.per100g[key] ?? 0) * factor;
    }
  }

  const per100g: NutrientMap = {};
  for (const key of NUTRIENT_KEYS) {
    per100g[key] = round2((whole[key] / totalCooked) * 100);
  }

  const grams = round1(Math.min(eaten, totalCooked));
  const confidence = input.estimatedYield ? Math.min(input.confidence, 0.5) : input.confidence;
  const notes = [
    `${input.components.length} ingredient${input.components.length === 1 ? "" : "s"}`,
    `${grams} g of ${round1(totalCooked)} g cooked`,
    input.estimatedYield ? "cooked yield estimated" : null
  ]
    .filter(Boolean)
    .join(" · ");

  return {
    name: input.name,
    grams,
    per100g,
    confidence,
    notes,
    aliases: input.aliases ?? []
  };
}
