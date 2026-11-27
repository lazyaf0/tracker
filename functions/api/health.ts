export const onRequestGet = async () =>
  new Response(JSON.stringify({ ok: true, service: "tracker" }), {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
  });
