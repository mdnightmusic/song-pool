const MOST = 2.2e6; /* 45 seconds of sound, as text */
export function door(answer) {
  return async (request, env) => {
    const from = request.headers.get("Origin") || "", ours = String(env.ORIGINS || "").split(/\s+/).includes(from), h = { Vary: "Origin", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...(ours ? { "Access-Control-Allow-Origin": from } : {}) }, say = (status, body = {}) => new Response(JSON.stringify(body), { status, headers: { ...h, "Content-Type": "application/json" } });
    if (!from || !ours) return say(403); if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: { ...h, "Access-Control-Allow-Methods": "POST", "Access-Control-Allow-Headers": "Authorization, Content-Type", "Access-Control-Max-Age": "86400" } });
    if (request.method !== "POST") return say(405); if (Number(request.headers.get("Content-Length") || 0) > MOST) return say(413);
    let body; try { const t = await request.text(); if (t.length > MOST) return say(413); body = JSON.parse(t); } catch (_) { return say(400); }
    try { const a = await answer(env, { token: (/^Bearer (\S+)$/.exec(request.headers.get("Authorization") || "") || [])[1] || "", body }); console.log(JSON.stringify({ did: a.did, ...(a.secs ? { secs: a.secs } : {}) })); return say(a.status, a.body); }
    catch (e) { console.log(JSON.stringify({ trouble: String(e && e.message).slice(0, 80) })); return say(502); }
  };
}
