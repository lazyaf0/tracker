export type Nutrients = {
  calories: number;
  carbs: number;
  protein: number;
  fat: number;
  fiber: number;
  sugar: number;
  added_sugar: number;
  sugar_alcohol: number;
  saturated_fat: number;
  trans_fat: number;
  polyunsaturated_fat: number;
  monounsaturated_fat: number;
  cholesterol_mg: number;
  sodium_mg: number;
  calcium_mg: number;
  iron_mg: number;
  potassium_mg: number;
  vitamin_a_iu: number;
  vitamin_c_mg: number;
  vitamin_d_iu: number;
};

export const EMPTY_NUTRIENTS: Nutrients = {
  calories: 0,
  carbs: 0,
  protein: 0,
  fat: 0,
  fiber: 0,
  sugar: 0,
  added_sugar: 0,
  sugar_alcohol: 0,
  saturated_fat: 0,
  trans_fat: 0,
  polyunsaturated_fat: 0,
  monounsaturated_fat: 0,
  cholesterol_mg: 0,
  sodium_mg: 0,
  calcium_mg: 0,
  iron_mg: 0,
  potassium_mg: 0,
  vitamin_a_iu: 0,
  vitamin_c_mg: 0,
  vitamin_d_iu: 0
};

export type ThemePreference = "system" | "light" | "dark";
export type UnitSystem = "metric" | "imperial";
export type GoalType = "lose" | "maintain" | "gain";
export type GoalRate = "gentle" | "steady" | "driven";
export type ActivityLevel = "sedentary" | "light" | "moderate" | "active" | "very_active";
export type BiologicalSex = "female" | "male" | "other";

export type Profile = {
  id: string;
  email: string;
  display_name: string;
  role: "user" | "admin";
  timezone: string;
  day_start_hour: number;
  units: UnitSystem;
  theme: ThemePreference;
  water_goal_ml: number;
  water_cup_ml: number;
  leaderboard_opt_in: boolean;
  onboarding_complete: boolean;
  created_at: string;
};

export type Goals = {
  user_id: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number;
  sugar_g: number;
  sodium_mg: number;
  goal_type: GoalType;
  rate: GoalRate;
  age: number;
  sex: BiologicalSex;
  height_cm: number;
  weight_kg: number;
  target_weight_kg: number | null;
  activity_level: ActivityLevel;
  updated_at: string;
};

export type Food = {
  id: string;
  owner_id: string | null;
  name: string;
  brand: string | null;
  barcode: string | null;
  serving_name: string | null;
  serving_grams: number | null;
  default_unit: string;
  unit_grams: Record<string, number>;
  per100g: Nutrients;
  source: "ai" | "manual" | "openfoodfacts" | "usda" | "seed" | "admin";
  confidence: number | null;
  is_public: boolean;
  is_verified: boolean;
  created_at: string;
};

export type FoodDraft = {
  name: string;
  brand?: string | null;
  barcode?: string | null;
  serving_name?: string | null;
  serving_grams?: number | null;
  default_unit?: string;
  unit_grams?: Record<string, number>;
  per100g: Nutrients;
  source?: Food["source"];
  confidence?: number | null;
  aliases?: string[];
};

export type SavedMealItem = {
  id: string;
  saved_meal_id: string;
  food_id: string;
  quantity: number;
  unit: string;
  grams: number;
  state: string | null;
  sort_order: number;
  food: Food;
};

export type SavedMeal = {
  id: string;
  user_id: string;
  name: string;
  notes: string | null;
  is_public: boolean;
  created_at: string;
  items: SavedMealItem[];
};

export type LogItem = {
  id: string;
  log_entry_id: string;
  food_id: string | null;
  name: string;
  quantity: number;
  unit: string;
  grams: number;
  state: string | null;
  calories: number;
  carbs: number;
  protein: number;
  fat: number;
  fiber: number;
  sugar: number;
  sodium_mg: number;
  nutrients: Nutrients;
  sort_order: number;
};

export type LogEntry = {
  id: string;
  user_id: string;
  logged_at: string;
  local_date: string;
  entry_type: "food" | "exercise";
  raw_input: string | null;
  notes: string | null;
  source: "ai" | "manual" | "saved_meal" | "barcode" | "repeat";
  created_at: string;
  items: LogItem[];
};

export type WaterLog = {
  user_id: string;
  local_date: string;
  amount_ml: number;
  updated_at: string;
};

export type WeightLog = {
  id: string;
  user_id: string;
  local_date: string;
  weight_kg: number;
  created_at: string;
};

export type ExerciseLog = {
  id: string;
  user_id: string;
  local_date: string;
  name: string;
  minutes: number | null;
  calories_burned: number;
  created_at: string;
};

export type DailyTotals = {
  calories: number;
  carbs: number;
  protein: number;
  fat: number;
  fiber: number;
  sugar: number;
  sodium_mg: number;
};

export type DashboardData = {
  date: string;
  entries: LogEntry[];
  exercise: ExerciseLog[];
  water_ml: number;
  weight: WeightLog | null;
  totals: DailyTotals;
  exercise_calories: number;
};

export type ParseItem = {
  name: string;
  brand?: string | null;
  quantity: number;
  unit: string;
  grams: number;
  state?: string | null;
  per100g: Nutrients;
  unit_grams?: Record<string, number>;
  default_unit?: string;
  aliases?: string[];
  confidence: number;
  food_id?: string | null;
  matched?: boolean;
  notes?: string | null;
};

export type ParseResponse = {
  items: ParseItem[];
  provider?: string;
  cached?: boolean;
};

export type SaveLogItem = {
  food_id?: string | null;
  name: string;
  brand?: string | null;
  barcode?: string | null;
  serving_name?: string | null;
  serving_grams?: number | null;
  quantity: number;
  unit: string;
  grams: number;
  state?: string | null;
  per100g?: Nutrients;
  unit_grams?: Record<string, number>;
  default_unit?: string;
  aliases?: string[];
  source?: string;
  confidence?: number;
};

export type SaveLogPayload = {
  raw_input: string;
  logged_at: string;
  local_date: string;
  source: LogEntry["source"];
  items: SaveLogItem[];
};

export type LeaderboardRow = {
  rank: number;
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  days_logged: number;
  calorie_days: number;
  protein_days: number;
  score: number;
  is_me: boolean;
};

export type AiUsage = {
  usage_date: string;
  requests: number;
  limit: number;
};

export type AppSettings = {
  signups_enabled: boolean;
  leaderboard_enabled: boolean;
  announcement: string | null;
};

export type AdminUser = {
  id: string;
  email: string;
  display_name: string;
  role: string;
  created_at: string;
  last_sign_in_at: string | null;
  entry_count: number;
  ai_requests_7d: number;
};

export type BarcodeProduct = {
  barcode: string;
  name: string;
  brand: string | null;
  serving_name: string | null;
  serving_grams: number | null;
  per100g: Nutrients;
  image_url?: string | null;
  food_id?: string | null;
};

export type DailySummary = {
  local_date: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  water_ml: number;
  weight_kg: number | null;
};
