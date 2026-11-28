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
};

function present(value: string | undefined) {
  return Boolean(value && value.trim());
}

export const onRequestGet = async ({ env }: { env: Env }) => {
  const supabaseUrl = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const publishable = env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY;
  const secret = env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
  const gemini = present(env.GEMINI_API_KEY);
  const groq = present(env.GROQ_API_KEY);

  return new Response(
    JSON.stringify({
      ok: Boolean(supabaseUrl && publishable && secret),
      service: "tracker",
      time: new Date().toISOString(),
      supabase: {
        ok: Boolean(supabaseUrl && publishable && secret),
        url: present(supabaseUrl),
        publishableKey: present(publishable),
        secretKey: present(secret)
      },
      ai: {
        gemini,
        groq,
        ready: gemini || groq,
        geminiModel: env.GEMINI_MODEL || "gemini-2.5-flash-lite",
        groqModel: env.GROQ_MODEL || "openai/gpt-oss-20b"
      }
    }),
    {
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
    }
  );
};
