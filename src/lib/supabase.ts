import { createClient } from "@supabase/supabase-js";

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim();
const publishableKey = (
  (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined) ||
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)
)?.trim();

export const isSupabaseConfigured = Boolean(url && publishableKey);

export const supabase = createClient(url || "https://example.supabase.co", publishableKey || "public-anon-key", {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    flowType: "pkce"
  },
  global: {
    headers: {
      "x-application-name": "tracker"
    }
  }
});

export const APP_URL = (import.meta.env.VITE_APP_URL as string | undefined)?.trim() || window.location.origin;
export const VAPID_PUBLIC_KEY = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined)?.trim() || "";

export function authHeaders(session: { access_token: string } | null) {
  return session ? { Authorization: `Bearer ${session.access_token}` } : {};
}
