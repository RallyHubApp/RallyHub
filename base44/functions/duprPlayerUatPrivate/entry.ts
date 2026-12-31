// ../tmp/dupr-player-private-ZmJG10/entry.ts
import { createClientFromRequest } from "npm:@base44/sdk@0.8.48";

// ../tmp/dupr-player-private-ZmJG10/uatCore.ts
var UAT_PARTNER = "https://uat.mydupr.com/api";
var UAT_PUBLIC = "https://api.uat.dupr.gg";
var UAT_LOGIN = "https://uat.dupr.gg";
var encoder = new TextEncoder();
function classifyDuprResponse(status, body) {
  return status >= 200 && status < 300 && body?.status !== "FAILURE";
}
async function duprRequest(url, opts = {}) {
  const dest = new URL(url);
  if (dest.protocol !== "https:" || ![new URL(UAT_PARTNER).host, new URL(UAT_PUBLIC).host].includes(dest.host))
    throw Error("DUPR UAT destination rejected");
  const headers = { Accept: "application/json" };
  if (opts.token) headers.Authorization = "Bearer " + opts.token;
  if (opts.refreshToken) headers["x-refresh-token"] = opts.refreshToken;
  if (opts.body !== void 0) headers["Content-Type"] = "application/json";
  const response = await (opts.fetcher || fetch)(dest.toString(), {
    method: opts.method || "GET",
    headers,
    ...opts.body !== void 0 ? { body: JSON.stringify(opts.body) } : {},
    signal: AbortSignal.timeout(1e4)
  });
  const data = await response.json().catch(() => ({ status: "FAILURE", message: "Invalid provider response" }));
  if (!classifyDuprResponse(response.status, data)) {
    const error = new Error("DUPR UAT rejected request");
    error.status = response.status;
    error.providerMessage = String(data?.message || data?.error || "").slice(0, 600);
    error.requestId = response.headers.get("x-request-id");
    throw error;
  }
  return data;
}
function basicDuprIdentity(body) {
  const record = body?.results?.[0];
  const id = record?.duprId;
  if (body?.status !== "SUCCESS" || typeof id !== "string" || !/^\w{6,12}$/.test(id))
    throw Error("DUPR identity verification failed");
  return { duprId: id, displayName: String(record?.fullName || "").slice(0, 100) };
}
function entitled(value, tier = "basic") {
  const response = value?.result || value;
  const subscriptions = Array.isArray(response?.subscriptions) ? response.subscriptions : [response];
  const codes = new Set(subscriptions.flatMap((subscription) => Array.isArray(subscription?.entitlements?.tournaments) ? subscription.entitlements.tournaments : []));
  return codes.has("BASIC_L1") && (tier === "basic" || codes.has(tier === "premium" ? "PREMIUM_L1" : "VERIFIED_L1"));
}
async function aesKey(secret) {
  if (secret.length < 16) throw Error("DUPR token protection not configured");
  const raw = await crypto.subtle.digest("SHA-256", encoder.encode("rallyhub-dupr-uat-tokens-v1:" + secret));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
function b64(bytes) {
  return btoa(String.fromCharCode(...bytes));
}
async function sealTokens(value, secret) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(secret), encoder.encode(JSON.stringify(value))));
  return b64(iv) + "." + b64(ciphertext);
}

// ../tmp/dupr-player-private-ZmJG10/playerSecrets.ts
function tokenSecret() {
  const key = Deno.env.get("DUPR_CLIENT_SECRET") || "";
  if (!key) throw Error("Missing secret");
  return key;
}
async function partnerToken() {
  const key = Deno.env.get("DUPR_CLIENT_KEY") || "", secret = Deno.env.get("DUPR_CLIENT_SECRET") || "";
  if (!key || !secret) throw Error("Missing credentials");
  const res = await fetch(UAT_PARTNER + "/auth/v1.0/token", { method: "POST", headers: { "x-authorization": btoa(key + ":" + secret), Accept: "application/json" }, signal: AbortSignal.timeout(1e4) });
  const obj = await res.json().catch(() => ({}));
  const token = obj.token ?? obj.accessToken ?? obj.result?.token ?? obj.result?.accessToken;
  if (!res.ok || typeof token !== "string") throw Error("Partner authentication failed");
  return token;
}

// ../tmp/dupr-player-private-ZmJG10/playerUat.ts
var json = (value, status = 200) => Response.json(value, { status });
var stamp = () => (/* @__PURE__ */ new Date()).toISOString();
var table = (b) => b.asServiceRole.entities.DuprPlayerUatLink;
function publicPlayerLink(row) {
  if (row?.status !== "connected") return { connected: false };
  let rating = {};
  try {
    rating = JSON.parse(row.rating_snapshot_json || "{}");
  } catch {
  }
  return {
    connected: true,
    duprId: row.dupr_id,
    verifiedAt: row.verified_at,
    eligible: row.eligible === true,
    subscribed: row.webhook_subscribed === true,
    singles: rating.singles ?? null,
    doubles: rating.doubles ?? null,
    ratingUpdatedAt: row.rating_observed_at ?? null
  };
}
// Read only the latest authenticated UAT webhook audit for this verified player's identity.
// No tokens, raw payloads or other players' ratings leave this function.
async function publicPlayerLinkWithAudit(row, b) {
  const view = publicPlayerLink(row);
  if (!view.connected || !row.dupr_id) return view;
  try {
    const events = await b.asServiceRole.entities.DuprRatingUatAudit.filter(
      { provider_id: row.dupr_id, topic: "RATING" }, "-observed_at", 20
    );
    const verified = Date.parse(row.verified_at || "");
    const current = Date.parse(view.ratingUpdatedAt || "");
    for (const event of events || []) {
      const time = Date.parse(event.observed_at || "");
      if (event.provider_id !== row.dupr_id || event.topic !== "RATING" ||
          !/^[a-f0-9]{64}$/.test(event.event_id || "") ||
          !Number.isFinite(time) || time > Date.now() + 300000 ||
          (Number.isFinite(verified) && time < verified) ||
          (Number.isFinite(current) && time <= current)) continue;
      let rating;
      try { rating = JSON.parse(event.raw_json || "{}").rating; } catch { continue; }
      if (!rating || typeof rating !== "object") continue;
      const read = v => v == null || (typeof v === "string" && ["", "null"].includes(v.trim().toLowerCase())) ? null :
        (typeof v === "number" || typeof v === "string") && Number.isFinite(Number(v)) &&
        Number(v) >= 1 && Number(v) <= 8 ? Number(v) : NaN;
      const singles = read(rating.singles), doubles = read(rating.doubles);
      if (Number.isNaN(singles) || Number.isNaN(doubles) || (singles == null && doubles == null)) continue;
      return { ...view, singles, doubles, ratingUpdatedAt: new Date(time).toISOString() };
    }
  } catch {
    // The existing saved snapshot remains available if audit retrieval fails.
  }
  return view;
}

function acceptsPlayerTokens(body) {
  return typeof body?.accessToken === "string" && typeof body?.refreshToken === "string" && body.accessToken.length > 0 && body.accessToken.length <= 8e3 && body.refreshToken.length > 0 && body.refreshToken.length <= 8e3;
}
async function handlePlayerUat(action, body, b, user, deps = { request: duprRequest, secret: tokenSecret, partner: partnerToken }) {
  if (!action.startsWith("uat_player_")) return null;
  if (!user?.id) return json({ success: false, error: "Sign in to RallyHub first" }, 401);
  let stage = "profile_lookup";
  try {
    if (action === "uat_player_start") {
      const key = Deno.env.get("DUPR_CLIENT_KEY") || "";
      if (!key) return json({ success: false, error: "DUPR UAT is not configured" }, 503);
      return json({ success: true, environment: "uat", url: UAT_LOGIN + "/login-external-app/" + btoa(key) });
    }
    const t = table(b);
    const own = await t.filter({ owner_user_id: user.id }, "-created_date", 3);
    if (!Array.isArray(own) || own.length > 1) return json({ success: false, error: "Duplicate player links require review" }, 409);
    const row = own[0];
    if (action === "uat_player_status") return json({ success: true, environment: "uat", ...await publicPlayerLinkWithAudit(row, b) });
    if (action === "uat_player_connect") {
      if (!acceptsPlayerTokens(body)) return json({ success: false, error: "DUPR sign-in tokens required" }, 400);
      stage = "identity_verification";
      const id = basicDuprIdentity(await deps.request(UAT_PUBLIC + "/public/user/info", { token: body.accessToken })).duprId;
      stage = "subscription_verification";
      const entitlement = await deps.request(UAT_PUBLIC + "/subscription/active", { method: "POST", token: body.accessToken });
      const eligible = entitled(entitlement);
      stage = "link_conflict_check";
      const conflicts = await t.filter({ dupr_id: id, status: "connected" }, "-verified_at", 3);
      if (conflicts.some((r) => r.owner_user_id !== user.id))
        return json({ success: false, error: "This DUPR identity is already linked to another RallyHub account" }, 409);
      if (row?.status === "connected" && row.dupr_id !== id)
        return json({ success: false, error: "A different DUPR account is already linked" }, 409);
      stage = "token_protection";
      const update = {
        owner_user_id: user.id,
        dupr_id: id,
        status: "connected",
        verified_at: stamp(),
        eligible,
        entitlement_verified_at: stamp(),
        encrypted_token_pair: await sealTokens({ accessToken: body.accessToken, refreshToken: body.refreshToken }, deps.secret()),
        token_expires_at: new Date(Date.now() + 7 * 864e5).toISOString(),
        refresh_expires_at: new Date(Date.now() + 30 * 864e5).toISOString(),
        webhook_subscribed: row?.dupr_id === id && row?.webhook_subscribed === true
      };
      stage = "link_save";
      const saved = row ? await t.update(row.id, update) : await t.create(update);
      return json({ success: true, environment: "uat", ...publicPlayerLink(saved) });
    }
    if (action === "uat_player_subscribe") {
      if (row?.status !== "connected") return json({ success: false, error: "Connect your DUPR account first" }, 409);
      if (!row.webhook_subscribed) {
        stage = "partner_authentication";
        const token = await deps.partner();
        stage = "rating_subscription";
        await deps.request(UAT_PARTNER + "/user/v1.0/subscribe/webhook-event", {
          method: "POST",
          token,
          body: { duprIds: [row.dupr_id], topic: "RATING" }
        });
        await t.update(row.id, { webhook_subscribed: true });
      }
      return json({ success: true, environment: "uat", connected: true, subscribed: true });
    }
    return json({ success: false, error: "Unsupported player UAT action" }, 400);
  } catch (error) {
    const status = Number(error?.status || error?.response?.status || 0);
    const safeStatus = Number.isInteger(status) && status >= 400 && status <= 599 ? status : 0;
    const kind = typeof error?.name === "string" && /^[A-Za-z]{1,40}$/.test(error.name) ? error.name : "UnknownError";
    console.warn("dupr_private_uat_failure action=" + action + " stage=" + stage + " upstream_status=" + safeStatus + " kind=" + kind);
    const messages = {
      profile_lookup: "Could not read your RallyHub player link. No new link was saved.",
      identity_verification: "DUPR could not verify this test sign-in. No player link was saved.",
      subscription_verification: "DUPR subscription verification failed. No player link was saved.",
      link_conflict_check: "Could not check existing player links. No player link was saved.",
      token_protection: "Could not securely protect the test credentials. No player link was saved.",
      link_save: "Could not confirm the private player link was saved. Check status before reconnecting.",
      partner_authentication: "DUPR test partner authentication failed. The player link may already be saved.",
      rating_subscription: "Rating notifications could not be enabled. The player link may already be saved."
    };
    return json({ success: false, error: (messages[stage] || "Private UAT unavailable") + (safeStatus ? " (UAT-" + stage + " HTTP " + safeStatus + ")" : " (UAT-" + stage + ")") }, 502);
  }
}

// ../tmp/dupr-player-private-ZmJG10/entry.ts
var allowed = /* @__PURE__ */ new Set(["6a0b5afd3f4b9681265a1398", "6a0de66260b54416bd777a3f", "6a9be1af04aedc25ea278f43", "6aaae83ea45008d56dcb9c6a"]);
Deno.serve(async (req) => {
  if (req.method !== "POST") return Response.json({ success: false, error: "POST required" }, { status: 405 });
  try {
    const sdk = createClientFromRequest(req);
    const user = await sdk.auth.me().catch(() => null);
    if (!user?.id || !allowed.has(user.id)) return Response.json({ success: false, error: "Private UAT tester access required" }, { status: 403 });
    const text = await req.text();
    if (text.length > 2e4) return Response.json({ success: false, error: "Request too large" }, { status: 413 });
    const body = JSON.parse(text);
    if (!["uat_player_status", "uat_player_start", "uat_player_connect", "uat_player_subscribe"].includes(body?.action)) return Response.json({ success: false, error: "Unsupported private UAT action" }, { status: 400 });
    return await handlePlayerUat(body.action, body, sdk, user) ?? Response.json({ success: false, error: "Unavailable" }, { status: 503 });
  } catch {
    return Response.json({ success: false, error: "Private UAT unavailable" }, { status: 503 });
  }
});
