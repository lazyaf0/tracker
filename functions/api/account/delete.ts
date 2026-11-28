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

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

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

export const onRequestPost = async (context: { request: Request; env: Env }) => {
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

    const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Please sign in again." }, 401);

    const userResponse = await fetch(`${supabaseUrl(env)}/auth/v1/user`, {
      headers: { apikey: publishableKey(env), authorization: `Bearer ${token}` }
    });
    if (!userResponse.ok) return json({ error: "Your session has expired. Sign in again." }, 401);
    const user = (await userResponse.json()) as { id: string };

    const deleteResponse = await fetch(`${supabaseUrl(env)}/auth/v1/admin/users/${user.id}`, {
      method: "DELETE",
      headers: {
        apikey: secretKey(env),
        authorization: `Bearer ${secretKey(env)}`
      }
    });
    if (!deleteResponse.ok) {
      const body = await deleteResponse.text();
      console.error("Account delete failed", deleteResponse.status, body);
      return json({ error: "The account could not be deleted. Try again or contact the admin." }, 502);
    }

    return json({ ok: true });
  } catch (error) {
    console.error(error);
    return json({ error: "Could not delete the account." }, 500);
  }
};
