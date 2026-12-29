// ../tmp/competition-create-gate.ts
import { Actor, ActorError } from "base44:runtime/actors";

// src/lib/competitionReleaseAuthority.js
var key = (v) => typeof v === "string" && /^[A-Za-z0-9_-]{1,160}$/.test(v);
var deny = (status, message) => Object.assign(Error(message), { status, known: true });
var ENGINE = "shared_competition_v1";
var formats = ["Round Robin", "Compass Draw"];
var exactly = (row, q) => Object.entries(q).every(([k, v]) => row?.[k] === v);
var current = (r, now) => r?.status === "active" && (!r.starts_at || Number.isFinite(Date.parse(r.starts_at)) && Date.parse(r.starts_at) <= now) && (!r.ends_at || Number.isFinite(Date.parse(r.ends_at)) && Date.parse(r.ends_at) > now);
var fail = (s, m) => {
  throw deny(s, m);
};
async function exactRows(table, q, limit = 2) {
  const r = await table.filter(q, "id", limit);
  if (!Array.isArray(r) || r.length >= limit || r.some((x) => !exactly(x, q))) fail(409, "Exact records require review.");
  return r;
}
async function exactOne(table, q) {
  const a = await exactRows(table, q);
  return a[0] ?? null;
}
async function eventContext(e, user, tournamentId, now = Date.now()) {
  if (!key(user?.id) || !key(tournamentId) || !key(user.active_tenant_id) || !key(user.active_club_id) || user.role !== "admin" && user.approval_status !== "approved") fail(403, "Verified club access required.");
  const q = { id: tournamentId, tenant_id: user.active_tenant_id, host_club_id: user.active_club_id };
  const tournament = await exactOne(e.Tournament, q);
  if (!tournament || tournament.competition_engine !== ENGINE || !formats.includes(tournament.format)) fail(404, "Native competition not available.");
  if (tournament.status === "Cancelled") fail(409, "Competition is cancelled.");
  const scope = { tenant_id: q.tenant_id, club_id: q.host_club_id, tournament_id: q.id };
  const policy = await exactOne(e.TenantAccessPolicy, { tenant_id: scope.tenant_id });
  if (user.role !== "admin" && policy && policy.enforcement_mode !== "legacy_full_access") fail(403, "Competition entitlement requires review.");
  if (user.role === "admin") return { role: "admin", scope, tournament };
  const grants = await exactRows(e.ClubUserAccess, { tenant_id: scope.tenant_id, club_id: scope.club_id, user_id: user.id }, 51);
  if (grants.some((g) => ["suspended", "revoked"].includes(g.status))) fail(403, "Club access revoked.");
  const active2 = grants.filter((g) => current(g, now));
  if (active2.length !== 1) fail(403, "Exact active club access required.");
  const grant = active2[0];
  if (grant.permission_bundle === "club_admin" && user.active_club_role === "club_admin") return { role: "admin", scope, tournament };
  const host = await exactRows(e.TournamentUserAccess, { tenant_id: scope.tenant_id, tournament_id: tournamentId, user_id: user.id }, 11);
  if (host.some((g) => ["suspended", "revoked"].includes(g.status))) fail(403, "Event access revoked.");
  if (host.filter((g) => g.tournament_club_id === scope.club_id && current(g, now) && ["event_host", "event_manager"].includes(g.role)).length === 1) return { role: "host", scope, tournament };
  if (grant.permission_bundle !== "member" || grant.relationship_type !== "member" || !key(grant.person_id) || !key(grant.player_id)) fail(403, "Verified participant link required.");
  const person = await exactOne(e.Person, { tenant_id: scope.tenant_id, id: grant.person_id, linked_user_id: user.id });
  const player = await exactOne(e.Player, { tenant_id: scope.tenant_id, club_id: scope.club_id, id: grant.player_id, person_id: grant.person_id });
  if (!person || !player || !eligible(player)) fail(403, "Verified participant link required.");
  return { role: "player", scope, tournament, playerId: player.id, personId: person.id };
}
function eligible(p) {
  return p?.status === "Active" && p.relationship_status === "active" && ["member", "guest", "booking_only"].includes(p.relationship_type) && key(p.id) && String(p.full_name || "").trim().length > 0;
}

// src/lib/competitionStateCodec.js
var utf8 = new TextEncoder();

// src/lib/kotcV2Domain.js
var KOTC_RULES_VERSION = "1.2.0";
var SESSION_STATUSES = Object.freeze([
  "draft",
  "ready",
  "in_progress",
  "paused",
  "completed",
  "finalised",
  "abandoned",
  "cancelled"
]);
var ROUND_STATUSES = Object.freeze([
  "proposed",
  "confirmed",
  "started",
  "completed",
  "superseded",
  "abandoned"
]);
var MATCH_STATUSES = Object.freeze([
  "scheduled",
  "in_progress",
  "completed",
  "retired",
  "abandoned",
  "not_played"
]);
var PARTICIPANT_STATUSES = Object.freeze([
  "registered",
  "confirmed",
  "present",
  "late_not_arrived",
  "temporarily_unavailable",
  "voluntary_rest",
  "injured",
  "leaving_early",
  "left",
  "no_show",
  "withdrawn",
  "replaced"
]);
var SESSION_TRANSITIONS = Object.freeze({
  draft: ["ready", "cancelled"],
  ready: ["in_progress", "cancelled"],
  in_progress: ["paused", "completed", "abandoned"],
  paused: ["in_progress", "completed", "abandoned"],
  completed: ["finalised", "in_progress"],
  finalised: [],
  abandoned: [],
  cancelled: []
});
var ROUND_TRANSITIONS = Object.freeze({
  proposed: ["confirmed", "superseded", "abandoned"],
  confirmed: ["started", "superseded", "abandoned"],
  started: ["completed", "abandoned"],
  completed: [],
  superseded: [],
  abandoned: []
});
var DEFAULT_FAIRNESS_POLICY = Object.freeze({
  version: KOTC_RULES_VERSION,
  avoidConsecutiveFairnessBench: true,
  avoidSecondFairnessBenchUntilCycleComplete: true,
  protectJustReturnedFromFairnessBench: true,
  maxOneFairnessBenchPerSessionWhereAchievable: true,
  voluntaryRestEarnsFairnessCredit: false,
  temporaryAbsenceEarnsFairnessCredit: false,
  injuryEarnsFairnessCredit: false,
  recentHistoryScope: "template_series",
  recentHistorySessionCount: 4,
  court1TenurePriorityAfterRounds: 2,
  minimiseLadderDisruptionAsTieBreak: true
});
var DEFAULT_LEADERBOARD_POLICY = Object.freeze({
  version: KOTC_RULES_VERSION,
  rankingFields: ["points", "wins", "score_difference", "points_for", "court1_wins", "final_court_rank", "court1_rounds", "seed_rank"],
  doublesAwards: {
    gold: [1, 2],
    silver: [3, 4],
    bronze: [5, 6]
  },
  singlesAwards: {
    gold: [1],
    silver: [2],
    bronze: [3]
  },
  court1ChampionsSeparateRecognition: true,
  court1ChampionsRule: "winning_pair_final_completed_court1_match",
  exactTieFallback: "seed_rank_then_stable_display_order"
});

// src/lib/kotcV2Phases.js
var PAIR_SOURCES = Object.freeze(["preselected", "pair_at_transition", "host_select_at_transition"]);

// src/lib/competitionHostAccess.js
var key2 = (v) => typeof v === "string" && /^[A-Za-z0-9_-]{1,160}$/.test(v);
var active = (r, now) => r?.status === "active" && (!r.starts_at || Date.parse(r.starts_at) <= now) && (!r.ends_at || Date.parse(r.ends_at) > now);
var fail2 = (status, error) => ({ status, body: { success: false, error } });
var ok = (body) => ({ status: 200, body: { success: true, ...body } });
async function nativeHostAccess({ e, user, input, clock = Date.now }) {
  try {
    if (!input || !["host_options", "host_set"].includes(input.action) || Object.keys(input).some((k) => !["action", "tournamentId", "targetUserId", "enabled"].includes(k))) return fail2(400, "Invalid host access request.");
    const ctx = await eventContext(e, user, input.tournamentId, clock());
    if (ctx.role !== "admin") return fail2(403, "Club administrator access required.");
    const { tenant_id, club_id, tournament_id } = ctx.scope, now = clock(), table = e.TournamentUserAccess, base = { tenant_id, tournament_id, tournament_club_id: club_id };
    if (input.action === "host_set") {
      if (!key2(input.targetUserId) || typeof input.enabled !== "boolean" || input.targetUserId === user.id) return fail2(400, "Choose another verified account.");
      const q = { ...base, user_id: input.targetUserId, role: "event_host" }, prior = await exactOne(table, q);
      if (prior?.status === "revoked" && !input.enabled || !prior && !input.enabled) return ok({ alreadyApplied: true, enabled: false });
      if (input.enabled) {
        if (ctx.tournament.status === "Completed") return fail2(409, "Completed competition cannot appoint a new host.");
        const grants = await exactRows(e.ClubUserAccess, { tenant_id, club_id, user_id: input.targetUserId }, 51), target = await exactOne(e.User, { id: input.targetUserId });
        if (!target || target.approval_status !== "approved" || target.role === "admin" || grants.some((g) => ["revoked", "suspended"].includes(g.status)) || grants.filter((g) => active(g, now)).length !== 1) return fail2(403, "Selected account is not an approved club member.");
      }
      if (prior && prior.status === (input.enabled ? "active" : "revoked") && (!input.enabled || active(prior, now))) return ok({ alreadyApplied: true, enabled: input.enabled });
      const patch = { status: input.enabled ? "active" : "revoked", ...input.enabled ? { starts_at: new Date(now).toISOString(), ends_at: null } : {} };
      try {
        if (prior) await table.updateMany({ id: prior.id, ...q, status: prior.status }, { $set: patch });
        else await table.create({ ...q, ...patch });
      } catch {
      }
      const verified = await exactOne(table, q);
      if (!verified || verified.status !== patch.status || input.enabled && !active(verified, now)) return fail2(503, "Host access save not verified. Retry the same selection.");
      return ok({ enabled: input.enabled });
    }
    if (Object.keys(input).length !== 2) return fail2(400, "Invalid host list request.");
    const [clubGrants, eventGrants] = await Promise.all([exactRows(e.ClubUserAccess, { tenant_id, club_id }, 501), exactRows(table, base, 501)]);
    const ids = [...new Set(clubGrants.filter((g) => active(g, now) && !clubGrants.some((x) => x.user_id === g.user_id && ["revoked", "suspended"].includes(x.status))).map((g) => g.user_id))].filter((id) => id !== user.id && key2(id));
    const users = [];
    for (let i = 0; i < ids.length; i += 100) {
      const part = ids.slice(i, i + 100), batch = await e.User.filter({ id: { $in: part } }, "id", 101);
      if (!Array.isArray(batch) || batch.length >= 101 || batch.some((u) => !part.includes(u.id))) return fail2(409, "Host account inventory requires review.");
      users.push(...batch);
    }
    const hosts = eventGrants.filter((g) => g.role === "event_host" && active(g, now));
    const options = users.filter((u) => u.approval_status === "approved" && u.role !== "admin" && clubGrants.filter((g) => g.user_id === u.id && active(g, now)).length === 1).map((u) => ({ id: u.id, name: String(u.full_name || u.name || "Approved account").slice(0, 120), enabled: hosts.some((g) => g.user_id === u.id) })).sort((a, b) => a.name.localeCompare(b.name));
    return ok({ options, orphanHosts: hosts.filter((g) => !options.some((o) => o.id === g.user_id)).map((g) => ({ id: g.user_id, name: "Previously appointed account", enabled: true })) });
  } catch (err) {
    return fail2(err?.known ? err.status : 503, err?.known ? err.message : "Host access unavailable. Retry after a short pause.");
  }
}

// src/lib/competitionCreate.js
var key3 = (v) => typeof v === "string" && /^[A-Za-z0-9_-]{1,160}$/.test(v);
var date = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && (/* @__PURE__ */ new Date(v + "T00:00:00Z")).toISOString().slice(0, 10) === v;
var validGrant = (g, now) => g.status === "active" && (!g.starts_at || Date.parse(g.starts_at) <= now) && (!g.ends_at || Date.parse(g.ends_at) > now);
var fail3 = (status, error) => ({ status, body: { success: false, error } });
var ok2 = (t) => ({ status: 200, body: { success: true, tournament: { id: t.id, name: t.name, format: t.format, competition_engine: t.competition_engine, status: t.status } } });
var digest = async (v) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(v)))), (b) => b.toString(16).padStart(2, "0")).join("");
function normalizeCreate(input) {
  const allowed = ["action", "operationId", "name", "format", "mode", "location", "venueId", "startDate", "endDate", "description", "maxPlayers"];
  if (!input || Object.keys(input).some((k) => !allowed.includes(k)) || input.action !== "create" || !key3(input.operationId) || !formats.includes(input.format) || !["Singles", "Fixed Partners", "Random Partners"].includes(input.mode) || input.format === "Compass Draw" && input.mode === "Random Partners") throw Error("Choose a supported competition format.");
  const text = (x, max) => typeof x === "string" && x.trim().length <= max ? x.trim() : null;
  const name = text(input.name, 120), location = text(input.location ?? "", 160), description = text(input.description ?? "", 2e3);
  if (!name || location === null || description === null || input.venueId != null && !key3(input.venueId) || input.startDate && !date(input.startDate) || input.endDate && !date(input.endDate) || input.startDate && input.endDate && input.endDate < input.startDate || input.maxPlayers != null && (!Number.isInteger(input.maxPlayers) || input.maxPlayers < 4 || input.maxPlayers > 32)) throw Error("Review competition details.");
  return { name, format: input.format, partnership_type: input.mode, location, description, ...input.venueId ? { venue_id: input.venueId } : {}, ...input.startDate ? { start_date: input.startDate } : {}, ...input.endDate ? { end_date: input.endDate } : {}, ...input.maxPlayers != null ? { max_players: input.maxPlayers } : {} };
}
async function createNativeCompetition({ e, storage, user, input, clock = Date.now }) {
  try {
    if (!key3(user?.id) || !key3(user.active_tenant_id) || !key3(user.active_club_id) || user.role !== "admin" && (user.approval_status !== "approved" || user.active_club_role !== "club_admin")) return fail3(403, "Club administrator access required.");
    let fields;
    try {
      fields = normalizeCreate(input);
    } catch (e2) {
      return fail3(400, e2.message);
    }
    const scope = { tenant_id: user.active_tenant_id, host_club_id: user.active_club_id };
    if (user.role !== "admin") {
      const policy = await exactOne(e.TenantAccessPolicy, { tenant_id: scope.tenant_id });
      if (policy && policy.enforcement_mode !== "legacy_full_access") return fail3(403, "Competition entitlement requires review.");
      const grants = await exactRows(e.ClubUserAccess, { tenant_id: scope.tenant_id, club_id: scope.host_club_id, user_id: user.id }, 51);
      if (grants.some((g) => ["revoked", "suspended"].includes(g.status)) || grants.filter((g) => validGrant(g, clock()) && g.permission_bundle === "club_admin").length !== 1) return fail3(403, "Current club administrator grant required.");
    }
    if (fields.venue_id && !await exactOne(e.Venue, { id: fields.venue_id, tenant_id: scope.tenant_id, club_id: scope.host_club_id, status: "active" })) return fail3(403, "Choose a venue belonging to this club.");
    const creationKey = await digest([scope, user.id, input.operationId]), hash = await digest(fields);
    const q = { ...scope, competition_engine: ENGINE, competition_creation_key: creationKey };
    let saved = await storage.get("competition-create-v1");
    if (saved && (!key3(saved.creationKey) || saved.creationKey !== creationKey || saved.hash !== hash)) return fail3(409, "Creation request changed; open the saved competition.");
    const lookup = () => exactOne(e.Tournament, q);
    let t = await lookup();
    const valid = (t2) => t2 && t2.competition_creation_key === creationKey && Object.entries(fields).every(([k, v]) => t2[k] === v) && t2.counts_toward_leaderboard === false && t2.counts_toward_performance_analytics === false;
    if (t) {
      if (!saved || saved.hash !== hash || saved.id && saved.id !== t.id) return fail3(409, "Creation requires review.");
      if (!saved.id && !valid(t)) return fail3(409, "Saved draft requires review.");
      if (!saved.id) await storage.put("competition-create-v1", { ...saved, id: t.id });
      return ok2(t);
    }
    if (saved) return fail3(503, "Creation is held for review. Retry the exact saved request; no second event will be created.");
    await storage.put("competition-create-v1", { creationKey, hash, id: null });
    const read = await storage.get("competition-create-v1");
    if (read?.creationKey !== creationKey || read?.hash !== hash) return fail3(503, "Creation claim not verified.");
    try {
      await e.Tournament.create({ ...fields, ...q, status: "Draft", player_ids: [], partner_pairs: [], inter_club: false, counts_toward_leaderboard: false, counts_toward_performance_analytics: false, event_public_visible: false, event_member_visible: false, event_publish_status: "draft", event_booking_enabled: false, dupr_context_enabled: false });
    } catch {
    }
    t = await lookup();
    if (!valid(t)) return fail3(503, "Creation is held for exact recovery. Do not start a second request.");
    await storage.put("competition-create-v1", { creationKey, hash, id: t.id });
    return ok2(t);
  } catch (e2) {
    if (e2?.known) return fail3(e2.status, e2.message);
    if (e2?.status === 429) return fail3(503, "Service temporarily busy; recover the exact saved request.");
    return fail3(503, "Competition creation unavailable; check the saved request.");
  }
}

// ../tmp/competition-create-gate.ts
var CompetitionCreateGate = class extends Actor {
  static callable = ["create", "hostAccess"];
  #tail = Promise.resolve();
  async handleConnect(conn) {
    conn.reject(4003, "Use signed-in booking requests.");
  }
  async hostAccess(args, { identity }) {
    if (identity?.type !== "service" || !args?.user || !args?.input) throw new ActorError(403, "Verified service access required.");
    const job = this.#tail.then(() => nativeHostAccess({ e: this.client.asServiceRole.entities, user: args.user, input: args.input }));
    this.#tail = job.catch(() => {
    });
    return job;
  }
  async create(args, { identity }) {
    if (identity?.type !== "service" || !args?.user || !args?.input) throw new ActorError(403, "Verified service access required.");
    const job = this.#tail.then(() => createNativeCompetition({ storage: this.storage, e: this.client.asServiceRole.entities, user: args.user, input: args.input }));
    this.#tail = job.catch(() => {
    });
    return job;
  }
};
export {
  CompetitionCreateGate as default
};
