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

const NUTRIENT_KEYS = [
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

const SYSTEM_PROMPT = `You are a nutrition parser for an Indian calorie tracker. Convert the user's meal description into structured food items.

Return ONLY a JSON object with this shape:
{"items":[{"name":"boiled egg","brand":null,"quantity":2,"unit":"egg","grams":100,"state":"boiled","per100g":{"calories":155,"carbs":1.1,"protein":13,"fat":11,"fiber":0,"sugar":1.1,"added_sugar":0,"sugar_alcohol":0,"saturated_fat":3.3,"trans_fat":0,"polyunsaturated_fat":1.4,"monounsaturated_fat":4.1,"cholesterol_mg":373,"sodium_mg":124,"calcium_mg":50,"iron_mg":1.2,"potassium_mg":126,"vitamin_a_iu":520,"vitamin_c_mg":0,"vitamin_d_iu":87},"unit_grams":{"egg":50,"piece":50},"default_unit":"egg","aliases":["egg","eggs","boiled egg"],"confidence":0.9,"notes":null}]}

Critical rules:
- Every nutrient value MUST be per 100 grams of the food, never for the portion eaten. grams is the edible weight of this portion.
- Estimate Indian foods and home-cooked dishes realistically. For a composite dish with no stated ingredients or percentages, give one mixed dish and its per-100g values.
- If a composite dish gives a total weight and an ingredient percentage, split it into its stated components. Example: "200g soya and potato sabji with 80% soya" means 160g cooked soya + 40g cooked potato. Do not also return the sabji, and do not return 200g of dry soya.
- For a split dish, the component grams MUST add up to the stated total. Use the same cooked/raw state for the weight and the per-100g values.
- Never convert a cooked weight into a dry weight unless the user explicitly says dry. Never add ingredients, sides, garnishes or brands the user did not mention.
- Never return both a dish and its components. Never return the same ingredient twice.
- Use cooked/raw state when the user says it. "3 eggs boiled" means state="boiled", quantity=3, unit="egg", grams=150.
- Preserve the cut and bone state. "chicken bone in" is bone-in chicken, not chicken breast; "mutton curry" is not "lamb chops". If the exact cut is not in a reference database, estimate the named food rather than substituting a different one.
- unit_grams maps common count units to grams: egg=50, chapati/roti=40, idli=50, dosa=90, banana=118, apple=180, slice=30, scoop=30, cup=240 (or the real food density), tbsp=15, tsp=5.
- If quantity is in grams or ml, grams equals that quantity. If the user names a count, use unit_grams.
- Include realistic fiber, sugar, sodium and fat detail for the food. Never invent absurd precision.
- confidence is 0 to 1. Use 0.35-0.6 for regional/composite foods you are unsure about.
- aliases should include the singular, plural and common Indian names when relevant.
- Return JSON only. No markdown, no explanation.`;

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

function normalizeItem(raw: unknown): AiItem | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const name = String(value.name ?? "").trim();
  if (!name) return null;
  const per100gSource = (value.per100g ?? value.per_100g ?? value.nutrients ?? {}) as Record<string, unknown>;
  const per100g: Record<string, number> = {};
  for (const key of NUTRIENT_KEYS) per100g[key] = cleanNumber(per100gSource[key]);

  if (!per100g.calories && (per100g.carbs || per100g.protein || per100g.fat)) {
    per100g.calories = Math.round(per100g.carbs * 4 + per100g.protein * 4 + per100g.fat * 9);
  }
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

function parseModelJson(text: string): AiItem[] {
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
  const items = list.map(normalizeItem).filter((item): item is AiItem => Boolean(item));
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
  return { items: parseModelJson(output), provider: `gemini:${model}` };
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
  return { items: parseModelJson(output), provider: `groq:${model}` };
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
    // v3 invalidates old composite/fuzzy-match results. A `fresh` request is
    // an explicit user refresh: skip the read, but replace the cache entry
    // with the new result.
    const key = await sha256(`v3:${normalized}`);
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
