import type {
  AdminUser,
  AiUsage,
  BarcodeProduct,
  DailySummary,
  DashboardData,
  ExerciseLog,
  Food,
  FoodDraft,
  Goals,
  LeaderboardRow,
  LogEntry,
  LogItem,
  ParseItem,
  Profile,
  SavedMeal,
  SaveLogItem,
  SaveLogPayload,
  WaterLog,
  WeightLog
} from "./types";
import { EMPTY_NUTRIENTS, type Nutrients } from "./types";
import { normalizeNutrients, scaleNutrients, sumNutrients } from "./nutrients";
import { addDaysKey, trackerDateKey } from "./date";
import { foodQueryVariants, itemFromFood, localFallbackItem, parseFragment, splitMealInput } from "./parser";
import { formatNumber, normalizeText, round, titleCase } from "./utils";

const KEY = "tracker.demo.v3";

type SeedFood = Food & { aliases: string[] };

type DemoState = {
  profile: Profile;
  goals: Goals;
  foods: Food[];
  aliases: Record<string, string>;
  entries: LogEntry[];
  meals: SavedMeal[];
  water: Record<string, number>;
  weights: WeightLog[];
  exercises: ExerciseLog[];
  aiUsage: Record<string, number>;
};

function nutrients(partial: Partial<Nutrients>): Nutrients {
  return normalizeNutrients(partial);
}

function makeFood(
  id: string,
  name: string,
  servingName: string,
  servingGrams: number,
  defaultUnit: string,
  unitGrams: Record<string, number>,
  per100g: Partial<Nutrients>,
  aliases: string[]
): SeedFood {
  return {
    id,
    owner_id: null,
    name,
    brand: null,
    barcode: null,
    aliases,
    serving_name: servingName,
    serving_grams: servingGrams,
    default_unit: defaultUnit,
    unit_grams: unitGrams,
    per100g: nutrients(per100g),
    source: "seed",
    confidence: 0.9,
    is_public: true,
    is_verified: true,
    created_at: new Date().toISOString()
  };
}

function seedFoods(): SeedFood[] {
  const foods: SeedFood[] = [
    makeFood("df-egg", "Eggs, whole, cooked", "egg", 50, "egg", { egg: 50, piece: 50 }, { calories: 144, carbs: 1, protein: 12, fat: 9, sugar: 1, saturated_fat: 3.1, cholesterol_mg: 373, sodium_mg: 124 }, ["egg", "eggs", "whole egg", "whole eggs", "boiled egg", "boiled eggs"]),
    makeFood("df-egg-white", "Egg whites, cooked", "egg white", 33, "egg", { egg: 33, piece: 33, serving: 33 }, { calories: 52, carbs: 0.7, protein: 10.9, fat: 0.2, sugar: 0.7, sodium_mg: 166 }, ["egg white", "egg whites", "white", "whites", "boiled egg white", "boiled egg whites"]),
    makeFood("df-chapati", "Chapati, whole wheat", "piece", 60, "piece", { piece: 60, roti: 60 }, { calories: 200, carbs: 34, protein: 10, fat: 5.9, fiber: 6, sugar: 2, sodium_mg: 400 }, ["chapati", "chapatis", "chappati", "chappatis", "roti", "rotis", "phulka"]),
    makeFood("df-paneer", "Paneer, full fat", "100 g", 100, "g", {}, { calories: 265, carbs: 3.4, protein: 18, fat: 20, sugar: 3.4, saturated_fat: 12, sodium_mg: 22 }, ["paneer"]),
    makeFood("df-paneer-hp", "Paneer, high protein", "100 g", 100, "g", {}, { calories: 180, carbs: 5, protein: 25, fat: 7, sugar: 3, saturated_fat: 4, sodium_mg: 30 }, ["high protein paneer", "low fat paneer"]),
    makeFood("df-whey", "Whey protein powder", "scoop", 30, "scoop", { scoop: 30, serving: 30 }, { calories: 500, carbs: 10, protein: 80, fat: 5, sugar: 4, sodium_mg: 300 }, ["whey", "protein powder", "protein shake"]),
    makeFood("df-atta", "Whole wheat flour", "100 g", 100, "g", {}, { calories: 340, carbs: 72, protein: 12, fat: 2, fiber: 12, sugar: 1, sodium_mg: 2 }, ["atta", "wheat flour"]),
    makeFood("df-rice", "Rice, cooked white", "100 g", 100, "g", {}, { calories: 130, carbs: 28, protein: 2.7, fat: 0.3, fiber: 0.4, sugar: 0.1, sodium_mg: 1 }, ["rice", "chawal"]),
    makeFood("df-dal", "Toor dal, cooked", "100 g", 100, "g", {}, { calories: 116, carbs: 20, protein: 7, fat: 0.4, fiber: 5, sugar: 1, sodium_mg: 5 }, ["dal", "daal", "toor dal"]),
    makeFood("df-chicken", "Chicken breast, cooked", "100 g", 100, "g", {}, { calories: 165, carbs: 0, protein: 31, fat: 3.6, saturated_fat: 1, cholesterol_mg: 85, sodium_mg: 74 }, ["chicken", "chicken breast"]),
    makeFood("df-curd", "Curd, plain", "100 g", 100, "g", {}, { calories: 61, carbs: 4.7, protein: 3.5, fat: 3.3, sugar: 4.7, saturated_fat: 2.1, sodium_mg: 46 }, ["curd", "yogurt", "dahi"]),
    makeFood("df-milk", "Milk, whole", "cup", 240, "cup", { cup: 240, ml: 1 }, { calories: 61, carbs: 4.8, protein: 3.2, fat: 3.3, sugar: 4.8, saturated_fat: 1.9, sodium_mg: 43 }, ["milk", "doodh"]),
    makeFood("df-banana", "Banana", "banana", 118, "piece", { piece: 118, banana: 118 }, { calories: 89, carbs: 22.8, protein: 1.1, fat: 0.3, fiber: 2.6, sugar: 12.2, sodium_mg: 1 }, ["banana", "kela"]),
    makeFood("df-apple", "Apple", "apple", 182, "piece", { piece: 182, apple: 182 }, { calories: 52, carbs: 13.8, protein: 0.3, fat: 0.2, fiber: 2.4, sugar: 10.4, sodium_mg: 1 }, ["apple", "seb"]),
    makeFood("df-oats", "Oats, dry", "100 g", 100, "g", { cup: 80 }, { calories: 389, carbs: 66, protein: 16.9, fat: 6.9, fiber: 10.6, sugar: 1, sodium_mg: 2 }, ["oats", "oatmeal"]),
    makeFood("df-bread", "Bread, whole wheat", "slice", 30, "slice", { slice: 30 }, { calories: 247, carbs: 41, protein: 13, fat: 3.4, fiber: 6, sugar: 6, sodium_mg: 450 }, ["bread"]),
    makeFood("df-ghee", "Ghee", "tbsp", 15, "tbsp", { tbsp: 15, tsp: 5 }, { calories: 900, carbs: 0, protein: 0, fat: 100, saturated_fat: 62, cholesterol_mg: 256, sodium_mg: 2 }, ["ghee"]),
    makeFood("df-almond", "Almonds", "piece", 1.2, "piece", { piece: 1.2, tbsp: 9 }, { calories: 579, carbs: 21.6, protein: 21.2, fat: 49.9, fiber: 12.5, sugar: 4.4, sodium_mg: 1 }, ["almond", "almonds", "badam"]),
    makeFood("df-pb", "Peanut butter", "tbsp", 16, "tbsp", { tbsp: 16 }, { calories: 588, carbs: 20, protein: 25, fat: 50, fiber: 6, sugar: 9, sodium_mg: 17 }, ["peanut butter", "pb"]),
    makeFood("df-idli", "Idli", "piece", 40, "piece", { piece: 40 }, { calories: 130, carbs: 26, protein: 4, fat: 0.5, fiber: 1, sugar: 0.5, sodium_mg: 190 }, ["idli", "idly"]),
    makeFood("df-dosa", "Dosa, plain", "piece", 80, "piece", { piece: 80 }, { calories: 168, carbs: 28, protein: 4, fat: 5, fiber: 1, sugar: 0.5, sodium_mg: 210 }, ["dosa", "dosai"]),
    makeFood("df-coffee", "Coffee with milk, no sugar", "cup", 240, "cup", { cup: 240, ml: 1 }, { calories: 30, carbs: 3, protein: 1.5, fat: 1.5, sugar: 3, sodium_mg: 30 }, ["coffee"]),
    makeFood("df-tea", "Tea with milk, no sugar", "cup", 240, "cup", { cup: 240, ml: 1 }, { calories: 35, carbs: 4, protein: 1.5, fat: 1.5, sugar: 4, sodium_mg: 25 }, ["tea", "chai"]),
    makeFood("df-paneer-tikka", "Paneer tikka", "piece", 35, "piece", { piece: 35 }, { calories: 230, carbs: 6, protein: 18, fat: 15, fiber: 1, sugar: 2, sodium_mg: 420 }, ["paneer tikka"]),
    makeFood("df-soya", "Soya chunks, dry", "100 g", 100, "g", {}, { calories: 336, carbs: 30, protein: 52, fat: 0.5, fiber: 13, sugar: 5, sodium_mg: 20 }, ["soya chunks", "soya"]),
    makeFood("df-tofu", "Tofu, firm", "100 g", 100, "g", {}, { calories: 144, carbs: 2.8, protein: 17.3, fat: 8.7, fiber: 2.3, sugar: 0.6, sodium_mg: 14 }, ["tofu"])
  ];
  const whey = foods.find((food) => food.id === "df-whey");
  if (whey) whey.barcode = "8900000000012";
  return foods;
}

function makeItem(
  entryId: string,
  food: Food,
  quantity: number,
  unit: string,
  grams: number,
  index: number
): LogItem {
  const scaled = scaleNutrients(food.per100g, grams);
  return {
    id: crypto.randomUUID(),
    log_entry_id: entryId,
    food_id: food.id,
    name: food.name,
    quantity,
    unit,
    grams,
    state: null,
    calories: scaled.calories,
    carbs: scaled.carbs,
    protein: scaled.protein,
    fat: scaled.fat,
    fiber: scaled.fiber,
    sugar: scaled.sugar,
    sodium_mg: scaled.sodium_mg,
    nutrients: scaled,
    sort_order: index
  };
}

function seedEntries(foods: Food[], date: string): LogEntry[] {
  const byId = (id: string) => foods.find((food) => food.id === id)!;
  const raw = "2 eggs 3 chappatis / 100gm high protein paneer with 25 gm protein / protein shake with 30 gm protein / 50gm wheat with 6 gm protein";
  const id = "demo-entry-today";
  const items = [
    makeItem(id, byId("df-egg"), 2, "egg", 100, 1),
    makeItem(id, byId("df-chapati"), 3, "piece", 180, 2),
    makeItem(id, byId("df-paneer-hp"), 100, "g", 100, 3),
    makeItem(id, byId("df-whey"), 1, "scoop", 30, 4),
    makeItem(id, byId("df-atta"), 50, "g", 50, 5)
  ];
  const now = new Date();
  const loggedAt = new Date(now);
  loggedAt.setHours(6, 10, 0, 0);
  return [
    {
      id,
      user_id: "demo-user",
      logged_at: loggedAt.toISOString(),
      local_date: date,
      entry_type: "food",
      raw_input: raw,
      notes: null,
      source: "ai",
      created_at: loggedAt.toISOString(),
      items
    }
  ];
}

function seedSummaryEntry(date: string, calories: number, protein: number): LogEntry {
  const id = crypto.randomUUID();
  const grams = 100;
  const per100 = {
    calories,
    carbs: Math.max(10, (calories * 0.45) / 4),
    protein,
    fat: Math.max(2, (calories * 0.25) / 9),
    fiber: 5,
    sugar: 4,
    sodium_mg: 300
  };
  const food = makeFood(
    `df-summary-${date}`,
    "Mixed day",
    "100 g",
    100,
    "g",
    {},
    per100,
    ["mixed day"]
  );
  const item = makeItem(id, food, 1, "serving", grams, 1);
  const loggedAt = new Date(`${date}T13:00:00`);
  return {
    id,
    user_id: "demo-user",
    logged_at: loggedAt.toISOString(),
    local_date: date,
    entry_type: "food",
    raw_input: "A day of meals",
    notes: null,
    source: "manual",
    created_at: loggedAt.toISOString(),
    items: [item]
  };
}

function seedState(): DemoState {
  const foods = seedFoods();
  const aliases: Record<string, string> = {};
  for (const food of foods) {
    aliases[normalizeText(food.name)] = food.id;
    for (const alias of food.aliases) aliases[normalizeText(alias)] = food.id;
  }
  const extras: [string, string][] = [
    ["egg", "df-egg"], ["eggs", "df-egg"], ["whole egg", "df-egg"], ["whole eggs", "df-egg"], ["boiled egg", "df-egg"], ["boiled eggs", "df-egg"],
    ["egg white", "df-egg-white"], ["egg whites", "df-egg-white"], ["whites", "df-egg-white"],
    ["chapati", "df-chapati"], ["chapatis", "df-chapati"], ["chappati", "df-chapati"], ["chappatis", "df-chapati"], ["roti", "df-chapati"],
    ["paneer", "df-paneer"], ["high protein paneer", "df-paneer-hp"],
    ["whey", "df-whey"], ["protein powder", "df-whey"], ["protein shake", "df-whey"],
    ["atta", "df-atta"], ["wheat flour", "df-atta"], ["rice", "df-rice"], ["dal", "df-dal"],
    ["chicken", "df-chicken"], ["curd", "df-curd"], ["yogurt", "df-curd"], ["milk", "df-milk"],
    ["banana", "df-banana"], ["apple", "df-apple"], ["oats", "df-oats"], ["bread", "df-bread"],
    ["ghee", "df-ghee"], ["almond", "df-almond"], ["almonds", "df-almond"], ["peanut butter", "df-pb"],
    ["idli", "df-idli"], ["dosa", "df-dosa"], ["coffee", "df-coffee"], ["tea", "df-tea"],
    ["chai", "df-tea"], ["paneer tikka", "df-paneer-tikka"], ["soya chunks", "df-soya"], ["tofu", "df-tofu"]
  ];
  for (const [alias, id] of extras) aliases[normalizeText(alias)] = id;

  const today = trackerDateKey(new Date(), "Asia/Kolkata", 6);
  const entries = seedEntries(foods, today);
  const offsets = [-1, -2, -3, -5, -6];
  const calorieOffsets = [184, -490, 279, 42, 768];
  offsets.forEach((offset, index) => {
    const date = addDaysKey(today, offset);
    const calories = Math.max(500, 1552 - calorieOffsets[index]);
    entries.push(seedSummaryEntry(date, calories, 75 + index * 6));
  });

  const weights: WeightLog[] = [];
  for (let index = 6; index >= 0; index -= 1) {
    const date = addDaysKey(today, -index);
    weights.push({
      id: crypto.randomUUID(),
      user_id: "demo-user",
      local_date: date,
      weight_kg: round(74.8 - (6 - index) * 0.12, 1),
      created_at: new Date(`${date}T07:00:00`).toISOString()
    });
  }

  return {
    profile: {
      id: "demo-user",
      email: "demo@tracker.local",
      display_name: "Demo",
      role: "admin",
      timezone: "Asia/Kolkata",
      day_start_hour: 6,
      units: "metric",
      theme: "system",
      water_goal_ml: 2000,
      water_cup_ml: 250,
      leaderboard_opt_in: true,
      onboarding_complete: true,
      created_at: new Date().toISOString()
    },
    goals: {
      user_id: "demo-user",
      calories: 1552,
      protein_g: 97,
      carbs_g: 194,
      fat_g: 44,
      fiber_g: 28,
      sugar_g: 49,
      sodium_mg: 2300,
      goal_type: "lose",
      rate: "steady",
      age: 28,
      sex: "male",
      height_cm: 175,
      weight_kg: 74.8,
      target_weight_kg: 70,
      activity_level: "light",
      updated_at: new Date().toISOString()
    },
    foods,
    aliases,
    entries,
    meals: [],
    water: {},
    weights,
    exercises: [],
    aiUsage: {}
  };
}

let memoryState: DemoState | null = null;

function loadState(): DemoState {
  if (memoryState) return memoryState;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      memoryState = JSON.parse(raw) as DemoState;
      return memoryState;
    }
  } catch {
    // Fall through to a clean demo.
  }
  memoryState = seedState();
  persistState();
  return memoryState;
}

function persistState() {
  if (!memoryState) return;
  localStorage.setItem(KEY, JSON.stringify(memoryState));
}

function matchFood(query: string) {
  const state = loadState();
  const variants = foodQueryVariants(query);

  for (const variant of variants) {
    const exactId = state.aliases[variant];
    if (exactId) return state.foods.find((food) => food.id === exactId) ?? null;
    const direct = state.foods.find((food) => normalizeText(food.name) === variant);
    if (direct) return direct;
  }

  let best: { food: Food; score: number } | null = null;
  for (const food of state.foods) {
    const names = [
      normalizeText(food.name),
      ...Object.keys(state.aliases).filter((alias) => state.aliases[alias] === food.id)
    ];
    for (const variant of variants) {
      for (const name of names) {
        let score = 0;
        if (name === variant) score = 100;
        else if (name.startsWith(variant) || variant.startsWith(name)) score = 70;
        else if (name.includes(variant) || variant.includes(name)) score = 40;
        if (score > (best?.score ?? 0)) best = { food, score };
      }
    }
  }
  return best && best.score >= 40 ? best.food : null;
}

function demoNowKey() {
  const state = loadState();
  return trackerDateKey(new Date(), state.profile.timezone, state.profile.day_start_hour);
}

export function demoGetProfile(): Profile {
  return loadState().profile;
}

export function demoUpdateProfile(patch: Partial<Profile>): Profile {
  const state = loadState();
  state.profile = { ...state.profile, ...patch, id: state.profile.id, email: state.profile.email, role: state.profile.role };
  persistState();
  return state.profile;
}

export function demoGetGoals(): Goals {
  return loadState().goals;
}

export function demoSaveGoals(goals: Goals): Goals {
  const state = loadState();
  state.goals = { ...goals, user_id: state.profile.id, updated_at: new Date().toISOString() };
  state.profile.onboarding_complete = true;
  persistState();
  return state.goals;
}

export function demoGetDashboard(date: string): DashboardData {
  const state = loadState();
  const entries = state.entries
    .filter((entry) => entry.local_date === date)
    .sort((a, b) => a.logged_at.localeCompare(b.logged_at));
  const exercise = state.exercises.filter((row) => row.local_date === date);
  const weight =
    state.weights
      .filter((row) => row.local_date <= date)
      .sort((a, b) => b.local_date.localeCompare(a.local_date))[0] ?? null;
  const totals = sumNutrients(entries.flatMap((entry) => entry.items.map((item) => item.nutrients)));
  return {
    date,
    entries,
    exercise,
    water_ml: state.water[date] ?? 0,
    weight,
    totals: {
      calories: round(totals.calories, 1),
      carbs: round(totals.carbs, 1),
      protein: round(totals.protein, 1),
      fat: round(totals.fat, 1),
      fiber: round(totals.fiber, 1),
      sugar: round(totals.sugar, 1),
      sodium_mg: round(totals.sodium_mg, 1)
    },
    exercise_calories: exercise.reduce((sum, row) => sum + row.calories_burned, 0)
  };
}

export function demoParseText(text: string): ParseItem[] {
  const state = loadState();
  const fragments = splitMealInput(text);
  const items: ParseItem[] = [];
  for (const fragment of fragments.length ? fragments : [text]) {
    const parsed = parseFragment(fragment);
    const food = matchFood(parsed.name);
    if (food) {
      const item = itemFromFood(food, parsed.quantity, parsed.unit);
      if (item) {
        items.push(item);
        continue;
      }
    }
    items.push(localFallbackItem(fragment));
  }
  const today = demoNowKey();
  state.aiUsage[today] = (state.aiUsage[today] ?? 0) + 1;
  persistState();
  return items;
}

export function demoSaveLog(payload: SaveLogPayload): string {
  const state = loadState();
  const entryId = crypto.randomUUID();
  const items: LogItem[] = payload.items.map((item, index) => {
    let food = item.food_id ? state.foods.find((row) => row.id === item.food_id) : null;
    if (!food) {
      const per100g = normalizeNutrients(item.per100g);
      food = {
        id: crypto.randomUUID(),
        owner_id: state.profile.id,
        name: item.name,
        brand: item.brand ?? null,
        barcode: null,
        serving_name: item.default_unit ?? item.unit,
        serving_grams: item.grams,
        default_unit: item.default_unit ?? item.unit,
        unit_grams: item.unit_grams ?? {},
        per100g,
        source: "manual",
        confidence: item.confidence ?? 0.7,
        is_public: false,
        is_verified: false,
        created_at: new Date().toISOString()
      };
      state.foods.push(food);
    }
    state.aliases[normalizeText(item.name)] = food.id;
    for (const alias of item.aliases ?? []) state.aliases[normalizeText(alias)] = food.id;
    const scaled = scaleNutrients(food.per100g, item.grams);
    return {
      id: crypto.randomUUID(),
      log_entry_id: entryId,
      food_id: food.id,
      name: food.name,
      quantity: item.quantity,
      unit: item.unit,
      grams: item.grams,
      state: item.state ?? null,
      calories: scaled.calories,
      carbs: scaled.carbs,
      protein: scaled.protein,
      fat: scaled.fat,
      fiber: scaled.fiber,
      sugar: scaled.sugar,
      sodium_mg: scaled.sodium_mg,
      nutrients: scaled,
      sort_order: index + 1
    };
  });

  state.entries.push({
    id: entryId,
    user_id: state.profile.id,
    logged_at: payload.logged_at,
    local_date: payload.local_date,
    entry_type: "food",
    raw_input: payload.raw_input,
    notes: null,
    source: payload.source,
    created_at: new Date().toISOString(),
    items
  });
  persistState();
  return entryId;
}

export function demoDeleteLog(entryId: string) {
  const state = loadState();
  state.entries = state.entries.filter((entry) => entry.id !== entryId);
  persistState();
}

export function demoGetRecentEntries(limit = 8) {
  return [...loadState().entries]
    .filter((entry) => entry.items.length)
    .sort((a, b) => b.logged_at.localeCompare(a.logged_at))
    .slice(0, limit);
}

export function demoGetSavedMeals(): SavedMeal[] {
  return [...loadState().meals].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export function demoCreateSavedMeal(name: string, items: SaveLogItem[]): string {
  const state = loadState();
  const mealId = crypto.randomUUID();
  const mealItems: SavedMeal["items"] = items.map((item, index) => {
    let food = item.food_id ? state.foods.find((row) => row.id === item.food_id) : undefined;
    if (!food) {
      if (!item.per100g) throw new Error(`${item.name} needs nutrition values.`);
      food = {
        id: crypto.randomUUID(),
        owner_id: state.profile.id,
        name: item.name,
        brand: item.brand ?? null,
        barcode: item.barcode ?? null,
        serving_name: item.serving_name ?? null,
        serving_grams: item.serving_grams ?? null,
        default_unit: item.default_unit ?? "g",
        unit_grams: item.unit_grams ?? {},
        per100g: normalizeNutrients(item.per100g),
        source: (item.source as Food["source"] | undefined) ?? "ai",
        confidence: item.confidence ?? 0.8,
        is_public: false,
        is_verified: false,
        created_at: new Date().toISOString()
      };
      state.foods.push(food);
      state.aliases[normalizeText(food.name)] = food.id;
      for (const alias of item.aliases ?? []) {
        const key = normalizeText(alias);
        if (key) state.aliases[key] = food.id;
      }
    }
    return {
      id: crypto.randomUUID(),
      saved_meal_id: mealId,
      food_id: food.id,
      quantity: item.quantity,
      unit: item.unit,
      grams: item.grams,
      state: item.state ?? null,
      sort_order: index,
      food
    };
  });

  state.meals.push({
    id: mealId,
    user_id: state.profile.id,
    name: name.trim() || "Saved meal",
    notes: null,
    is_public: false,
    created_at: new Date().toISOString(),
    items: mealItems
  });
  persistState();
  return mealId;
}

export function demoSaveEntryAsMeal(entryId: string, name: string, isPublic = false): string {
  const state = loadState();
  const entry = state.entries.find((row) => row.id === entryId);
  if (!entry) throw new Error("Entry not found");
  const mealId = crypto.randomUUID();
  const meal: SavedMeal = {
    id: mealId,
    user_id: state.profile.id,
    name: name.trim() || entry.raw_input || "Saved meal",
    notes: null,
    is_public: isPublic,
    created_at: new Date().toISOString(),
    items: entry.items
      .filter((item) => item.food_id)
      .map((item, index) => {
        const food = state.foods.find((row) => row.id === item.food_id)!;
        return {
          id: crypto.randomUUID(),
          saved_meal_id: mealId,
          food_id: food.id,
          quantity: item.quantity,
          unit: item.unit,
          grams: item.grams,
          state: item.state,
          sort_order: index,
          food
        };
      })
  };
  state.meals.push(meal);
  persistState();
  return mealId;
}

export function demoDeleteSavedMeal(id: string) {
  const state = loadState();
  state.meals = state.meals.filter((meal) => meal.id !== id);
  persistState();
}

export function demoLogSavedMeal(meal: SavedMeal, localDate: string, loggedAt: string) {
  return demoSaveLog({
    raw_input: meal.name,
    logged_at: loggedAt,
    local_date: localDate,
    source: "saved_meal",
    items: meal.items.map((item) => ({
      food_id: item.food_id,
      name: item.food.name,
      quantity: item.quantity,
      unit: item.unit,
      grams: item.grams,
      state: item.state,
      per100g: item.food.per100g,
      unit_grams: item.food.unit_grams,
      default_unit: item.food.default_unit,
      aliases: [item.food.name]
    }))
  });
}

export function demoAddWater(date: string, ml: number): WaterLog {
  const state = loadState();
  state.water[date] = Math.max(0, Math.min(15000, (state.water[date] ?? 0) + ml));
  persistState();
  return {
    user_id: state.profile.id,
    local_date: date,
    amount_ml: state.water[date],
    updated_at: new Date().toISOString()
  };
}

export function demoGetWeights(limit = 90): WeightLog[] {
  return [...loadState().weights]
    .sort((a, b) => b.local_date.localeCompare(a.local_date))
    .slice(0, limit);
}

export function demoSaveWeight(date: string, weightKg: number): WeightLog {
  const state = loadState();
  state.weights = state.weights.filter((row) => row.local_date !== date);
  const row: WeightLog = {
    id: crypto.randomUUID(),
    user_id: state.profile.id,
    local_date: date,
    weight_kg: weightKg,
    created_at: new Date().toISOString()
  };
  state.weights.push(row);
  persistState();
  return row;
}

export function demoDeleteWeight(id: string) {
  const state = loadState();
  state.weights = state.weights.filter((row) => row.id !== id);
  persistState();
}

export function demoAddExercise(date: string, name: string, minutes: number, calories: number): ExerciseLog {
  const state = loadState();
  const row: ExerciseLog = {
    id: crypto.randomUUID(),
    user_id: state.profile.id,
    local_date: date,
    name,
    minutes,
    calories_burned: calories,
    created_at: new Date().toISOString()
  };
  state.exercises.push(row);
  persistState();
  return row;
}

export function demoDeleteExercise(id: string) {
  const state = loadState();
  state.exercises = state.exercises.filter((row) => row.id !== id);
  persistState();
}

export function demoGetDailySummaries(start: string, end: string): DailySummary[] {
  const state = loadState();
  const rows: DailySummary[] = [];
  let cursor = start;
  while (cursor <= end) {
    const entries = state.entries.filter((entry) => entry.local_date === cursor);
    const totals = sumNutrients(entries.flatMap((entry) => entry.items.map((item) => item.nutrients)));
    const weight =
      state.weights
        .filter((row) => row.local_date <= cursor)
        .sort((a, b) => b.local_date.localeCompare(a.local_date))[0]?.weight_kg ?? null;
    rows.push({
      local_date: cursor,
      calories: round(totals.calories, 1),
      protein: round(totals.protein, 1),
      carbs: round(totals.carbs, 1),
      fat: round(totals.fat, 1),
      water_ml: state.water[cursor] ?? 0,
      weight_kg: weight
    });
    cursor = addDaysKey(cursor, 1);
  }
  return rows;
}

export function demoGetLeaderboard(): LeaderboardRow[] {
  const state = loadState();
  const today = demoNowKey();
  const summaries = demoGetDailySummaries(addDaysKey(today, -6), today);
  const days = summaries.filter((row) => row.calories > 0).length;
  const calorieDays = summaries.filter((row) => Math.abs(row.calories - state.goals.calories) <= state.goals.calories * 0.1).length;
  const proteinDays = summaries.filter((row) => row.protein >= state.goals.protein_g).length;
  const me: LeaderboardRow = {
    rank: 2,
    user_id: state.profile.id,
    display_name: state.profile.display_name,
    avatar_url: null,
    days_logged: Math.max(days, 3),
    calorie_days: calorieDays,
    protein_days: proteinDays,
    score: calorieDays + proteinDays,
    is_me: true
  };
  return [
    { rank: 1, user_id: "friend-1", display_name: "Ananya", avatar_url: null, days_logged: 7, calorie_days: 4, protein_days: 6, score: 10, is_me: false },
    me,
    { rank: 3, user_id: "friend-2", display_name: "Rohan", avatar_url: null, days_logged: 5, calorie_days: 3, protein_days: 4, score: 7, is_me: false },
    { rank: 4, user_id: "friend-3", display_name: "Mira", avatar_url: null, days_logged: 4, calorie_days: 2, protein_days: 3, score: 5, is_me: false }
  ].sort((a, b) => b.score - a.score).map((row, index) => ({ ...row, rank: index + 1 }));
}

export function demoGetAiUsage(): AiUsage {
  const state = loadState();
  const today = demoNowKey();
  return { usage_date: today, requests: state.aiUsage[today] ?? 0, limit: 30 };
}

export function demoSearchFoods(query: string, limit = 12): Food[] {
  const state = loadState();
  const normalized = normalizeText(query);
  return state.foods
    .filter((food) => !normalized || normalizeText(food.name).includes(normalized) || food.barcode === query.trim() || Object.entries(state.aliases).some(([alias, id]) => id === food.id && alias.includes(normalized)))
    .sort((a, b) => Number(b.is_verified) - Number(a.is_verified))
    .slice(0, limit);
}

export function demoCreateFood(draft: FoodDraft): Food {
  const state = loadState();
  const food: Food = {
    id: crypto.randomUUID(),
    owner_id: state.profile.id,
    name: draft.name,
    brand: draft.brand ?? null,
    barcode: draft.barcode ?? null,
    serving_name: draft.serving_name ?? null,
    serving_grams: draft.serving_grams ?? null,
    default_unit: draft.default_unit ?? "g",
    unit_grams: draft.unit_grams ?? {},
    per100g: normalizeNutrients(draft.per100g),
    source: draft.source ?? "manual",
    confidence: draft.confidence ?? 1,
    is_public: false,
    is_verified: false,
    created_at: new Date().toISOString()
  };
  state.foods.push(food);
  state.aliases[normalizeText(food.name)] = food.id;
  for (const alias of draft.aliases ?? []) state.aliases[normalizeText(alias)] = food.id;
  persistState();
  return food;
}

export function demoBarcodeLookup(code: string): BarcodeProduct {
  const product = loadState().foods.find((food) => food.barcode === code.trim()) ?? demoSearchFoods(code, 1)[0];
  if (product) {
    return {
      barcode: code,
      name: product.name,
      brand: product.brand,
      serving_name: product.serving_name,
      serving_grams: product.serving_grams,
      per100g: product.per100g
    };
  }
  throw new Error("That barcode is not in the demo food cache. In the live app this checks Open Food Facts.");
}

export function demoGetAdminUsers(): AdminUser[] {
  const state = loadState();
  const today = demoNowKey();
  const start = addDaysKey(today, -6);
  return [
    {
      id: state.profile.id,
      email: state.profile.email,
      display_name: state.profile.display_name,
      role: state.profile.role,
      created_at: state.profile.created_at,
      last_sign_in_at: new Date().toISOString(),
      entry_count: state.entries.length,
      ai_requests_7d: Object.entries(state.aiUsage)
        .filter(([date]) => date >= start)
        .reduce((sum, [, count]) => sum + count, 0)
    },
    { id: "friend-1", email: "ananya@example.com", display_name: "Ananya", role: "user", created_at: new Date().toISOString(), last_sign_in_at: new Date().toISOString(), entry_count: 21, ai_requests_7d: 14 },
    { id: "friend-2", email: "rohan@example.com", display_name: "Rohan", role: "user", created_at: new Date().toISOString(), last_sign_in_at: new Date(Date.now() - 86400000).toISOString(), entry_count: 12, ai_requests_7d: 9 },
    { id: "friend-3", email: "mira@example.com", display_name: "Mira", role: "user", created_at: new Date().toISOString(), last_sign_in_at: new Date(Date.now() - 172800000).toISOString(), entry_count: 8, ai_requests_7d: 3 }
  ];
}

export function demoGetAllFoods(): Food[] {
  return [...loadState().foods].sort((a, b) => Number(b.is_public) - Number(a.is_public) || a.name.localeCompare(b.name));
}

export function demoUpdateFood(foodId: string, patch: Partial<FoodDraft> & { is_public?: boolean; is_verified?: boolean }): Food {
  const state = loadState();
  const food = state.foods.find((row) => row.id === foodId);
  if (!food) throw new Error("That food is no longer available.");
  if (patch.name !== undefined) food.name = patch.name;
  if (patch.brand !== undefined) food.brand = patch.brand || null;
  if (patch.barcode !== undefined) food.barcode = patch.barcode || null;
  if (patch.serving_name !== undefined) food.serving_name = patch.serving_name || null;
  if (patch.serving_grams !== undefined) food.serving_grams = patch.serving_grams;
  if (patch.default_unit !== undefined) food.default_unit = patch.default_unit || "g";
  if (patch.unit_grams !== undefined) food.unit_grams = patch.unit_grams;
  if (patch.per100g !== undefined) food.per100g = normalizeNutrients(patch.per100g);
  if (patch.source !== undefined) food.source = patch.source;
  if (patch.confidence !== undefined) food.confidence = patch.confidence;
  if (patch.is_public !== undefined) food.is_public = patch.is_public;
  if (patch.is_verified !== undefined) food.is_verified = patch.is_verified;
  state.aliases[normalizeText(food.name)] = food.id;
  persistState();
  return food;
}

export function demoPublishFood(foodId: string) {
  const state = loadState();
  const food = state.foods.find((row) => row.id === foodId);
  if (food) {
    food.is_public = true;
    food.is_verified = true;
    food.owner_id = null;
    persistState();
  }
}

export function demoGetAdminLogs(userId: string): LogEntry[] {
  const state = loadState();
  if (userId === state.profile.id || userId.startsWith("friend-")) {
    return [...state.entries].sort((a, b) => b.logged_at.localeCompare(a.logged_at)).slice(0, 30);
  }
  return [];
}

export function demoExport() {
  const state = loadState();
  return {
    exported_at: new Date().toISOString(),
    profile: state.profile,
    goals: state.goals,
    entries: state.entries,
    saved_meals: state.meals,
    weights: state.weights,
    exercises: state.exercises,
    water: state.water
  };
}

export function demoReset() {
  localStorage.removeItem(KEY);
  memoryState = null;
  loadState();
}

export function demoFoodForItem(item: ParseItem) {
  const state = loadState();
  if (item.food_id) return state.foods.find((food) => food.id === item.food_id) ?? null;
  return null;
}

export function demoEstimateExerciseCalories(name: string, minutes: number) {
  const normalized = normalizeText(name);
  const perMinute = normalized.includes("run") ? 10 : normalized.includes("walk") ? 4 : normalized.includes("cycle") ? 8 : normalized.includes("weight") ? 5 : 6;
  return Math.round(perMinute * minutes);
}

export function demoFoodTotalsForMeal(meal: SavedMeal) {
  return sumNutrients(meal.items.map((item) => scaleNutrients(item.food.per100g, item.grams)));
}

export function demoGoalSummary() {
  const state = loadState();
  const today = demoNowKey();
  const start = addDaysKey(today, -6);
  const summaries = demoGetDailySummaries(start, today).filter((row) => row.calories > 0);
  const avgRemaining = summaries.length
    ? state.goals.calories - summaries.reduce((sum, row) => sum + row.calories, 0) / summaries.length
    : 0;
  return { average_remaining: avgRemaining, logged_days: summaries.length };
}

export function demoParseItemLabel(item: ParseItem) {
  return `${titleCase(item.name)} · ${formatNumber(item.grams)} g`;
}

export function demoEnsureFood(item: ParseItem) {
  const state = loadState();
  if (item.food_id) {
    const existing = state.foods.find((food) => food.id === item.food_id);
    if (existing) return existing;
  }
  const _unused = EMPTY_NUTRIENTS;
  void _unused;
  return null;
}
