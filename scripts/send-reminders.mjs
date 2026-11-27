import webpush from "web-push";

const {
  SUPABASE_URL,
  SUPABASE_SECRET_KEY,
  VAPID_PUBLIC_KEY,
  VAPID_PRIVATE_KEY,
  VAPID_SUBJECT = "mailto:noreply@mail.lazyaf.party"
} = process.env;

if (!SUPABASE_URL || !SUPABASE_SECRET_KEY || !VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
  console.error("Missing SUPABASE_URL, SUPABASE_SECRET_KEY, VAPID_PUBLIC_KEY or VAPID_PRIVATE_KEY.");
  process.exit(1);
}

webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

const headers = {
  apikey: SUPABASE_SECRET_KEY,
  authorization: `Bearer ${SUPABASE_SECRET_KEY}`,
  "content-type": "application/json"
};

function trackerDate(timezone, dayStartHour) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(new Date());
  const get = (type) => parts.find((part) => part.type === type)?.value ?? "00";
  const hour = Number(get("hour") === "24" ? "0" : get("hour"));
  const base = new Date(Date.UTC(Number(get("year")), Number(get("month")) - 1, Number(get("day")), 12));
  if (hour < dayStartHour) base.setUTCDate(base.getUTCDate() - 1);
  return { key: base.toISOString().slice(0, 10), hour };
}

const response = await fetch(
  `${SUPABASE_URL}/rest/v1/push_subscriptions?select=endpoint,p256dh,auth,user_id,profiles!push_subscriptions_user_id_fkey(timezone,day_start_hour,display_name)`,
  { headers }
);
if (!response.ok) {
  console.error("Could not load push subscriptions", response.status, await response.text());
  process.exit(1);
}

const subscriptions = await response.json();
let sent = 0;
let skipped = 0;
let removed = 0;

for (const subscription of subscriptions) {
  const profile = subscription.profiles;
  if (!profile) continue;
  const { key, hour } = trackerDate(profile.timezone || "Asia/Kolkata", profile.day_start_hour ?? 6);
  if (hour !== 20) {
    skipped += 1;
    continue;
  }

  const entriesResponse = await fetch(
    `${SUPABASE_URL}/rest/v1/log_entries?user_id=eq.${subscription.user_id}&local_date=eq.${key}&select=id&limit=1`,
    { headers }
  );
  if (entriesResponse.ok) {
    const entries = await entriesResponse.json();
    if (entries.length > 0) {
      skipped += 1;
      continue;
    }
  }

  try {
    await webpush.sendNotification(
      {
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth }
      },
      JSON.stringify({
        title: "Tracker",
        body: `A quick check-in, ${profile.display_name || "friend"} — have you logged today?`,
        url: "https://tracker.lazyaf.party/"
      })
    );
    await fetch(`${SUPABASE_URL}/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(subscription.endpoint)}`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ last_sent_at: new Date().toISOString() })
    });
    sent += 1;
  } catch (error) {
    const status = error?.statusCode;
    if (status === 404 || status === 410) {
      await fetch(`${SUPABASE_URL}/rest/v1/push_subscriptions?endpoint=eq.${encodeURIComponent(subscription.endpoint)}`, {
        method: "DELETE",
        headers
      });
      removed += 1;
    } else {
      console.error("Push failed", status || error?.message || error);
    }
  }
}

console.log(`Reminders: sent ${sent}, skipped ${skipped}, removed ${removed} stale subscription(s).`);
