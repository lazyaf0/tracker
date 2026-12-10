import type { Session } from "@supabase/supabase-js";
import {
  demoAddExercise,
  demoAddWater,
  demoBarcodeLookup,
  demoCreateFood,
  demoCreateSavedMeal,
  demoDeleteExercise,
  demoDeleteLog,
  demoDeleteSavedMeal,
  demoExport,
  demoGetAdminLogs,
  demoGetAdminUsers,
  demoGetAiUsage,
  demoGetAllFoods,
  demoGetDailySummaries,
  demoGetDashboard,
  demoGetGoals,
  demoGetLeaderboard,
  demoGetProfile,
  demoGetRecentEntries,
  demoGetSavedMeals,
  demoDeleteWeight,
  demoGetWeights,
  demoGetProfile as demoProfile,
  demoLogSavedMeal,
  demoParseText,
  demoPublishFood,
  demoReset,
  demoSaveEntryAsMeal,
  demoSaveGoals,
  demoSaveLog,
  demoSaveWeight,
  demoSearchFoods,
  demoUpdateFood,
  demoUpdateProfile
} from "./demo";
import { isSupabaseConfigured, supabase } from "./supabase";
import type {
  AdminUser,
  AiUsage,
  AppSettings,
  BarcodeProduct,
  DailySummary,
  DashboardData,
  ExerciseLog,
  Food,
  FoodDraft,
  Goals,
  LeaderboardRow,
  LogEntry,
  ParseItem,
  ParseResponse,
  Profile,
  SavedMeal,
  SaveLogItem,
  SaveLogPayload,
  WaterLog,
  WeightLog
} from "./types";
import { normalizeNutrients, scaleNutrients, sumNutrients } from "./nutrients";
import { foodQueryVariants, isRecipeSegment, parseFragment, splitMealInput, splitTopLevelSegments, itemFromFood } from "./parser";
import { localDateToIso, trackerDateKey } from "./date";
import { enqueueLog, flushOfflineQueue } from "./offline";
import { normalizeText, round } from "./utils";

export const AI_DAILY_LIMIT = Number(import.meta.env.VITE_AI_DAILY_LIMIT ?? 30);

function userMessage(error: unknown, fallback: string) {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error) {
    return String((error as { message: unknown }).message);
  }
  return fallback;
}

function isNetworkError(error: unknown) {
  const message = userMessage(error, "").toLowerCase();
  return (
    !navigator.onLine ||
    message.includes("failed to fetch") ||
    message.includes("networkerror") ||
    message.includes("load failed") ||
    message.includes("network request failed")
  );
}

function assertCloud() {
  if (!isSupabaseConfigured) throw new Error("Supabase is not configured.");
}

async function requireSession(): Promise<Session> {
  assertCloud();
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (!data.session) throw new Error("Please sign in again.");
  return data.session;
}

async function fetchCloudDashboard(date: string): Promise<DashboardData> {
  const session = await requireSession();
  const uid = session.user.id;
  const [entriesResult, waterResult, exerciseResult, weightResult] = await Promise.all([
    supabase
      .from("log_entries")
      .select("*, items:log_items(*)")
      .eq("user_id", uid)
      .eq("local_date", date)
      .order("logged_at", { ascending: true }),
    supabase.from("water_logs").select("*").eq("user_id", uid).eq("local_date", date).maybeSingle(),
    supabase
      .from("exercise_logs")
      .select("*")
      .eq("user_id", uid)
      .eq("local_date", date)
      .order("created_at", { ascending: true }),
    supabase
      .from("weight_logs")
      .select("*")
      .eq("user_id", uid)
      .lte("local_date", date)
      .order("local_date", { ascending: false })
      .limit(1)
      .maybeSingle()
  ]);

  if (entriesResult.error) throw entriesResult.error;
  if (waterResult.error) throw waterResult.error;
  if (exerciseResult.error) throw exerciseResult.error;
  if (weightResult.error) throw weightResult.error;

  const entries = (entriesResult.data ?? []).map((entry) => ({
    ...entry,
    items: (entry.items ?? []).sort((a: { sort_order: number }, b: { sort_order: number }) => a.sort_order - b.sort_order)
  })) as LogEntry[];
  const exercise = (exerciseResult.data ?? []) as ExerciseLog[];
  const allNutrients = entries.flatMap((entry) =>
    entry.items.map((item) => normalizeNutrients(item.nutrients))
  );
  const totals = sumNutrients(allNutrients);

  return {
    date,
    entries,
    exercise,
    water_ml: waterResult.data?.amount_ml ?? 0,
    weight: (weightResult.data as WeightLog | null) ?? null,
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

export async function getDashboard(date: string): Promise<DashboardData> {
  return isSupabaseConfigured ? fetchCloudDashboard(date) : demoGetDashboard(date);
}

export async function getProfile(userId: string): Promise<Profile> {
  if (!isSupabaseConfigured) return demoGetProfile();

  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  if (data) return data as Profile;

  // Accounts created before the signup trigger (or accounts whose trigger
  // failed) have no profile row. 0003_ensure_profile.sql provides this
  // security-definer repair function.
  const { data: repaired, error: repairError } = await supabase.rpc("ensure_profile");
  if (repaired) return repaired as Profile;

  if (error) throw error;
  if (repairError) throw repairError;
  throw new Error("Profile row is missing. Run supabase/migrations/0003_ensure_profile.sql.");
}

export async function updateProfile(userId: string, patch: Partial<Profile>): Promise<Profile> {
  if (!isSupabaseConfigured) return demoUpdateProfile(patch);
  const allowed = {
    display_name: patch.display_name,
    timezone: patch.timezone,
    day_start_hour: patch.day_start_hour,
    units: patch.units,
    theme: patch.theme,
    water_goal_ml: patch.water_goal_ml,
    water_cup_ml: patch.water_cup_ml,
    leaderboard_opt_in: patch.leaderboard_opt_in,
    onboarding_complete: patch.onboarding_complete
  };
  const payload = Object.fromEntries(Object.entries(allowed).filter(([, value]) => value !== undefined));
  const { data, error } = await supabase.from("profiles").update(payload).eq("id", userId).select("*").single();
  if (error) throw new Error(error.message);
  return data as Profile;
}

export async function getGoals(userId: string): Promise<Goals | null> {
  if (!isSupabaseConfigured) return demoGetGoals();
  const { data, error } = await supabase.from("goals").select("*").eq("user_id", userId).maybeSingle();
  if (error) throw error;
  return (data as Goals | null) ?? null;
}

export async function saveGoals(userId: string, goals: Goals): Promise<Goals> {
  if (!isSupabaseConfigured) return demoSaveGoals(goals);
  const payload = {
    user_id: userId,
    calories: Math.round(goals.calories),
    protein_g: Math.round(goals.protein_g),
    carbs_g: Math.round(goals.carbs_g),
    fat_g: Math.round(goals.fat_g),
    fiber_g: Math.round(goals.fiber_g),
    sugar_g: Math.round(goals.sugar_g),
    sodium_mg: Math.round(goals.sodium_mg),
    goal_type: goals.goal_type,
    rate: goals.rate,
    age: Math.round(goals.age),
    sex: goals.sex,
    height_cm: goals.height_cm,
    weight_kg: goals.weight_kg,
    target_weight_kg: goals.target_weight_kg,
    activity_level: goals.activity_level
  };
  const { data, error } = await supabase
    .from("goals")
    .upsert(payload, { onConflict: "user_id" })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return data as Goals;
}

async function saveLogCloud(payload: SaveLogPayload): Promise<string> {
  const { data, error } = await supabase.rpc("save_log", {
    p_raw_input: payload.raw_input,
    p_logged_at: payload.logged_at,
    p_local_date: payload.local_date,
    p_source: payload.source,
    p_items: payload.items
  });
  if (error) throw error;
  return String(data);
}

export async function saveLog(payload: SaveLogPayload): Promise<{ id: string | null; queued: boolean }> {
  if (!isSupabaseConfigured) {
    return { id: demoSaveLog(payload), queued: false };
  }
  if (!navigator.onLine) {
    enqueueLog(payload);
    return { id: null, queued: true };
  }
  try {
    return { id: await saveLogCloud(payload), queued: false };
  } catch (error) {
    if (isNetworkError(error)) {
      enqueueLog(payload);
      return { id: null, queued: true };
    }
    throw error;
  }
}

export async function flushQueue() {
  if (!isSupabaseConfigured) return { flushed: 0, remaining: 0 };
  return flushOfflineQueue(saveLogCloud);
}

export async function deleteLog(entryId: string) {
  if (!isSupabaseConfigured) {
    demoDeleteLog(entryId);
    return;
  }
  const { error } = await supabase.from("log_entries").delete().eq("id", entryId);
  if (error) throw error;
}

export async function getRecentEntries(limit = 8): Promise<LogEntry[]> {
  if (!isSupabaseConfigured) return demoGetRecentEntries(limit);
  const session = await requireSession();
  const { data, error } = await supabase
    .from("log_entries")
    .select("*, items:log_items(*)")
    .eq("user_id", session.user.id)
    .order("logged_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []).map((entry) => ({
    ...entry,
    items: (entry.items ?? []).sort((a: { sort_order: number }, b: { sort_order: number }) => a.sort_order - b.sort_order)
  })) as LogEntry[];
}

export async function getSavedMeals(): Promise<SavedMeal[]> {
  if (!isSupabaseConfigured) return demoGetSavedMeals();
  const session = await requireSession();
  const { data, error } = await supabase
    .from("saved_meals")
    .select("*, items:saved_meal_items(*, food:foods(*))")
    .or(`user_id.eq.${session.user.id},is_public.eq.true`)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as SavedMeal[];
}

export async function saveEntryAsMeal(entryId: string, name: string, isPublic = false): Promise<string> {
  if (!isSupabaseConfigured) return demoSaveEntryAsMeal(entryId, name, isPublic);
  const { data, error } = await supabase.rpc("save_entry_as_meal", {
    p_entry_id: entryId,
    p_name: name,
    p_is_public: isPublic
  });
  if (error) throw error;
  return String(data);
}

export async function createSavedMeal(name: string, items: SaveLogItem[]): Promise<string> {
  if (!items.length) throw new Error("Add at least one ingredient.");
  if (!isSupabaseConfigured) return demoCreateSavedMeal(name, items);
  const session = await requireSession();
  const { data: meal, error } = await supabase
    .from("saved_meals")
    .insert({ user_id: session.user.id, name: name.trim() || "Saved meal", notes: null, is_public: false })
    .select("id")
    .single();
  if (error) throw error;

  try {
    const rows: Array<{
      saved_meal_id: string;
      food_id: string;
      quantity: number;
      unit: string;
      grams: number;
      state: string | null;
      sort_order: number;
    }> = [];

    for (const [index, item] of items.entries()) {
      let foodId = item.food_id ?? null;
      if (!foodId) {
        if (!item.per100g) throw new Error(`${item.name} needs nutrition values.`);
        const food = await createManualFood({
          name: item.name,
          brand: item.brand ?? null,
          barcode: item.barcode ?? null,
          serving_name: item.serving_name ?? null,
          serving_grams: item.serving_grams ?? null,
          default_unit: item.default_unit ?? "g",
          unit_grams: item.unit_grams ?? {},
          per100g: item.per100g,
          source: (item.source as FoodDraft["source"] | undefined) ?? "ai",
          confidence: item.confidence ?? 0.8,
          aliases: item.aliases ?? [item.name]
        });
        foodId = food.id;
      }
      rows.push({
        saved_meal_id: meal.id,
        food_id: foodId,
        quantity: item.quantity,
        unit: item.unit,
        grams: item.grams,
        state: item.state ?? null,
        sort_order: index
      });
    }

    const { error: itemsError } = await supabase.from("saved_meal_items").insert(rows);
    if (itemsError) throw itemsError;
    return meal.id;
  } catch (error) {
    await supabase.from("saved_meals").delete().eq("id", meal.id);
    throw error;
  }
}

export async function deleteSavedMeal(id: string) {
  if (!isSupabaseConfigured) {
    demoDeleteSavedMeal(id);
    return;
  }
  const { error } = await supabase.from("saved_meals").delete().eq("id", id);
  if (error) throw error;
}

export async function logSavedMeal(meal: SavedMeal, localDate: string, loggedAt: string) {
  if (!meal.items.length) throw new Error("This saved meal has no items.");
  if (!isSupabaseConfigured) {
    return { id: demoLogSavedMeal(meal, localDate, loggedAt), queued: false };
  }
  return saveLog({
    raw_input: meal.name,
    logged_at: loggedAt,
    local_date: localDate,
    source: "saved_meal",
    items: meal.items.map((item) => ({
      food_id: item.food_id,
      name: item.food?.name ?? "Food",
      quantity: Number(item.quantity),
      unit: item.unit,
      grams: Number(item.grams),
      state: item.state,
      per100g: item.food?.per100g,
      unit_grams: item.food?.unit_grams,
      default_unit: item.food?.default_unit,
      aliases: item.food ? [item.food.name] : []
    }))
  });
}

export async function getWater(date: string): Promise<number> {
  if (!isSupabaseConfigured) return demoGetDashboard(date).water_ml;
  const session = await requireSession();
  const { data, error } = await supabase
    .from("water_logs")
    .select("amount_ml")
    .eq("user_id", session.user.id)
    .eq("local_date", date)
    .maybeSingle();
  if (error) throw error;
  return data?.amount_ml ?? 0;
}

export async function addWater(date: string, ml: number): Promise<WaterLog> {
  if (!isSupabaseConfigured) return demoAddWater(date, ml);
  const { data, error } = await supabase.rpc("add_water", { p_date: date, p_ml: ml });
  if (error) throw error;
  return (Array.isArray(data) ? data[0] : data) as WaterLog;
}

export async function getWeights(limit = 90): Promise<WeightLog[]> {
  if (!isSupabaseConfigured) return demoGetWeights(limit);
  const session = await requireSession();
  const { data, error } = await supabase
    .from("weight_logs")
    .select("*")
    .eq("user_id", session.user.id)
    .order("local_date", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as WeightLog[];
}

export async function saveWeight(date: string, weightKg: number): Promise<WeightLog> {
  if (!isSupabaseConfigured) return demoSaveWeight(date, weightKg);
  const session = await requireSession();
  const { data, error } = await supabase
    .from("weight_logs")
    .upsert({ user_id: session.user.id, local_date: date, weight_kg: weightKg }, { onConflict: "user_id,local_date" })
    .select("*")
    .single();
  if (error) throw error;
  return data as WeightLog;
}

export async function deleteWeight(id: string): Promise<void> {
  if (!isSupabaseConfigured) {
    demoDeleteWeight(id);
    return;
  }
  const { error } = await supabase.from("weight_logs").delete().eq("id", id);
  if (error) throw error;
}

export async function addExercise(
  date: string,
  name: string,
  minutes: number,
  caloriesBurned: number
): Promise<ExerciseLog> {
  if (!isSupabaseConfigured) return demoAddExercise(date, name, minutes, caloriesBurned);
  const session = await requireSession();
  const { data, error } = await supabase
    .from("exercise_logs")
    .insert({
      user_id: session.user.id,
      local_date: date,
      name,
      minutes,
      calories_burned: caloriesBurned
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as ExerciseLog;
}

export async function deleteExercise(id: string) {
  if (!isSupabaseConfigured) {
    demoDeleteExercise(id);
    return;
  }
  const { error } = await supabase.from("exercise_logs").delete().eq("id", id);
  if (error) throw error;
}

export async function getDailySummaries(start: string, end: string): Promise<DailySummary[]> {
  if (!isSupabaseConfigured) return demoGetDailySummaries(start, end);
  const { data, error } = await supabase.rpc("get_daily_summaries", { p_start: start, p_end: end });
  if (error) throw error;
  return ((data ?? []) as DailySummary[]).map((row) => ({
    ...row,
    calories: Number(row.calories),
    protein: Number(row.protein),
    carbs: Number(row.carbs),
    fat: Number(row.fat),
    water_ml: Number(row.water_ml),
    weight_kg: row.weight_kg === null ? null : Number(row.weight_kg)
  }));
}

async function matchCachedFood(name: string): Promise<Food | null> {
  for (const variant of foodQueryVariants(name)) {
    const exact = await supabase.rpc("match_food_exact", { p_query: variant, p_limit: 1 });
    if (!exact.error) {
      const food = (exact.data ?? [])[0] as Food | undefined;
      if (food) return food;
      continue;
    }

    // Until 0006_strict_food_match.sql is applied, fall back to the fuzzy
    // RPC but accept only a whole-name or whole-prefix match. This prevents
    // "chicken bone in" from becoming "Chicken breast, cooked".
    const fuzzy = await supabase.rpc("match_food", { p_query: variant, p_limit: 1 });
    if (fuzzy.error) continue;
    const candidate = (fuzzy.data ?? [])[0] as Food | undefined;
    if (!candidate) continue;
    const foodName = normalizeText(candidate.name);
    const query = normalizeText(variant);
    if (foodName === query || foodName.startsWith(`${query} `)) return candidate;
  }
  return null;
}

async function resolveKnownItems(text: string): Promise<{ resolved: ParseItem[]; unresolved: string[] }> {
  const resolved: ParseItem[] = [];
  const unresolved: string[] = [];

  for (const segment of splitTopLevelSegments(text)) {
    // A recipe sentence describes one dish. Never turn its ingredients into
    // separate log entries; send the whole sentence to the AI so it can build
    // a single composite item.
    if (isRecipeSegment(segment) || COMPOSITE_DESCRIPTION.test(segment)) {
      unresolved.push(segment);
      continue;
    }

    const fragments = splitMealInput(segment);
    for (const fragment of fragments.length ? fragments : [segment]) {
      const parsed = parseFragment(fragment);
      if (!parsed.name || /\d/.test(parsed.name)) {
        unresolved.push(fragment);
        continue;
      }
      const food = await matchCachedFood(parsed.name);
      const item = food
        ? itemFromFood(
            {
              ...food,
              per100g: normalizeNutrients(food.per100g),
              unit_grams: food.unit_grams ?? {}
            },
            parsed.quantity,
            parsed.unit
          )
        : null;
      if (item) resolved.push(item);
      else unresolved.push(fragment);
    }
  }

  return { resolved, unresolved };
}

const COMPOSITE_DESCRIPTION = /\b(sabji|sabzi|curry|masala|stew|casserole|thali)\b|\d+\s*%\s*(?:soya|paneer|chicken|rice|potato|veg|vegetable)/i;

export async function parseMealText(
  text: string,
  timezone: string,
  date: string,
  options?: { fresh?: boolean }
): Promise<ParseResponse> {
  if (!isSupabaseConfigured) {
    return { items: demoParseText(text), provider: "demo" };
  }
  const session = await requireSession();

  // A recipe must reach the AI intact so it can build one composite item.
  // Composite dishes also need the AI to see the whole sentence, and an
  // explicit refresh must never be answered from cache.
  const wholeIsRecipe = isRecipeSegment(text) || COMPOSITE_DESCRIPTION.test(text);
  const known = options?.fresh || wholeIsRecipe
    ? { resolved: [] as ParseItem[], unresolved: [text] }
    : await resolveKnownItems(text);
  if (!options?.fresh && known.resolved.length && !known.unresolved.length) {
    return { items: known.resolved, provider: "cache", cached: true };
  }

  const textForAi = known.unresolved.length ? known.unresolved.join("\n") : text;
  const response = await fetch("/api/parse", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${session.access_token}`
    },
    body: JSON.stringify({ text: textForAi, timezone, date, fresh: Boolean(options?.fresh) })
  });

  if (!response.ok) {
    let message = "Could not understand that meal yet.";
    try {
      const body = (await response.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // Keep the friendly message.
    }
    if (response.status === 429) message = "You have hit today's AI limit. Tap + to add the food manually.";
    throw new Error(message);
  }

  const body = (await response.json()) as ParseResponse;
  return {
    ...body,
    items: [...known.resolved, ...(body.items ?? [])],
    provider: known.resolved.length ? `${body.provider ?? "ai"} + cache` : body.provider
  };
}

export async function searchFoods(query: string, limit = 12): Promise<Food[]> {
  if (!isSupabaseConfigured) return demoSearchFoods(query, limit);
  if (query.trim()) {
    const { data, error } = await supabase.rpc("match_food", { p_query: query, p_limit: limit });
    if (error) throw error;
    return ((data ?? []) as Food[]).map((food) => ({
      ...food,
      per100g: normalizeNutrients(food.per100g),
      unit_grams: food.unit_grams ?? {}
    }));
  }
  const { data, error } = await supabase
    .from("foods")
    .select("*")
    .order("is_verified", { ascending: false })
    .order("name", { ascending: true })
    .limit(limit);
  if (error) throw error;
  return ((data ?? []) as Food[]).map((food) => ({
    ...food,
    per100g: normalizeNutrients(food.per100g),
    unit_grams: food.unit_grams ?? {}
  }));
}

export async function createManualFood(draft: FoodDraft): Promise<Food> {
  if (!isSupabaseConfigured) return demoCreateFood(draft);
  const session = await requireSession();
  const { data, error } = await supabase
    .from("foods")
    .insert({
      owner_id: session.user.id,
      name: draft.name,
      brand: draft.brand || null,
      barcode: draft.barcode || null,
      serving_name: draft.serving_name || null,
      serving_grams: draft.serving_grams || null,
      default_unit: draft.default_unit || "g",
      unit_grams: draft.unit_grams ?? {},
      per100g: normalizeNutrients(draft.per100g),
      source: draft.source ?? "manual",
      confidence: draft.confidence ?? 1
    })
    .select("*")
    .single();
  if (error) throw error;
  if (draft.aliases?.length) {
    const aliases = Array.from(new Set(draft.aliases.map((alias) => alias.trim()).filter(Boolean)));
    if (aliases.length) {
      await supabase.from("food_aliases").insert(
        aliases.map((alias) => ({
          food_id: data.id,
          alias,
          normalized: normalizeText(alias),
          user_id: session.user.id
        }))
      );
    }
  }
  return { ...(data as Food), per100g: normalizeNutrients(data.per100g), unit_grams: data.unit_grams ?? {} };
}

export async function getCurrentAiUsage(): Promise<AiUsage> {
  if (!isSupabaseConfigured) return demoGetAiUsage();
  const session = await requireSession();
  const today = trackerDateKey(new Date(), "Asia/Kolkata", 6);
  const { data, error } = await supabase
    .from("ai_usage")
    .select("usage_date, requests")
    .eq("user_id", session.user.id)
    .eq("usage_date", today)
    .maybeSingle();
  if (error) throw error;
  return {
    usage_date: today,
    requests: data?.requests ?? 0,
    limit: AI_DAILY_LIMIT
  };
}

export async function getLeaderboard(weekStart: string): Promise<LeaderboardRow[]> {
  if (!isSupabaseConfigured) return demoGetLeaderboard();
  const { data, error } = await supabase.rpc("get_leaderboard", { p_week_start: weekStart });
  if (error) throw error;
  return (data ?? []) as LeaderboardRow[];
}

export async function getAdminUsers(): Promise<AdminUser[]> {
  if (!isSupabaseConfigured) return demoGetAdminUsers();
  const { data, error } = await supabase.rpc("admin_list_users");
  if (error) throw error;
  return (data ?? []) as AdminUser[];
}

export async function getAdminLogs(userId: string): Promise<LogEntry[]> {
  if (!isSupabaseConfigured) return demoGetAdminLogs(userId);
  const { data, error } = await supabase
    .from("log_entries")
    .select("*, items:log_items(*)")
    .eq("user_id", userId)
    .order("logged_at", { ascending: false })
    .limit(40);
  if (error) throw error;
  return (data ?? []) as LogEntry[];
}

export async function updateFood(foodId: string, patch: Partial<FoodDraft> & { is_public?: boolean; is_verified?: boolean }): Promise<Food> {
  if (!isSupabaseConfigured) return demoUpdateFood(foodId, patch);
  const payload: Record<string, unknown> = {};
  if (patch.name !== undefined) payload.name = patch.name;
  if (patch.brand !== undefined) payload.brand = patch.brand || null;
  if (patch.barcode !== undefined) payload.barcode = patch.barcode || null;
  if (patch.serving_name !== undefined) payload.serving_name = patch.serving_name || null;
  if (patch.serving_grams !== undefined) payload.serving_grams = patch.serving_grams;
  if (patch.default_unit !== undefined) payload.default_unit = patch.default_unit || "g";
  if (patch.unit_grams !== undefined) payload.unit_grams = patch.unit_grams;
  if (patch.per100g !== undefined) payload.per100g = normalizeNutrients(patch.per100g);
  if (patch.source !== undefined) payload.source = patch.source;
  if (patch.confidence !== undefined) payload.confidence = patch.confidence;
  if (patch.is_public !== undefined) payload.is_public = patch.is_public;
  if (patch.is_verified !== undefined) payload.is_verified = patch.is_verified;
  const { data, error } = await supabase.from("foods").update(payload).eq("id", foodId).select("*").single();
  if (error) throw error;
  return { ...(data as Food), per100g: normalizeNutrients(data.per100g), unit_grams: data.unit_grams ?? {} };
}

export async function getAllFoods(): Promise<Food[]> {
  if (!isSupabaseConfigured) return demoGetAllFoods();
  const { data, error } = await supabase
    .from("foods")
    .select("*")
    .order("is_public", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  return ((data ?? []) as Food[]).map((food) => ({
    ...food,
    per100g: normalizeNutrients(food.per100g),
    unit_grams: food.unit_grams ?? {}
  }));
}

export async function publishFood(foodId: string) {
  if (!isSupabaseConfigured) {
    demoPublishFood(foodId);
    return;
  }
  const { error } = await supabase.rpc("publish_food", { p_food_id: foodId });
  if (error) throw error;
}

export async function publishEntry(entryId: string, name: string) {
  if (!isSupabaseConfigured) {
    demoSaveEntryAsMeal(entryId, name, true);
    return;
  }
  const { error } = await supabase.rpc("publish_entry_as_meal", { p_entry_id: entryId, p_name: name });
  if (error) throw error;
}

export async function getAppSettings(): Promise<AppSettings | null> {
  if (!isSupabaseConfigured) {
    return { signups_enabled: true, leaderboard_enabled: true, announcement: null };
  }
  const { data, error } = await supabase.from("app_settings").select("*").eq("id", 1).maybeSingle();
  if (error) throw error;
  return (data as AppSettings | null) ?? null;
}

export async function updateAppSettings(patch: Partial<AppSettings>) {
  if (!isSupabaseConfigured) return;
  const { error } = await supabase.from("app_settings").update(patch).eq("id", 1);
  if (error) throw error;
}

export async function getBarcodeProduct(code: string): Promise<BarcodeProduct> {
  if (!isSupabaseConfigured) return demoBarcodeLookup(code);
  const session = await requireSession();
  const response = await fetch(`/api/barcode?code=${encodeURIComponent(code)}`, {
    headers: { authorization: `Bearer ${session.access_token}` }
  });
  if (!response.ok) {
    let message = "Product not found.";
    try {
      const body = (await response.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // Keep the friendly message.
    }
    throw new Error(message);
  }
  return (await response.json()) as BarcodeProduct;
}

export async function exportMyData() {
  if (!isSupabaseConfigured) return demoExport();
  const session = await requireSession();
  const uid = session.user.id;
  const [profile, goals, entries, meals, weights, exercises, water] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", uid).single(),
    supabase.from("goals").select("*").eq("user_id", uid).maybeSingle(),
    supabase.from("log_entries").select("*, items:log_items(*)").eq("user_id", uid).order("logged_at"),
    supabase.from("saved_meals").select("*, items:saved_meal_items(*, food:foods(*))").eq("user_id", uid),
    supabase.from("weight_logs").select("*").eq("user_id", uid).order("local_date"),
    supabase.from("exercise_logs").select("*").eq("user_id", uid).order("local_date"),
    supabase.from("water_logs").select("*").eq("user_id", uid).order("local_date")
  ]);
  for (const result of [profile, goals, entries, meals, weights, exercises, water]) {
    if (result.error) throw result.error;
  }
  return {
    exported_at: new Date().toISOString(),
    profile: profile.data,
    goals: goals.data,
    entries: entries.data,
    saved_meals: meals.data,
    weights: weights.data,
    exercises: exercises.data,
    water: water.data
  };
}

export async function resetMyData() {
  if (!isSupabaseConfigured) {
    demoReset();
    return;
  }
  const { error } = await supabase.rpc("reset_my_data");
  if (error) throw error;
}

export async function savePushSubscription(subscription: PushSubscriptionJSON) {
  if (!isSupabaseConfigured) return;
  const session = await requireSession();
  if (!subscription.endpoint || !subscription.keys?.p256dh || !subscription.keys?.auth) {
    throw new Error("The browser returned an incomplete push subscription.");
  }
  const { error } = await supabase.from("push_subscriptions").upsert(
    {
      user_id: session.user.id,
      endpoint: subscription.endpoint,
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth
    },
    { onConflict: "endpoint" }
  );
  if (error) throw error;
}

export async function deletePushSubscription(endpoint: string) {
  if (!isSupabaseConfigured) return;
  const { error } = await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
  if (error) throw error;
}

export async function deleteAccount() {
  if (!isSupabaseConfigured) {
    demoReset();
    return;
  }
  const session = await requireSession();
  const response = await fetch("/api/account/delete", {
    method: "POST",
    headers: { authorization: `Bearer ${session.access_token}` }
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? "Could not delete the account.");
  }
}

export function todayFor(profile: Pick<Profile, "timezone" | "day_start_hour">) {
  return trackerDateKey(new Date(), profile.timezone, profile.day_start_hour);
}

export function isoForLocalDate(date: string, now = new Date()) {
  const time = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  return localDateToIso(date, time);
}

export async function prepareSavedMealItems(items: ParseItem[]) {
  return items.map((item) => ({
    ...item,
    per100g: normalizeNutrients(item.per100g),
    _totals: scaleNutrients(item.per100g, item.grams)
  }));
}

export { demoProfile };
