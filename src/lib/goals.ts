import type { ActivityLevel, BiologicalSex, GoalRate, GoalType, Goals } from "./types";
import { clamp, round } from "./utils";

export type GoalCalculatorInput = {
  age: number;
  sex: BiologicalSex;
  height_cm: number;
  weight_kg: number;
  target_weight_kg?: number | null;
  activity_level: ActivityLevel;
  goal_type: GoalType;
  rate: GoalRate;
  calorie_override?: number | null;
  protein_override?: number | null;
  carbs_override?: number | null;
  fat_override?: number | null;
};

export const ACTIVITY_LABELS: Record<ActivityLevel, { label: string; hint: string; factor: number }> = {
  sedentary: { label: "Sedentary", hint: "Desk job, little movement", factor: 1.2 },
  light: { label: "Lightly active", hint: "Walks or trains 1–2 days a week", factor: 1.375 },
  moderate: { label: "Moderately active", hint: "Trains 3–4 days a week", factor: 1.55 },
  active: { label: "Active", hint: "Trains 5–6 days a week", factor: 1.725 },
  very_active: { label: "Very active", hint: "Physical job or twice-daily training", factor: 1.9 }
};

export const RATE_LABELS: Record<GoalRate, { label: string; hint: string; delta: number }> = {
  gentle: { label: "Gentle", hint: "Slow and sustainable", delta: 250 },
  steady: { label: "Steady", hint: "A balanced pace", delta: 500 },
  driven: { label: "Driven", hint: "Faster, harder to sustain", delta: 750 }
};

export const GOAL_LABELS: Record<GoalType, string> = {
  lose: "Lose fat",
  maintain: "Maintain",
  gain: "Gain muscle"
};

export function bmr(input: Pick<GoalCalculatorInput, "age" | "sex" | "height_cm" | "weight_kg">) {
  const base = 10 * input.weight_kg + 6.25 * input.height_cm - 5 * input.age;
  if (input.sex === "male") return base + 5;
  if (input.sex === "female") return base - 161;
  return base - 78;
}

export function tdee(input: Pick<GoalCalculatorInput, "age" | "sex" | "height_cm" | "weight_kg" | "activity_level">) {
  return bmr(input) * ACTIVITY_LABELS[input.activity_level].factor;
}

export function calorieFloor(sex: BiologicalSex) {
  if (sex === "female") return 1200;
  if (sex === "male") return 1500;
  return 1350;
}

export function proteinPerKg(goalType: GoalType, activityLevel: ActivityLevel) {
  const matrix: Record<GoalType, Record<ActivityLevel, number>> = {
    lose: { sedentary: 0.9, light: 1.3, moderate: 1.6, active: 1.8, very_active: 2.0 },
    maintain: { sedentary: 1.0, light: 1.2, moderate: 1.4, active: 1.6, very_active: 1.8 },
    gain: { sedentary: 1.2, light: 1.4, moderate: 1.6, active: 1.8, very_active: 2.0 }
  };
  return matrix[goalType][activityLevel];
}

export function macrosFor(calories: number, weightKg: number, goalType: GoalType, activityLevel: ActivityLevel = "moderate") {
  const protein = Math.round(clamp(proteinPerKg(goalType, activityLevel) * weightKg, 50, 220));
  const fat = Math.round(clamp((calories * 0.25) / 9, weightKg * 0.6, 140));
  const remaining = Math.max(0, calories - protein * 4 - fat * 9);
  const carbs = Math.round(remaining / 4);
  const fiber = Math.round((calories / 1000) * 14);
  const sugar = Math.round((calories * 0.1) / 4);
  return { protein_g: protein, fat_g: fat, carbs_g: carbs, fiber_g: fiber, sugar_g: sugar, sodium_mg: 2300 };
}

export function calculateGoals(input: GoalCalculatorInput) {
  const maintenance = tdee(input);
  const delta = RATE_LABELS[input.rate].delta;
  let calories =
    input.goal_type === "lose" ? maintenance - delta : input.goal_type === "gain" ? maintenance + delta : maintenance;
  calories = Math.max(calorieFloor(input.sex), calories);
  if (input.calorie_override && input.calorie_override > 0) calories = input.calorie_override;
  calories = Math.round(calories / 10) * 10;
  const macros = macrosFor(calories, input.weight_kg, input.goal_type, input.activity_level);
  return {
    calories,
    maintenance_calories: Math.round(maintenance / 10) * 10,
    ...macros,
    protein_g: input.protein_override && input.protein_override > 0 ? Math.round(input.protein_override) : macros.protein_g,
    carbs_g: input.carbs_override != null && input.carbs_override >= 0 ? Math.round(input.carbs_override) : macros.carbs_g,
    fat_g: input.fat_override != null && input.fat_override >= 0 ? Math.round(input.fat_override) : macros.fat_g
  };
}

export function validateGoalInput(input: GoalCalculatorInput): string | null {
  if (!Number.isFinite(input.age) || input.age < 13 || input.age > 100) {
    return "Age must be between 13 and 100.";
  }
  if (!Number.isFinite(input.height_cm) || input.height_cm < 80 || input.height_cm > 260) {
    return "Height must be between 80 and 260 cm.";
  }
  if (!Number.isFinite(input.weight_kg) || input.weight_kg < 25 || input.weight_kg > 400) {
    return "Weight must be between 25 and 400 kg.";
  }
  if (input.target_weight_kg != null && (!Number.isFinite(input.target_weight_kg) || input.target_weight_kg < 25 || input.target_weight_kg > 400)) {
    return "Target weight must be between 25 and 400 kg.";
  }
  if (input.calorie_override != null && (!Number.isFinite(input.calorie_override) || input.calorie_override < 800 || input.calorie_override > 8000)) {
    return "Calorie target must be between 800 and 8,000 kcal.";
  }
  if (input.protein_override != null && (!Number.isFinite(input.protein_override) || input.protein_override < 20 || input.protein_override > 400)) {
    return "Protein target must be between 20 and 400 g.";
  }
  if (input.carbs_override != null && (!Number.isFinite(input.carbs_override) || input.carbs_override < 0 || input.carbs_override > 800)) {
    return "Carb target must be between 0 and 800 g.";
  }
  if (input.fat_override != null && (!Number.isFinite(input.fat_override) || input.fat_override < 0 || input.fat_override > 300)) {
    return "Fat target must be between 0 and 300 g.";
  }
  return null;
}

export function goalsFromCalculator(input: GoalCalculatorInput): Goals {
  const plan = calculateGoals(input);
  return {
    user_id: "",
    calories: plan.calories,
    protein_g: plan.protein_g,
    carbs_g: plan.carbs_g,
    fat_g: plan.fat_g,
    fiber_g: plan.fiber_g,
    sugar_g: plan.sugar_g,
    sodium_mg: plan.sodium_mg,
    goal_type: input.goal_type,
    rate: input.rate,
    age: input.age,
    sex: input.sex,
    height_cm: input.height_cm,
    weight_kg: input.weight_kg,
    target_weight_kg: input.target_weight_kg ?? null,
    activity_level: input.activity_level,
    updated_at: new Date().toISOString()
  };
}

export function defaultGoalInput(weightKg = 70, heightCm = 170, age = 28, sex: BiologicalSex = "male"): GoalCalculatorInput {
  return {
    age,
    sex,
    height_cm: heightCm,
    weight_kg: weightKg,
    target_weight_kg: null,
    activity_level: "light",
    goal_type: "maintain",
    rate: "steady",
    calorie_override: null,
    protein_override: null,
    carbs_override: null,
    fat_override: null
  };
}

export function goalRange(goals: Pick<Goals, "calories">) {
  return {
    low: Math.round(goals.calories * 0.9),
    high: Math.round(goals.calories * 1.1)
  };
}

export function dailyReview(args: {
  calories: number;
  exercise: number;
  goal: number;
  protein: number;
  proteinGoal: number;
  fiber: number;
  fiberGoal: number;
}) {
  const remaining = args.goal - args.calories + args.exercise;
  const lines: string[] = [];
  if (Math.abs(remaining) <= args.goal * 0.05) {
    lines.push("You landed right around your calorie goal.");
  } else if (remaining > 0) {
    lines.push(`You came in ${Math.round(remaining)} calories under your calorie goal.`);
  } else {
    lines.push(`You went ${Math.abs(Math.round(remaining))} calories over your calorie goal.`);
  }
  if (args.protein >= args.proteinGoal) {
    lines.push("Protein target hit.");
  } else if (args.protein >= args.proteinGoal * 0.8) {
    lines.push(`${Math.round(args.proteinGoal - args.protein)} g more protein would close the gap.`);
  } else {
    lines.push("Protein is the biggest gap today.");
  }
  if (args.fiber < args.fiberGoal * 0.6) {
    lines.push("Add a fruit, dal or vegetable to lift fibre.");
  }
  return lines;
}

export function projections(calories: number, maintenance: number) {
  const delta = calories - maintenance;
  const weeklyKg = (delta * 7) / 7700;
  return {
    weeklyKg: round(weeklyKg, 2),
    label:
      Math.abs(delta) < 50
        ? "roughly maintenance"
        : `${round(Math.abs(weeklyKg), 2)} kg ${delta < 0 ? "down" : "up"} per week`
  };
}
