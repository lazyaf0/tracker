import { aggregateComposite, NUTRIENT_KEYS, type CompositeComponent, type NutrientMap } from "./composite";

type Env = {
  SUPABASE_URL?: string;
  VITE_SUPABASE_URL?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  SUPABASE_ANON_KEY?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  SUPABASE_SECRET_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  GROQ_API_KEY?: string;
  GROQ_MODEL?: string;
  AI_DAILY_LIMIT_PER_USER?: string;
  AI_DAILY_LIMIT?: string;
};

function supabaseUrl(env: Env) {
  return env.SUPABASE_URL || env.VITE_SUPABASE_URL || "";
}

function publishableKey(env: Env) {
  return (
    env.SUPABASE_PUBLISHABLE_KEY ||
    env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    env.SUPABASE_ANON_KEY ||
    env.VITE_SUPABASE_ANON_KEY ||
    ""
  );
}

function secretKey(env: Env) {
  return env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY || "";
}

function serverReady(env: Env) {
  return Boolean(supabaseUrl(env) && publishableKey(env) && secretKey(env));
}

function localDate(timezone: string) {
  try {
    return new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

type AiItem = {
  name: string;
  brand?: string | null;
  quantity: number;
  unit: string;
  grams: number;
  state?: string | null;
  per100g: Record<string, number>;
  unit_grams?: Record<string, number>;
  default_unit?: string;
  aliases?: string[];
  confidence: number;
  notes?: string | null;
};

const SYSTEM_PROMPT = `You are a nutrition parser for an Indian calorie tracker. Convert the user's meal description into a small tree of foods.

Return ONLY a JSON object with this shape:
{"items":[
{"type":"simple","name":"boiled egg","brand":null,"quantity":2,"unit":"egg","grams":100,"state":"boiled","per100g":{"calories":155,"carbs":1.1,"protein":13,"fat":11,"fiber":0,"sugar":1.1,"added_sugar":0,"sugar_alcohol":0,"saturated_fat":3.3,"trans_fat":0,"polyunsaturated_fat":1.4,"monounsaturated_fat":4.1,"cholesterol_mg":373,"sodium_mg":124,"calcium_mg":50,"iron_mg":1.2,"potassium_mg":126,"vitamin_a_iu":520,"vitamin_c_mg":0,"vitamin_d_iu":87},"unit_grams":{"egg":50,"piece":50},"default_unit":"egg","aliases":["egg","eggs","boiled egg"],"confidence":0.9,"notes":null},
{"type":"composite","name":"soya chickpea masala","brand":null,"eaten_grams":200,"total_cooked_grams":600,"per100g":{"calories":120,"carbs":14,"protein":8,"fat":4,"fiber":4,"sugar":2,"saturated_fat":1,"trans_fat":0,"cholesterol_mg":0,"sodium_mg":220,"calcium_mg":60,"iron_mg":2,"potassium_mg":300},"default_unit":"g","aliases":["chickpea masala"],"confidence":0.8,"notes":null,"components":[{"name":"soya chunks","grams":50,"state":"raw","per100g":{"calories":345,"carbs":33,"protein":52,"fat":0.5,"fiber":13,"sugar":2,"saturated_fat":0.2,"trans_fat":0,"cholesterol_mg":0,"sodium_mg":20,"calcium_mg":240,"iron_mg":9,"potassium_mg":200}},{"name":"chickpeas","grams":100,"state":"raw","per100g":{"calories":364,"carbs":61,"protein":19,"fat":6,"fiber":17,"sugar":11,"saturated_fat":0.6,"trans_fat":0,"cholesterol_mg":0,"sodium_mg":24,"calcium_mg":105,"iron_mg":6,"potassium_mg":875}}]}
]}

Critical rules:
- Every nutrient value is per 100 grams of that food or component, never the portion eaten.
- FIRST split the text into top-level foods. One per line or a clearly separate item. Do not merge separate foods.
- A top-level food is "composite" when it is a named dish and its recipe is given with "made from", "made with", "made using", "contains", an ingredient list, or a total cooked weight. Return exactly ONE composite item with a "components" array. Do NOT return the dish and its components as separate top-level items.
- Everything else is "simple". "50 ml curd, 3 eggs, 20 g roasted green peas" is three simple items, not a recipe.
- For a composite, copy the component grams exactly as the user gave them. Keep raw ingredients raw; never convert to cooked weights. Components describe the WHOLE dish, so never scale them down to the eaten portion.
- Set eaten_grams to the portion the user ate and total_cooked_grams to the cooked weight of the whole dish. If the user states the total cooked weight, use it. If not, estimate the finished cooked yield realistically and set confidence <= 0.55.
- If the user gives a fraction ("I ate 1/3 of the dish"), set eaten_fraction instead of eaten_grams.
- If no portion is stated, set eaten_grams equal to total_cooked_grams.
- A composite's top-level per100g is ignored by the server; still provide plausible per-100g values.
- Keep the dish name short and natural, e.g. "soya chickpea masala". Do not put the recipe into the name.
- If the user lists two separate dishes or foods, return two top-level items. Never nest one dish inside another unless the ingredient list genuinely contains it.
- Never add ingredients, sides, garnishes or brands the user did not mention.
- Use cooked/raw state when the user says it. "3 eggs boiled" means state="boiled", quantity=3, unit="egg", grams=150.
- Preserve the cut and bone state. "chicken bone in" is bone-in chicken, not chicken breast; "mutton curry" is not "lamb chops". If the exact cut is not in a reference database, estimate the named food rather than substituting a different one.
- unit_grams maps common count units to grams: egg=50, chapati/roti=40, idli=50, dosa=90, banana=118, apple=180, slice=30, scoop=30, cup=240 (or the real food density), tbsp=15, tsp=5.
- If quantity is in grams or ml, grams equals that quantity. If the user names a count, use unit_grams.
- Include realistic fiber, sugar, sodium and fat detail. Never invent absurd precision.
- confidence is 0 to 1. Use 0.35-0.6 for regional/composite foods you are unsure about.
- aliases should include the singular, plural and common Indian names when relevant.
- Return JSON only. No markdown, no explanation.

Examples:
Input: "200gms portion of chickpea masala, made from 50gms raw uncooked soya chunks and 100gms of uncooked chickpeas and 150gms of tomato and onion masala and 1tbsp of coconut oil."
Output: ONE composite item named "chickpea masala" with eaten_grams=200, an estimated total_cooked_grams, and components: soya chunks 50 g raw, chickpeas 100 g raw, tomato and onion masala 150 g, coconut oil 14 g.

Input: "200gm of soya chickpea masala made with 50gm soya chunks and 100gms chick pea, total cooked weight 600gms / 50 ml curd / 3 eggs / 20gms green pea roasted"
Output: FOUR items: one composite "soya chickpea masala" (eaten_grams=200, total_cooked_grams=600, components soya chunks 50 g + chickpeas 100 g), then simple curd 50 ml, simple eggs 3 (150 g), simple "green peas, roasted" 20 g.`;

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

function cleanNumber(value: unknown, fallback = 0) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return fallback;
  return Math.round(number * 100) / 100;
}

function normalizeText(value: string) {
  return value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

const RECIPE_MARKER =
  /\b(?:made\s+(?:from|with|using|of)|contains|total\s+cooked(?:\s+(?:weight|yield))?|cooked\s+(?:weight|yield))\b/i;

function recipeLine(text: string) {
  const match = RECIPE_MARKER.exec(text);
  if (!match) return null;
  const lineStart = text.lastIndexOf("\n", match.index) + 1;
  const lineEndRaw = text.indexOf("\n", match.index);
  const lineEnd = lineEndRaw === -1 ? text.length : lineEndRaw;
  const line = text.slice(lineStart, lineEnd);
  return { line, before: line.slice(0, match.index - lineStart), clause: line.slice(match.index - lineStart) };
}

function extractDishName(before: string) {
  const cleaned = before
    .replace(/^\s*[-•*]\s*/, "")
    .replace(/^\d+(?:[.,]\d+)?\s*(?:gms|gm|kg|ml|l|tbsp|tsp|cups?|g)\b\s*/i, "")
    .replace(/^\s*(?:portion|serving|bowl)\s+of\s+/i, "")
    .replace(/^\s*of\s+/i, "")
    .replace(/[,;:\-–—]+\s*$/, "")
    .trim();
  return cleaned || "mixed dish";
}

function extractGrams(text: string, patterns: RegExp[]) {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (!match) continue;
    const value = Number(match[1].replace(",", "."));
    const unit = (match[2] ?? "g").toLowerCase();
    if (!Number.isFinite(value) || value <= 0) continue;
    return unit === "kg" ? value * 1000 : value;
  }
  return null;
}

function nameAppearsInClause(name: string, clauseKey: string) {
  const key = normalizeText(name);
  if (!key) return false;
  if (clauseKey.includes(key)) return true;
  const collapsed = key.replace(/\s+/g, "");
  const clauseCollapsed = clauseKey.replace(/\s+/g, "");
  if (clauseCollapsed.includes(collapsed) || clauseCollapsed.includes(collapsed.replace(/s$/, ""))) {
    return true;
  }
  const words = key.split(" ").filter((word) => word.length > 2);
  return words.length > 0 && words.every((word) => clauseKey.includes(word) || clauseCollapsed.includes(word));
}

/**
 * Safety net: if the model returned the ingredients of a recipe as separate
 * foods despite being told not to, fold the ones that actually appear in the
 * "made with..." clause back into one composite. A list of separate foods
 * (no recipe marker) is left untouched.
 */
function repairFlatRecipe(list: unknown[], text: string): unknown[] {
  const hasComposite = list.some((raw) => {
    if (!raw || typeof raw !== "object") return false;
    const value = raw as Record<string, unknown>;
    return (
      (Array.isArray(value.components) && value.components.length > 0) ||
      String(value.type ?? "").toLowerCase() === "composite"
    );
  });
  if (hasComposite) return list;

  const recipe = recipeLine(text);
  if (!recipe) return list;

  const clauseKey = normalizeText(recipe.clause);
  const components: Record<string, unknown>[] = [];
  const others: unknown[] = [];
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const value = raw as Record<string, unknown>;
    const name = String(value.name ?? "").trim();
    if (!name) continue;
    if (nameAppearsInClause(name, clauseKey)) components.push(value);
    else others.push(value);
  }
  if (components.length < 2) return list;

  const dishName = extractDishName(recipe.before);
  const dishKey = normalizeText(dishName);
  const keptOthers = others.filter((raw) => {
    const value = raw as Record<string, unknown>;
    const name = normalizeText(String(value.name ?? ""));
    return name !== dishKey && !dishKey.includes(name);
  });

  return [
    {
      type: "composite",
      name: dishName,
      eaten_grams: extractGrams(recipe.line, [/^\s*(\d+(?:[.,]\d+)?)\s*(gms|gm|kg|ml|g)\b/i]) ?? undefined,
      total_cooked_grams:
        extractGrams(recipe.line, [
          /(?:total\s+cooked(?:\s+(?:weight|yield))?|cooked\s+(?:weight|yield))\s*(?:of|is|=|:)?\s*(\d+(?:[.,]\d+)?)\s*(kg|gms|gm|ml|g)?/i
        ]) ?? undefined,
      confidence: 0.55,
      components: components.map((component) => ({
        name: component.name,
        grams: component.grams,
        state: component.state,
        per100g: component.per100g
      }))
    },
    ...keptOthers
  ];
}

function buildPer100g(source: Record<string, unknown>): NutrientMap {
  const per100g: NutrientMap = {};
  for (const key of NUTRIENT_KEYS) per100g[key] = cleanNumber(source[key]);
  if (!per100g.calories && (per100g.carbs || per100g.protein || per100g.fat)) {
    per100g.calories = Math.round(per100g.carbs * 4 + per100g.protein * 4 + per100g.fat * 9);
  }
  return per100g;
}

function normalizeComponent(raw: unknown): CompositeComponent | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const name = String(value.name ?? "").trim();
  if (!name) return null;
  const per100g = buildPer100g(
    (value.per100g ?? value.per_100g ?? value.nutrients ?? {}) as Record<string, unknown>
  );
  if (!per100g.calories) return null;

  const quantity = cleanNumber(value.quantity, 1) || 1;
  const unit = String(value.unit ?? "g").trim().toLowerCase() || "g";
  const unitGrams = (value.unit_grams ?? value.unitGrams ?? {}) as Record<string, unknown>;
  let grams = cleanNumber(value.grams);
  if (!grams) {
    const perUnit = cleanNumber(unitGrams[unit]);
    grams = perUnit ? perUnit * quantity : unit === "g" || unit === "ml" ? quantity : 100;
  }
  grams = Math.min(10000, Math.max(1, grams));

  return {
    name: name.slice(0, 120),
    grams: Math.round(grams * 10) / 10,
    state: value.state ? String(value.state).slice(0, 40) : null,
    per100g
  };
}

/**
 * A recipe is one loggable item, not one item per ingredient. The model gives
 * us the component list and the eaten portion; aggregateComposite does the
 * nutrient math so the totals are always internally consistent.
 */
function normalizeComposite(value: Record<string, unknown>, name: string): AiItem | null {
  const rawComponents = Array.isArray(value.components) ? value.components : [];
  const components = rawComponents
    .map(normalizeComponent)
    .filter((component): component is CompositeComponent => Boolean(component));
  if (!components.length) return null;

  const componentTotal = components.reduce((sum, component) => sum + component.grams, 0);
  const statedTotal = cleanNumber(
    value.total_cooked_grams ?? value.totalCookedGrams ?? value.total_cooked_weight
  );
  const estimatedYield = !statedTotal || statedTotal < 1;
  const totalCookedGrams = estimatedYield ? Math.max(1, componentTotal) : statedTotal;

  const aliases = Array.isArray(value.aliases)
    ? value.aliases.map((alias) => String(alias).trim()).filter(Boolean).slice(0, 8)
    : [];

  const aggregated = aggregateComposite({
    name: name.slice(0, 120),
    components,
    totalCookedGrams,
    eatenGrams: cleanNumber(value.eaten_grams ?? value.eatenGrams ?? value.portion_grams),
    eatenFraction: cleanNumber(value.eaten_fraction ?? value.eatenFraction),
    confidence: Math.min(1, Math.max(0, cleanNumber(value.confidence, estimatedYield ? 0.45 : 0.7))),
    aliases,
    estimatedYield
  });

  return {
    name: aggregated.name,
    brand: value.brand ? String(value.brand).slice(0, 80) : null,
    quantity: aggregated.grams,
    unit: "g",
    grams: aggregated.grams,
    state: null,
    per100g: aggregated.per100g,
    unit_grams: { g: 1 },
    default_unit: "g",
    aliases: aggregated.aliases,
    confidence: aggregated.confidence,
    notes: aggregated.notes
  };
}

export function normalizeItem(raw: unknown): AiItem | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const name = String(value.name ?? "").trim();
  if (!name) return null;

  const isComposite =
    (Array.isArray(value.components) && value.components.length > 0) ||
    String(value.type ?? "").toLowerCase() === "composite";
  if (isComposite) {
    const composite = normalizeComposite(value, name);
    if (composite) return composite;
  }

  const per100g = buildPer100g(
    (value.per100g ?? value.per_100g ?? value.nutrients ?? {}) as Record<string, unknown>
  );
  if (!per100g.calories) return null;

  const quantity = cleanNumber(value.quantity, 1) || 1;
  const unit = String(value.unit ?? "g").trim() || "g";
  const unitGramsSource = (value.unit_grams ?? value.unitGrams ?? {}) as Record<string, unknown>;
  const unitGrams: Record<string, number> = {};
  for (const [key, val] of Object.entries(unitGramsSource)) {
    const grams = cleanNumber(val);
    if (grams > 0) unitGrams[key.toLowerCase()] = grams;
  }
  let grams = cleanNumber(value.grams);
  if (!grams) grams = unitGrams[unit.toLowerCase()] ? unitGrams[unit.toLowerCase()] * quantity : quantity === Number(quantity) && unit === "g" ? quantity : 100;
  grams = Math.min(10000, Math.max(1, grams));

  const aliases = Array.isArray(value.aliases)
    ? value.aliases.map((alias) => String(alias).trim()).filter(Boolean).slice(0, 8)
    : [];

  return {
    name: name.slice(0, 120),
    brand: value.brand ? String(value.brand).slice(0, 80) : null,
    quantity,
    unit: unit.slice(0, 24),
    grams: Math.round(grams * 10) / 10,
    state: value.state ? String(value.state).slice(0, 40) : null,
    per100g,
    unit_grams: unitGrams,
    default_unit: String(value.default_unit ?? unit).slice(0, 24),
    aliases,
    confidence: Math.min(1, Math.max(0, cleanNumber(value.confidence, 0.6))),
    notes: value.notes ? String(value.notes).slice(0, 240) : null
  };
}

export function parseModelJson(text: string, sourceText = ""): AiItem[] {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "")
    .trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start === -1 || end === -1) throw new Error("The AI returned an unreadable response.");
    parsed = JSON.parse(cleaned.slice(start, end + 1));
  }
  const root = parsed as Record<string, unknown> | unknown[];
  const list = Array.isArray(root)
    ? root
    : Array.isArray((root as Record<string, unknown>).items)
      ? ((root as Record<string, unknown>).items as unknown[])
      : Array.isArray((root as Record<string, unknown>).foods)
        ? ((root as Record<string, unknown>).foods as unknown[])
        : [];
  const sourceList = sourceText ? repairFlatRecipe(list, sourceText) : list;
  const items = sourceList.map(normalizeItem).filter((item): item is AiItem => Boolean(item));
  if (!items.length) throw new Error("No foods were recognised in that description.");
  return items;
}

async function callGemini(env: Env, text: string) {
  if (!env.GEMINI_API_KEY) throw new Error("Gemini key is not configured.");
  const model = env.GEMINI_MODEL || "gemini-2.5-flash-lite";
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: "user", parts: [{ text: `Parse this meal:\n${text}` }] }],
        generationConfig: {
          temperature: 0.15,
          maxOutputTokens: 2048,
          responseMimeType: "application/json"
        }
      })
    }
  );
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Gemini ${response.status}: ${body.slice(0, 220)}`);
  }
  const data = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const output = data.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
  return { items: parseModelJson(output, text), provider: `gemini:${model}` };
}

async function callGroq(env: Env, text: string) {
  if (!env.GROQ_API_KEY) throw new Error("Groq key is not configured.");
  const model = env.GROQ_MODEL || "openai/gpt-oss-20b";
  const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${env.GROQ_API_KEY}`
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      max_tokens: 2048,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: `Parse this meal:\n${text}` }
      ]
    })
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Groq ${response.status}: ${body.slice(0, 220)}`);
  }
  const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const output = data.choices?.[0]?.message?.content ?? "";
  return { items: parseModelJson(output, text), provider: `groq:${model}` };
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function restHeaders(env: Env, secret = false) {
  const key = secret ? secretKey(env) : publishableKey(env);
  return {
    apikey: key,
    authorization: `Bearer ${key}`,
    "content-type": "application/json"
  };
}

async function getUser(request: Request, env: Env) {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const response = await fetch(`${supabaseUrl(env)}/auth/v1/user`, {
    headers: { apikey: publishableKey(env), authorization: `Bearer ${token}` }
  });
  if (!response.ok) return null;
  return (await response.json()) as { id: string; email?: string };
}

async function getCached(env: Env, key: string) {
  const response = await fetch(
    `${supabaseUrl(env)}/rest/v1/parse_cache?key=eq.${encodeURIComponent(key)}&expires_at=gt.${encodeURIComponent(new Date().toISOString())}&select=payload,provider&limit=1`,
    { headers: restHeaders(env, true) }
  );
  if (!response.ok) return null;
  const rows = (await response.json()) as Array<{ payload: { items: AiItem[] }; provider: string | null }>;
  return rows[0] ? { ...rows[0].payload, provider: rows[0].provider ?? "cache" } : null;
}

async function putCache(env: Env, key: string, payload: unknown, provider: string) {
  await fetch(`${supabaseUrl(env)}/rest/v1/parse_cache`, {
    method: "POST",
    headers: { ...restHeaders(env, true), prefer: "resolution=merge-duplicates" },
    body: JSON.stringify({
      key,
      payload,
      provider,
      expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
    })
  });
}

async function getUsage(env: Env, userId: string, date: string) {
  const response = await fetch(
    `${supabaseUrl(env)}/rest/v1/ai_usage?user_id=eq.${userId}&usage_date=eq.${date}&select=requests&limit=1`,
    { headers: restHeaders(env, true) }
  );
  if (!response.ok) return 0;
  const rows = (await response.json()) as Array<{ requests: number }>;
  return rows[0]?.requests ?? 0;
}

async function recordUsage(env: Env, userId: string, date: string, requests: number, provider: string) {
  await fetch(`${supabaseUrl(env)}/rest/v1/ai_usage`, {
    method: "POST",
    headers: { ...restHeaders(env, true), prefer: "resolution=merge-duplicates" },
    body: JSON.stringify([{ user_id: userId, usage_date: date, requests: requests + 1, provider }])
  });
}

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  const { request, env } = context;
  try {
    if (!serverReady(env)) {
      return json(
        {
          error:
            "The server is missing Supabase configuration. Add SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY and SUPABASE_SECRET_KEY in Cloudflare Pages, then redeploy.",
          code: "server_not_configured"
        },
        503
      );
    }

    const user = await getUser(request, env);
    if (!user) return json({ error: "Please sign in again." }, 401);

    const body = (await request.json().catch(() => ({}))) as { text?: string; date?: string; timezone?: string; fresh?: boolean };
    const text = String(body.text ?? "").trim();
    if (text.length < 2) return json({ error: "Describe what you ate first." }, 400);
    if (text.length > 1200) return json({ error: "That description is too long. Try fewer items at once." }, 400);

    const normalized = normalizeText(text);
    // v4 adds composite/recipe aggregation. A `fresh` request is an explicit
    // user refresh: skip the read, but replace the cache entry with the new
    // result.
    const key = await sha256(`v4:${normalized}`);
    const cached = body.fresh ? null : await getCached(env, key);
    if (cached) return json({ ...cached, cached: true });

    const geminiReady = Boolean(env.GEMINI_API_KEY?.trim());
    const groqReady = Boolean(env.GROQ_API_KEY?.trim());
    if (!geminiReady && !groqReady) {
      return json(
        {
          error:
            "AI is not configured. Add GEMINI_API_KEY or GROQ_API_KEY in Cloudflare Pages, then redeploy. Known foods and manual entry still work.",
          code: "ai_not_configured"
        },
        503
      );
    }

    const requestedDate = String(body.date ?? "");
    const date = /^\d{4}-\d{2}-\d{2}$/.test(requestedDate)
      ? requestedDate
      : localDate(String(body.timezone || "Asia/Kolkata"));
    const limit = Number(env.AI_DAILY_LIMIT_PER_USER ?? env.AI_DAILY_LIMIT ?? "30") || 30;
    const used = await getUsage(env, user.id, date);
    if (used >= limit) {
      return json({ error: `You have used all ${limit} AI parses for today. Cached foods and manual entry still work.` }, 429);
    }

    let result: { items: AiItem[]; provider: string } | null = null;
    const errors: string[] = [];
    if (geminiReady) {
      try {
        result = await callGemini(env, text);
      } catch (error) {
        errors.push(error instanceof Error ? error.message : "Gemini failed");
      }
    }
    if (!result && groqReady) {
      try {
        result = await callGroq(env, text);
      } catch (error) {
        errors.push(error instanceof Error ? error.message : "Groq failed");
      }
    }
    if (!result) {
      console.error("AI parse failed", errors);
      return json(
        {
          error: "The AI could not read that meal right now. Try again in a minute or add it manually.",
          code: "ai_failed",
          detail: errors.join(" | ").slice(0, 300)
        },
        502
      );
    }

    const payload = { items: result.items, provider: result.provider };
    await Promise.all([
      putCache(env, key, payload, result.provider),
      recordUsage(env, user.id, date, used, result.provider)
    ]);
    return json({ ...payload, cached: false });
  } catch (error) {
    console.error(error);
    return json({ error: "Could not parse that meal. Try again in a moment." }, 500);
  }
};
