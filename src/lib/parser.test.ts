import { describe, expect, it } from "vitest";
import { isRecipeSegment, localFallbackItem, normalizeAiItem, parseFragment, splitMealInput, splitTopLevelSegments, totalsForItems } from "./parser";
import { EMPTY_NUTRIENTS } from "./types";

describe("meal text parser", () => {
  it("reads a count without a unit", () => {
    expect(parseFragment("2 eggs")).toMatchObject({ quantity: 2, name: "eggs", unit: null });
  });

  it("reads grams", () => {
    expect(parseFragment("100g paneer")).toMatchObject({ quantity: 100, unit: "g", name: "paneer" });
  });

  it("reads a scoop", () => {
    expect(parseFragment("1 scoop whey protein")).toMatchObject({ quantity: 1, unit: "scoop", name: "whey protein" });
  });

  it("splits mixed separators", () => {
    expect(splitMealInput("2 eggs and 3 chapatis\n100g paneer, 1 scoop whey")).toHaveLength(4);
  });

  it("splits items that only have a quantity separator", () => {
    expect(splitMealInput("2 eggs 3 chappatis")).toEqual(["2 eggs", "3 chappatis"]);
  });

  it("splits the screenshot meal into three ingredients", () => {
    expect(splitMealInput("5 whole eggs and 3 egg whites and 3 chapatis")).toEqual([
      "5 whole eggs",
      "3 egg whites",
      "3 chapatis"
    ]);
  });

  it("keeps a fallback portion instead of resetting to 100 g", () => {
    const item = localFallbackItem("3 chapatis");
    expect(item.quantity).toBe(3);
    expect(item.unit).toBe("piece");
    expect(item.grams).toBe(180);
  });

  it("treats a dish with a stated recipe as one composite, not a food list", () => {
    expect(
      isRecipeSegment(
        "200gms portion of chickpea masala, made from 50gms raw soya chunks and 100gms of uncooked chickpeas"
      )
    ).toBe(true);
    expect(
      isRecipeSegment("200g soya chickpea masala made with 50g soya chunks and 100g chickpeas, total cooked weight 600g")
    ).toBe(true);
  });

  it("does not treat a plain multi-food list as a recipe", () => {
    expect(isRecipeSegment("2 eggs and 3 chapatis")).toBe(false);
  });

  it("splits top-level foods on new lines and semicolons", () => {
    expect(
      splitTopLevelSegments("200g masala made with 50g soya\n50 ml curd; 3 eggs\n20g green peas")
    ).toEqual(["200g masala made with 50g soya", "50 ml curd", "3 eggs", "20g green peas"]);
  });
});

describe("AI item normalization", () => {
  it("accepts per-100g values and keeps grams", () => {
    const item = normalizeAiItem({
      name: "Boiled egg",
      quantity: 2,
      unit: "egg",
      grams: 100,
      per100g: { calories: 155, carbs: 1.1, protein: 13, fat: 11 },
      unit_grams: { egg: 50 },
      aliases: ["eggs"],
      confidence: 0.9
    });
    expect(item).not.toBeNull();
    expect(item?.grams).toBe(100);
    expect(item?.per100g.calories).toBe(155);
    expect(item?.unit_grams?.egg).toBe(50);
  });

  it("rejects an item without calories", () => {
    expect(normalizeAiItem({ name: "Mystery", grams: 100 })).toBeNull();
  });

  it("totals per-100g values by portion", () => {
    const item = normalizeAiItem({
      name: "Paneer",
      grams: 200,
      per100g: { calories: 100, carbs: 2, protein: 10, fat: 6 }
    });
    expect(item).not.toBeNull();
    const totals = totalsForItems([item!]);
    expect(totals.calories).toBe(200);
    expect(totals.protein).toBe(20);
  });

  it("has a valid empty nutrient object", () => {
    expect(EMPTY_NUTRIENTS.calories).toBe(0);
  });
});
