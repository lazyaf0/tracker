type Env = {
  SUPABASE_URL: string;
  SUPABASE_PUBLISHABLE_KEY: string;
  SUPABASE_SECRET_KEY: string;
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
}

export const onRequestPost = async (context: { request: Request; env: Env }) => {
  const { request, env } = context;
  try {
    const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
    if (!token) return json({ error: "Please sign in again." }, 401);

    const userResponse = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
      headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, authorization: `Bearer ${token}` }
    });
    if (!userResponse.ok) return json({ error: "Your session has expired. Sign in again." }, 401);
    const user = (await userResponse.json()) as { id: string };

    const deleteResponse = await fetch(`${env.SUPABASE_URL}/auth/v1/admin/users/${user.id}`, {
      method: "DELETE",
      headers: {
        apikey: env.SUPABASE_SECRET_KEY,
        authorization: `Bearer ${env.SUPABASE_SECRET_KEY}`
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
