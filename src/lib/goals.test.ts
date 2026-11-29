import { describe, expect, it } from "vitest";
import { calculateGoals, goalsFromCalculator, macrosFor, proteinPerKg, validateGoalInput } from "./goals";

describe("goal calculator", () => {
  it("uses Mifflin-St Jeor and the activity multiplier", () => {
    const plan = calculateGoals({
      age: 28,
      sex: "male",
      height_cm: 170,
      weight_kg: 70,
      activity_level: "light",
      goal_type: "maintain",
      rate: "steady"
    });
    expect(plan.maintenance_calories).toBe(2240);
    expect(plan.calories).toBe(2240);
  });

  it("subtracts the selected pace for a loss goal", () => {
    const plan = calculateGoals({
      age: 28,
      sex: "female",
      height_cm: 160,
      weight_kg: 60,
      activity_level: "moderate",
      goal_type: "lose",
      rate: "gentle"
    });
    expect(plan.calories).toBeLessThan(plan.maintenance_calories);
  });

  it("respects a manual calorie override but still builds macros", () => {
    const plan = calculateGoals({
      age: 30,
      sex: "male",
      height_cm: 175,
      weight_kg: 75,
      activity_level: "active",
      goal_type: "gain",
      rate: "driven",
      calorie_override: 2600
    });
    expect(plan.calories).toBe(2600);
    expect(plan.protein_g).toBeGreaterThan(100);
    expect(plan.carbs_g).toBeGreaterThan(0);
  });

  it("applies editable macro targets", () => {
    const plan = calculateGoals({
      age: 30,
      sex: "male",
      height_cm: 175,
      weight_kg: 75,
      activity_level: "active",
      goal_type: "maintain",
      rate: "steady",
      protein_override: 150,
      carbs_override: 180,
      fat_override: 60
    });
    expect(plan.protein_g).toBe(150);
    expect(plan.carbs_g).toBe(180);
    expect(plan.fat_g).toBe(60);
  });

  it("creates a complete goals row", () => {
    const goals = goalsFromCalculator({
      age: 25,
      sex: "other",
      height_cm: 168,
      weight_kg: 64,
      activity_level: "light",
      goal_type: "maintain",
      rate: "steady"
    });
    expect(goals.calories).toBeGreaterThan(1200);
    expect(goals.fiber_g).toBeGreaterThan(20);
    expect(goals.sodium_mg).toBe(2300);
  });
});

describe("validateGoalInput", () => {
  it("rejects empty numeric fields and out-of-range stats", () => {
    const base = {
      age: 28,
      sex: "male" as const,
      height_cm: 170,
      weight_kg: 70,
      activity_level: "light" as const,
      goal_type: "maintain" as const,
      rate: "steady" as const
    };
    expect(validateGoalInput(base)).toBeNull();
    expect(validateGoalInput({ ...base, weight_kg: 0 })).toMatch(/Weight/);
    expect(validateGoalInput({ ...base, age: 0 })).toMatch(/Age/);
    expect(validateGoalInput({ ...base, calorie_override: 500 })).toMatch(/Calorie/);
    expect(validateGoalInput({ ...base, protein_override: 5 })).toMatch(/Protein/);
    expect(validateGoalInput({ ...base, carbs_override: -1 })).toMatch(/Carb/);
    expect(validateGoalInput({ ...base, fat_override: 500 })).toMatch(/Fat/);
  });
});

describe("macrosFor", () => {
  it("keeps protein in a sensible range", () => {
    const macros = macrosFor(2000, 70, "lose");
    expect(macros.protein_g).toBeGreaterThanOrEqual(50);
    expect(macros.protein_g).toBeLessThanOrEqual(220);
    expect(macros.fat_g).toBeGreaterThan(0);
  });

  it("scales protein by goal and activity", () => {
    expect(proteinPerKg("lose", "sedentary")).toBe(0.9);
    expect(proteinPerKg("lose", "light")).toBe(1.3);
    expect(proteinPerKg("lose", "moderate")).toBe(1.6);
    expect(proteinPerKg("maintain", "moderate")).toBe(1.4);
    expect(proteinPerKg("gain", "very_active")).toBe(2.0);
    expect(macrosFor(2000, 70, "lose", "sedentary").protein_g).toBeLessThan(
      macrosFor(2000, 70, "lose", "moderate").protein_g
    );
  });
});
