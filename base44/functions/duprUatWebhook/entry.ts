// base44/functions/duprUatWebhook/entry.ts
import { createClientFromRequest } from "npm:@base44/sdk@0.8.48";

// base44/functions/duprUatWebhook/ratingEnvelope.ts
function playerRatingSnapshot(message, previous, nowMs = Date.now()) {
  const inputTime = message?.timestamp;
  const raw = typeof inputTime === "string" && /^\d{10,13}$/.test(inputTime) ? Number(inputTime) : inputTime;
  let time = typeof raw === "number" ? raw < 1e12 ? raw * 1e3 : raw : typeof raw === "string" ? Date.parse(raw) : NaN;
  if (!Number.isFinite(time) || time <= 0 || time > nowMs + 3e5) return null;
  const old = previous ? Date.parse(previous) : NaN;
  if (Number.isFinite(old) && time <= old) return null;
  const r = message?.rating;
  if (!r || typeof r !== "object" || !("singles" in r) && !("doubles" in r)) return null;
  const read = (v) => v == null || (typeof v === "string" && ["", "null"].includes(v.trim().toLowerCase())) ? null : (typeof v === "number" || typeof v === "string") && Number.isFinite(Number(v)) && Number(v) >= 1 && Number(v) <= 8 ? Number(v) : NaN;
  const singles = read(r.singles), doubles = read(r.doubles);
  if (Number.isNaN(singles) || Number.isNaN(doubles)) return null;
  return { singles, doubles, observedAt: new Date(time).toISOString() };
}

// base44/functions/duprUatWebhook/entry.ts
Deno.serve(async (req) => {
  const secret = Deno.env.get("DUPR_UAT_WEBHOOK_KEY") || "";
  const clientId = Deno.env.get("DUPR_CLIENT_ID") || "";
  const clientKey = Deno.env.get("DUPR_CLIENT_KEY") || "";
  if (!secret || !clientId) return Response.json({ error: "UAT webhook not configured" }, { status: 503 });
  const provided = new URL(req.url).searchParams.get("key") || "";
  const enc = new TextEncoder();
  const a = enc.encode(provided), b = enc.encode(secret);
  let mismatch = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) mismatch |= (a[i] || 0) ^ (b[i] || 0);
  if (mismatch !== 0) return Response.json({ error: "Unauthorized" }, { status: 401 });
  if (req.method === "GET") return Response.json({ success: true, environment: "uat" });
  if (req.method !== "POST") return Response.json({ error: "Method not allowed" }, { status: 405 });
  let payload;
  try {
    payload = await req.json();
  } catch {
    return Response.json({ success: true, handshake: true });
  }
  if (typeof payload?.message === "string") {
    try {
      payload.message = JSON.parse(payload.message);
    } catch {
    }
  }
  if (payload?.message?.duprId != null) payload.message.duprId = String(payload.message.duprId);
  if (!["RATING", "RATING_SEED"].includes(payload?.event)) return Response.json({ success: true, handshake: true });
  const suppliedClientId = typeof payload?.clientId === "string" || typeof payload?.clientId === "number" ? String(payload.clientId).trim() : "";
  const matchesPartner = !!suppliedClientId && (suppliedClientId === clientId || !!clientKey && suppliedClientId === clientKey);
  if (!["RATING", "RATING_SEED"].includes(payload?.event) || typeof payload?.message?.duprId !== "string") {
    console.warn("DUPR UAT webhook skipped malformed rating envelope", JSON.stringify({ clientIdMatches: payload?.clientId === clientId, eventRecognised: ["RATING", "RATING_SEED"].includes(payload?.event), messageObject: !!payload?.message && typeof payload.message === "object", duprIdString: typeof payload?.message?.duprId === "string", topLevelKeys: Object.keys(payload || {}).filter((k) => ["clientId", "event", "message"].includes(k)), messageKeys: payload?.message && typeof payload.message === "object" ? Object.keys(payload.message).filter((k) => ["duprId", "rating", "metrics", "timestamp", "name"].includes(k)) : [] }));
    console.warn("DUPR_UAT_SAFE_DIAGNOSTIC " + JSON.stringify({ clientIdMatches: payload?.clientId === clientId, duprIdType: typeof payload?.message?.duprId, clientIdType: typeof payload?.clientId }));
    if (payload?.clientId !== clientId) console.warn("DUPR UAT diagnostic: CLIENT_ID_MISMATCH");
    if (typeof payload?.message?.duprId !== "string") console.warn("DUPR UAT diagnostic: DUPR_ID_NOT_STRING");
    const b2 = createClientFromRequest(req);
    const diagnostic = { clientIdMatches: payload?.clientId === clientId, eventRecognised: ["RATING", "RATING_SEED"].includes(payload?.event), messageObject: !!payload?.message && typeof payload.message === "object", duprIdString: typeof payload?.message?.duprId === "string" };
    await b2.asServiceRole.entities.DuprRatingUatAudit.create({ event_id: "diagnostic-" + crypto.randomUUID(), provider_id: "WEBHOOK_DIAGNOSTIC", topic: "REJECTED_ENVELOPE", observed_at: (/* @__PURE__ */ new Date()).toISOString(), connection_slot: "diagnostic", raw_json: JSON.stringify(diagnostic) }).catch(() => {
    });
    return Response.json({ success: true, ignored: true });
  }
  const msg = payload.message || {};
  if (!/^[A-Za-z0-9]{6,12}$/.test(String(msg.duprId))) {
    console.warn("DUPR UAT webhook skipped invalid test identity");
    return Response.json({ success: true, ignored: true });
  }
  const base44 = createClientFromRequest(req);
  const matched = await base44.asServiceRole.entities.DuprUatConnection.filter({ dupr_id: msg.duprId, status: "connected" }, "-verified_at", 10);
  const playerLinks = matchesPartner ? await base44.asServiceRole.entities.DuprPlayerUatLink.filter({ dupr_id: msg.duprId, status: "connected" }, "-verified_at", 3) : [];
  if (!matchesPartner) console.warn("DUPR_UAT_PLAYER_PARTNER_MISMATCH");
  if (matchesPartner && playerLinks.length !== 1) console.warn("DUPR_UAT_PLAYER_LINK_COUNT", playerLinks.length);
  if (!matched?.length && playerLinks.length !== 1) return Response.json({ success: true, ignored: true });
  const raw = JSON.stringify({ clientId: payload.clientId, event: payload.event, message: msg });
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(raw)));
  const digest = Array.from(bytes).map((x) => x.toString(16).padStart(2, "0")).join("");
  if (matchesPartner && playerLinks.length === 1) {
    const link = playerLinks[0], snapshot2 = playerRatingSnapshot(msg, link.rating_observed_at);
    if (snapshot2) {
      const updated = await base44.asServiceRole.entities.DuprPlayerUatLink.updateMany(
        { id: link.id, status: "connected", rating_observed_at: { $eq: link.rating_observed_at || null } },
        { $set: {
          rating_snapshot_json: JSON.stringify({ singles: snapshot2.singles, doubles: snapshot2.doubles }),
          rating_observed_at: snapshot2.observedAt,
          rating_event_id: digest
        } }
      );
      if (updated?.updated !== 1) {
        const current = await base44.asServiceRole.entities.DuprPlayerUatLink.filter({id: link.id, status:"connected"}, "id", 2);
        if (current.length !== 1 || !(Date.parse(current[0].rating_observed_at || "") >= Date.parse(snapshot2.observedAt))) {
          console.warn("DUPR_UAT_PLAYER_SNAPSHOT_WRITE_RETRY");
          return Response.json({success:false,error:"Rating update requires retry"},{status:503});
        }
      }
    } else {
      console.warn("DUPR_UAT_PLAYER_SNAPSHOT_INVALID_OR_OLD");
    }
  }
  const existing = await base44.asServiceRole.entities.DuprRatingUatAudit.filter({ event_id: digest }, "-created_date", 1);
  if (existing?.length) return Response.json({ success: true, duplicate: true });
  const rating = msg.rating || {};
  const number = (value) => {
    const n = Number(value);
    return value == null || value === "" || !Number.isFinite(n) ? void 0 : n;
  };
  const snapshot = {
    event_id: digest,
    provider_id: String(msg.duprId),
    topic: String(payload.event),
    observed_at: new Date(typeof msg.timestamp === "number" ? msg.timestamp * 1e3 : Date.now()).toISOString(),
    connection_slot: String(matched?.[0]?.test_slot || "player"),
    raw_json: JSON.stringify({ rating: msg.rating ?? null, metrics: msg.metrics ?? null }).slice(0, 16e3)
  };
  const singles = number(rating.singles), doubles = number(rating.doubles);
  if (singles !== void 0) snapshot.singles = singles;
  if (doubles !== void 0) snapshot.doubles = doubles;
  await base44.asServiceRole.entities.DuprRatingUatAudit.create(snapshot);
  return Response.json({ success: true, environment: "uat" });
});
