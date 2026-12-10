import { describe, expect, it } from "vitest";
import { aggregateComposite } from "../../functions/api/composite";
import { normalizeItem, parseModelJson } from "../../functions/api/parse";

const soya = {
  name: "soya chunks",
  grams: 50,
  state: "raw",
  per100g: { calories: 200, protein: 50, carbs: 20, fat: 2 }
};

const chickpeas = {
  name: "chickpeas",
  grams: 100,
  state: "raw",
  per100g: { calories: 300, protein: 20, carbs: 50, fat: 5 }
};

describe("composite dish aggregation", () => {
  it("sums the whole recipe and reports only the eaten portion", () => {
    // whole = 50/100*200 + 100/100*300 = 400 kcal
    // per 100 g of a 600 g cooked dish = 400 / 600 * 100 = 66.67
    // eaten 200 g = 66.67 * 2 = 133.33 kcal
    const result = aggregateComposite({
      name: "soya chickpea masala",
      components: [soya, chickpeas],
      totalCookedGrams: 600,
      eatenGrams: 200,
      confidence: 0.8
    });

    expect(result.grams).toBe(200);
    expect(result.per100g.calories).toBeCloseTo(66.67, 1);
    expect((result.per100g.calories * result.grams) / 100).toBeCloseTo(133.33, 1);
    expect(result.notes).toContain("2 ingredients");
  });

  it("accepts a fraction of the whole dish", () => {
    const result = aggregateComposite({
      name: "masala",
      components: [chickpeas],
      totalCookedGrams: 600,
      eatenFraction: 1 / 3,
      confidence: 0.8
    });

    expect(result.grams).toBe(200);
    expect((result.per100g.calories * result.grams) / 100).toBeCloseTo(100, 5);
  });

  it("flags an estimated cooked yield and lowers confidence", () => {
    const result = aggregateComposite({
      name: "masala",
      components: [chickpeas],
      totalCookedGrams: 600,
      eatenGrams: 200,
      confidence: 0.9,
      estimatedYield: true
    });

    expect(result.confidence).toBe(0.5);
    expect(result.notes).toContain("cooked yield estimated");
  });
});

describe("AI composite normalization", () => {
  it("turns a nested recipe into one item and ignores the dish per100g", () => {
    const item = normalizeItem({
      type: "composite",
      name: "soya chickpea masala",
      eaten_grams: 200,
      total_cooked_grams: 600,
      confidence: 0.8,
      aliases: ["chickpea masala"],
      // This top-level value is intentionally wrong; aggregation must override it.
      per100g: { calories: 999 },
      components: [soya, chickpeas]
    });

    expect(item).not.toBeNull();
    expect(item?.grams).toBe(200);
    expect(item?.unit).toBe("g");
    expect(item?.per100g.calories).toBeCloseTo(66.67, 1);
    expect(item?.aliases).toContain("chickpea masala");
    expect(item?.notes).toContain("2 ingredients");
  });

  it("estimates the cooked yield when the user does not give one", () => {
    const item = normalizeItem({
      type: "composite",
      name: "chickpea masala",
      eaten_grams: 200,
      confidence: 0.9,
      components: [soya, chickpeas]
    });

    expect(item).not.toBeNull();
    expect(item!.confidence).toBeLessThanOrEqual(0.5);
    expect(item!.notes).toContain("cooked yield estimated");
  });

  it("still normalizes a simple item", () => {
    const item = normalizeItem({
      type: "simple",
      name: "curd",
      quantity: 50,
      unit: "ml",
      grams: 50,
      per100g: { calories: 60, protein: 3, carbs: 5, fat: 3 }
    });

    expect(item).not.toBeNull();
    expect(item?.grams).toBe(50);
    expect(item?.per100g.calories).toBe(60);
  });
});

describe("flat recipe repair", () => {
  it("folds ingredients the model wrongly returned as separate foods", () => {
    const source =
      "200gms portion of chickpea masala, made from 50gms raw soya chunks and 100gms of uncooked chickpeas and 150gms of tomato and onion masala and 1tbsp of coconut oil";
    const model = JSON.stringify({
      items: [
        { name: "soya chunks", grams: 50, per100g: { calories: 200, protein: 50, carbs: 20, fat: 2 } },
        { name: "chickpeas", grams: 100, per100g: { calories: 300, protein: 20, carbs: 50, fat: 5 } },
        {
          name: "tomato and onion masala",
          grams: 150,
          per100g: { calories: 100, protein: 2, carbs: 10, fat: 5 }
        },
        { name: "coconut oil", grams: 14, per100g: { calories: 892, protein: 0, carbs: 0, fat: 99 } }
      ]
    });

    const items = parseModelJson(model, source);
    expect(items).toHaveLength(1);
    expect(items[0].name).toBe("chickpea masala");
    expect(items[0].grams).toBe(200);
  });

  it("leaves a plain list of separate foods alone", () => {
    const source = "50 ml curd, 3 eggs, 20gms green pea roasted";
    const model = JSON.stringify({
      items: [
        { name: "curd", grams: 50, per100g: { calories: 60 } },
        { name: "eggs", grams: 150, per100g: { calories: 155 } },
        { name: "green peas", grams: 20, per100g: { calories: 80 } }
      ]
    });

    expect(parseModelJson(model, source)).toHaveLength(3);
  });

  it("repairs only the recipe line in a multi-line entry", () => {
    const source =
      "200gm of soya chickpea masala made with 50gm soya chunks and 100gms chick pea, total cooked weight 600gms\n50 ml curd\n3 eggs\n20gms green pea roasted";
    const model = JSON.stringify({
      items: [
        { name: "soya chunks", grams: 50, per100g: { calories: 200, protein: 50, carbs: 20, fat: 2 } },
        { name: "chickpeas", grams: 100, per100g: { calories: 300, protein: 20, carbs: 50, fat: 5 } },
        { name: "curd", grams: 50, per100g: { calories: 60, protein: 3, carbs: 5, fat: 3 } },
        { name: "eggs", grams: 150, per100g: { calories: 155, protein: 13, carbs: 1, fat: 11 } },
        { name: "green peas", grams: 20, per100g: { calories: 80, protein: 5, carbs: 14, fat: 0 } }
      ]
    });

    const items = parseModelJson(model, source);
    expect(items).toHaveLength(4);
    expect(items[0].name).toBe("soya chickpea masala");
    expect(items[0].grams).toBe(200);
    // whole = 50/100*200 + 100/100*300 = 400 kcal; per 100 g of 600 g = 66.67
    expect(items[0].per100g.calories).toBeCloseTo(66.67, 1);
  });
});
