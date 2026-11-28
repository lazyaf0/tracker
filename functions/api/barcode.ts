type Env = {
  SUPABASE_URL?: string;
  VITE_SUPABASE_URL?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  SUPABASE_ANON_KEY?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  SUPABASE_SECRET_KEY?: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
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

type OffProduct = {
  product_name?: string;
  brands?: string;
  serving_size?: string;
  serving_quantity?: number | string;
  image_url?: string;
  nutriments?: Record<string, number | string | undefined>;
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

function number(value: unknown) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

function per100gFromOff(nutriments: Record<string, number | string | undefined>) {
  const energyKcal =
    number(nutriments["energy-kcal_100g"]) || number(nutriments["energy-kcal"]) || number(nutriments.energy_100g) / 4.184;
  return {
    calories: Math.round(energyKcal),
    carbs: number(nutriments.carbohydrates_100g),
    protein: number(nutriments.proteins_100g),
    fat: number(nutriments.fat_100g),
    fiber: number(nutriments.fiber_100g),
    sugar: number(nutriments.sugars_100g),
    added_sugar: number(nutriments["added-sugars_100g"]),
    sugar_alcohol: number(nutriments["sugar-alcohol_100g"]),
    saturated_fat: number(nutriments["saturated-fat_100g"]),
    trans_fat: number(nutriments["trans-fat_100g"]),
    polyunsaturated_fat: number(nutriments["polyunsaturated-fat_100g"]),
    monounsaturated_fat: number(nutriments["monounsaturated-fat_100g"]),
    cholesterol_mg: number(nutriments.cholesterol_100g) * 1000,
    sodium_mg: number(nutriments.sodium_100g) * 1000 || number(nutriments.salt_100g) * 400,
    calcium_mg: number(nutriments.calcium_100g) * 1000,
    iron_mg: number(nutriments.iron_100g) * 1000,
    potassium_mg: number(nutriments.potassium_100g) * 1000,
    vitamin_a_iu: number(nutriments["vitamin-a_100g"]) * 1000,
    vitamin_c_mg: number(nutriments["vitamin-c_100g"]) * 1000,
    vitamin_d_iu: number(nutriments["vitamin-d_100g"]) * 1000
  };
}

function restHeaders(env: Env) {
  const key = secretKey(env);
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
  return (await response.json()) as { id: string };
}

export const onRequestGet = async (context: { request: Request; env: Env }) => {
  const { request, env } = context;
  try {
    if (!supabaseUrl(env) || !publishableKey(env) || !secretKey(env)) {
      return json(
        {
          error: "The server is missing Supabase configuration. Add the Cloudflare Pages variables and redeploy.",
          code: "server_not_configured"
        },
        503
      );
    }
    const user = await getUser(request, env);
    if (!user) return json({ error: "Please sign in again." }, 401);

    const code = new URL(request.url).searchParams.get("code")?.trim();
    if (!code || !/^\d{6,14}$/.test(code)) return json({ error: "Enter a valid barcode number." }, 400);

    const cachedResponse = await fetch(
      `${supabaseUrl(env)}/rest/v1/foods?barcode=eq.${encodeURIComponent(code)}&or=(is_public.eq.true,owner_id.eq.${user.id})&select=*&limit=1`,
      { headers: restHeaders(env) }
    );
    if (cachedResponse.ok) {
      const rows = (await cachedResponse.json()) as Array<{
        name: string;
        brand: string | null;
        serving_name: string | null;
        serving_grams: number | null;
        per100g: Record<string, number>;
      }>;
      const food = rows[0];
      if (food && number(food.per100g?.calories) > 0) {
        return json({
          barcode: code,
          name: food.name,
          brand: food.brand,
          serving_name: food.serving_name,
          serving_grams: food.serving_grams,
          per100g: food.per100g
        });
      }
    }

    const offResponse = await fetch(
      `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,brands,serving_size,serving_quantity,image_url,nutriments`,
      {
        headers: {
          "user-agent": "Tracker/1.0 (https://tracker.lazyaf.party; contact@lazyaf.party)",
          accept: "application/json"
        }
      }
    );

    if (!offResponse.ok) {
      if (offResponse.status === 404) return json({ error: "Product not found in Open Food Facts." }, 404);
      return json({ error: "Open Food Facts is unavailable right now. Add the food manually." }, 502);
    }

    const off = (await offResponse.json()) as { status?: number; product?: OffProduct };
    if (!off.product || (off.status !== undefined && off.status !== 1)) {
      return json({ error: "Product not found in Open Food Facts." }, 404);
    }

    const product = off.product;
    const per100g = per100gFromOff(product.nutriments ?? {});
    if (!product.product_name || per100g.calories <= 0) {
      return json({ error: "This product is listed, but its nutrition data is incomplete. Add it manually." }, 422);
    }

    const servingQuantity = number(product.serving_quantity) || null;
    const payload = {
      barcode: code,
      name: product.product_name,
      brand: product.brands || null,
      serving_name: product.serving_size || null,
      serving_grams: servingQuantity,
      per100g,
      image_url: product.image_url || null
    };

    await fetch(`${supabaseUrl(env)}/rest/v1/foods`, {
      method: "POST",
      headers: { ...restHeaders(env), prefer: "return=minimal" },
      body: JSON.stringify({
        owner_id: null,
        name: product.product_name.slice(0, 160),
        brand: (product.brands || "").slice(0, 100) || null,
        barcode: code,
        serving_name: product.serving_size || null,
        serving_grams: servingQuantity,
        default_unit: "serving",
        unit_grams: servingQuantity ? { serving: servingQuantity } : {},
        per100g,
        source: "openfoodfacts",
        confidence: 0.8,
        is_public: true,
        is_verified: false
      })
    }).catch(() => undefined);

    return json(payload);
  } catch (error) {
    console.error(error);
    return json({ error: "Could not look up that barcode. Try again." }, 500);
  }
};
