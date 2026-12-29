// ../tmp/competition-read-production.ts
import { Actor, ActorError } from "base44:runtime/actors";

// src/lib/competitionReleaseAuthority.js
var key = (v) => typeof v === "string" && /^[A-Za-z0-9_-]{1,160}$/.test(v);
var deny = (status, message) => Object.assign(Error(message), { status, known: true });
var ENGINE = "shared_competition_v1";
var formats = ["Round Robin", "Compass Draw"];
var exactly = (row, q) => Object.entries(q).every(([k, v]) => row?.[k] === v);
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
function eligible(p) {
  return p?.status === "Active" && p.relationship_status === "active" && ["member", "guest", "booking_only"].includes(p.relationship_type) && key(p.id) && String(p.full_name || "").trim().length > 0;
}
async function nativeDirectory(e, scope) {
  const rows = await exactRows(e.Player, { tenant_id: scope.tenant_id, club_id: scope.club_id }, 501);
  return rows.filter(eligible).map((p) => ({ id: p.id, full_name: String(p.full_name).slice(0, 120), skill_rating: typeof p.skill_rating === "number" ? p.skill_rating : null, dupr_rating: typeof p.dupr_rating === "number" ? p.dupr_rating : null })).sort((a, b) => a.full_name.localeCompare(b.full_name, "en-IE"));
}

// src/lib/competitionStateCodec.js
var MAX_RAW = 512e3;
var MAX_FIELD = 18e3;
var PREFIX = "gz1:";
var utf8 = new TextEncoder();
var decode64 = (s) => {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(s) || s.length > MAX_FIELD) throw Error("Invalid compressed state");
  return Uint8Array.from(atob(s), (x) => x.charCodeAt(0));
};
async function collect(stream, limit) {
  const reader = stream.getReader(), chunks = [];
  let total = 0;
  try {
    for (; ; ) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel();
        throw Error("Stored competition exceeds safe limit");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const result = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    result.set(c, offset);
    offset += c.byteLength;
  }
  return result;
}
async function unpackCompetitionJSON(value) {
  if (typeof value !== "string") throw Error("Invalid competition field");
  if (!value.startsWith(PREFIX)) {
    if (utf8.encode(value).length > MAX_RAW) throw Error("Competition state exceeds safe capacity");
    return JSON.parse(value);
  }
  if (value.length > MAX_FIELD) throw Error("Compressed field exceeds capacity");
  const bytes = decode64(value.slice(PREFIX.length)), raw = await collect(new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip")), MAX_RAW);
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(raw));
}
var RECEIPT_LIMIT = 256;
async function unpackCompetitionReceipts(row) {
  const names = ["receipts_json", ...Array.from({ length: 7 }, (_, i) => "receipts_" + (i + 2) + "_json")], segments = await Promise.all(names.map((n) => unpackCompetitionJSON(row[n] ?? "[]")));
  if (segments.some((x) => !Array.isArray(x))) throw Error("Invalid receipt storage");
  const combined = segments.flat();
  if (combined.length > RECEIPT_LIMIT || new Set(combined.map((x) => x.id)).size !== combined.length) throw Error("Invalid receipt history");
  return combined;
}

// src/lib/roundRobinKnockout.js
var key2 = (ids) => JSON.stringify([...ids].sort());
var teamIds = (e) => [e.player1_id, e.player2_id].filter(Boolean);
var kval = (m) => !m.stage;
var completed = (m) => m.status === "Completed" && m.scores?.length === 1;
var signWinner = (m) => m.winner_team === "team1" ? 0 : m.winner_team === "team2" ? 1 : -1;
function roundRobinQualifierReview(state) {
  if (!state.playoff || state.playoff.phase !== "qualification") throw Error("No qualification draw awaiting knockout.");
  const qualifying = state.matches.filter(kval);
  if (!qualifying.length || qualifying.some((m) => !completed(m))) throw Error("Confirm every qualification result first.");
  const index = new Map(state.entries.map((e) => [key2(teamIds(e)), e.id]));
  const poolIds = state.poolEntries || [state.entries.map((e) => e.id)];
  const need = state.playoff.type === "all_places" ? 4 : poolIds.length === 1 ? 4 : 2;
  const results = qualifying.map((m) => {
    const a = index.get(key2(m.team1_player_ids)), b = index.get(key2(m.team2_player_ids)), win = signWinner(m), score = m.scores[0];
    const tied = score.team1 === score.team2;
    const servingDecision = tied && ["timed_10", "timed_15"].includes(state.matchFormat) && m.finishMethod === "timed_serving_tiebreak" && m.servingSideAtHorn === (win === 0 ? "A" : "B");
    if (!a || !b || a === b || win < 0 || !Number.isInteger(score.team1) || !Number.isInteger(score.team2) || Math.min(score.team1, score.team2) < 0 || (tied ? !servingDecision : (score.team1 > score.team2 ? 0 : 1) !== win)) throw Error("A qualification result needs review.");
    return { a, b, winner: win === 0 ? a : b, sa: score.team1, sb: score.team2 };
  });
  return poolIds.map((ids, i) => {
    const rows = ids.map((id) => {
      const g = results.filter((m) => m.a === id || m.b === id);
      if (g.length !== ids.length - 1 || g.some((m) => !ids.includes(m.a) || !ids.includes(m.b))) throw Error("Pool qualification is incomplete.");
      const forPoints = g.reduce((n, m) => n + (m.a === id ? m.sa : m.sb), 0), against = g.reduce((n, m) => n + (m.a === id ? m.sb : m.sa), 0);
      return { id, name: state.entries.find((e) => e.id === id).name, wins: g.filter((m) => m.winner === id).length, forPoints, against, pointDiff: forPoints - against };
    });
    for (const row of rows) {
      const cohort = new Set(rows.filter((r) => r.wins === row.wins).map((r) => r.id));
      row.headToHeadWins = results.filter((m) => cohort.has(m.a) && cohort.has(m.b) && m.winner === row.id).length;
      row.rankKey = [row.wins, row.headToHeadWins, row.pointDiff, row.forPoints].join("|");
    }
    rows.sort((a, b) => b.wins - a.wins || b.headToHeadWins - a.headToHeadWins || b.pointDiff - a.pointDiff || b.forPoints - a.forPoints || a.id.localeCompare(b.id));
    const requiresReview = rows.slice(0, need).some((r, j) => rows.some((other, k) => k !== j && other.rankKey === r.rankKey));
    return { pool: i + 1, qualifiers: need, requiresReview, rows };
  });
}
function roundRobinPodium(state) {
  if (state.playoff?.phase !== "complete") return null;
  const gold = state.matches.find((m) => m.id === "rr-ko-gold"), bronze = state.matches.find((m) => m.id === "rr-ko-bronze");
  if (!gold || !bronze || !completed(gold) || !completed(bronze)) return null;
  const finals = [gold, bronze];
  if (state.playoff.type === "all_places") {
    for (const id of ["rr-ko-fifth", "rr-ko-seventh"]) {
      const f = state.matches.find((m) => m.id === id);
      if (!f || !completed(f)) return null;
      finals.push(f);
    }
  }
  return finals.flatMap((f) => [f.knockoutEntryIds[signWinner(f)], f.knockoutEntryIds[1 - signWinner(f)]]).map((id, i) => ({ place: i + 1, id, name: state.entries.find((e) => e.id === id)?.name }));
}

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

// src/lib/roundRobinCompetition.js
var keys = (ids) => JSON.stringify([...ids].sort());
var shortText = (x) => String(x ?? "").trim();
function roundRobinStandings(state) {
  const rows = new Map(state.entries.map((p) => [keys([p.player1_id, p.player2_id].filter(Boolean)), { id: p.id, name: p.name, played: 0, wins: 0, losses: 0, pointsFor: 0, pointsAgainst: 0 }]));
  for (const m of state.matches.filter((m2) => m2.status === "Completed" && m2.scores.length && !m2.stage)) {
    const s = m.scores[0], side = (ids) => state.mode === "rotating" ? ids.map((id) => rows.get(keys([id]))) : [rows.get(keys(ids))];
    const a = side(m.team1_player_ids), b = side(m.team2_player_ids);
    if ([...a, ...b].some((r) => !r)) continue;
    for (const [group, scored, conceded, winner] of [[a, s.team1, s.team2, "team1"], [b, s.team2, s.team1, "team2"]]) {
      for (const r of group) {
        r.played++;
        r.pointsFor += scored;
        r.pointsAgainst += conceded;
        if (m.winner_team === winner) r.wins++;
        else r.losses++;
      }
    }
  }
  const sortRank = (list) => {
    const sorted = list.sort((a, b) => b.wins - a.wins || shortText(a.name).localeCompare(shortText(b.name), "en-IE"));
    let rank = 0;
    return sorted.map((r, i) => {
      if (!i || r.wins !== sorted[i - 1].wins) rank = i + 1;
      return { ...r, rank };
    });
  };
  if (state.poolCount > 1 && state.poolEntries) {
    const indexed = new Map([...rows.values()].map((r) => [r.id, r]));
    return state.poolEntries.flatMap((p, i) => sortRank(p.map((id) => ({ ...indexed.get(id), pool: i + 1 }))));
  }
  return sortRank([...rows.values()]);
}

// src/lib/sharedCompetitionControls.js
function sharedPlaces(s) {
  return s.format === "Compass Draw" ? s.placements?.map((p) => ({ place: p.rank, id: p.entryId, name: p.name })) ?? null : roundRobinPodium(s);
}

// src/lib/competitionReleaseEngine.js
function releaseProjection(s, role, playerId) {
  const placements = s ? sharedPlaces(s) : null;
  if (role === "player") {
    const own = s?.matches.filter((m) => [...m.team1_player_ids, ...m.team2_player_ids].includes(playerId)) ?? [];
    return { myMatches: own.map((m) => ({ id: m.id, round: m.round, stage: m.stage ?? null, section: m.section ?? null, court: m.court, status: m.status, team1: m.team1_names, team2: m.team2_names, score: m.scores[0] ?? null })), podium: placements?.map(({ place, name }) => ({ place, name })) ?? null };
  }
  let qualification = null;
  if (s?.playoff?.phase === "qualification" && s.matches.every((m) => m.status === "Completed")) qualification = roundRobinQualifierReview(s);
  return { state: s, qualification, podium: placements, standings: s?.format === "Round Robin" ? roundRobinStandings(s) : [] };
}

// src/lib/competitionReleaseService.js
var fail2 = (status, message) => {
  throw Object.assign(Error(message), { status, known: true });
};
var eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
async function unpack(row, ctx) {
  if (!row || row.engine !== ENGINE || row.init_lock !== ctx.tournament.competition_init_lock || row.id !== ctx.tournament.competition_state_id || !Number.isInteger(row.revision) || row.revision < 0) fail2(409, "Native competition link needs review.");
  let setup, state, receipts, consents;
  try {
    [setup, state, receipts, consents] = await Promise.all([unpackCompetitionJSON(row.setup_json), unpackCompetitionJSON(row.state_json), unpackCompetitionReceipts(row), unpackCompetitionJSON(row.consents_json)]);
  } catch {
    fail2(503, "Stored competition needs review.");
  }
  if (!Array.isArray(receipts) || receipts.length > 256 || !consents || typeof consents !== "object" || Array.isArray(consents) || !setup || state && (state.id !== ctx.tournament.id || state.status !== row.status) || !state && row.status !== "Draft") fail2(503, "Stored competition is inconsistent.");
  return { setup, state, receipts, consents };
}
function mirrorFields(saved) {
  const status = saved.state.status === "Completed" ? "Completed" : "In Progress";
  const pairs = saved.setup.mode === "Fixed Partners" ? saved.state.entries.map((p, i) => ({ player1_id: p.player1_id, player2_id: p.player2_id, pair_name: p.name, seed: i + 1 })) : [];
  return { status, format: saved.state.format, player_ids: saved.setup.playerIds, partner_pairs: pairs, partnership_type: saved.setup.mode === "Rotating Partners" ? "Random Partners" : saved.setup.mode, counts_toward_leaderboard: false, counts_toward_performance_analytics: false };
}
function mirrorNeeded(ctx, row, saved) {
  return !!saved.state && !Object.entries(mirrorFields(saved)).every(([k, v]) => eq(ctx.tournament[k], v));
}
async function view(e, ctx, row, { rehearsal, unpacked = null, directory = null }) {
  if (!row) {
    if (ctx.role === "player") fail2(403, "Competition fixtures not available.");
    return { role: ctx.role, tournamentId: ctx.tournament.id, notPrepared: true, format: ctx.tournament.format, rehearsal };
  }
  const p = unpacked ?? await unpack(row, ctx), base = { role: ctx.role, tournamentId: ctx.tournament.id, eventId: row.id, revision: row.revision, status: row.status, rehearsal, metadataPending: mirrorNeeded(ctx, row, p) };
  if (ctx.role === "player") {
    if (!p.setup.playerIds.includes(ctx.playerId)) fail2(403, "This account is not part of this competition.");
    return { ...base, ...releaseProjection(p.state, "player", ctx.playerId), consent: p.consents[ctx.playerId]?.accepted === true, duprReviewRequested: p.setup.duprReviewRequested };
  }
  const roster = p.state?.rosterSnapshot ?? [];
  return { ...base, setup: p.setup, roster: p.state ? roster : directory ?? await nativeDirectory(e, ctx.scope), ...releaseProjection(p.state, ctx.role, ctx.playerId) };
}

// src/lib/competitionReadBurst.js
var key3 = (v) => typeof v === "string" && /^[A-Za-z0-9_-]{1,160}$/.test(v);
var time = (r, now) => r?.status === "active" && (!r.starts_at || Number.isFinite(Date.parse(r.starts_at)) && Date.parse(r.starts_at) <= now) && (!r.ends_at || Number.isFinite(Date.parse(r.ends_at)) && Date.parse(r.ends_at) > now);
var fail3 = (status, error) => ({ status, body: { success: false, error } });
var ok = (body) => ({ status: 200, body: { success: true, ...body } });
var unique = (xs) => [...new Set(xs)];
var exact = (xs) => xs.length === 1 ? xs[0] : null;
var match = (r, q) => Object.entries(q).every(([k, v]) => r?.[k] === v);
var deny2 = () => fail3(403, "Verified club access required.");
var scopedFilter = async (table, q, keyField, ids, max) => {
  if (!ids.length) return [];
  const rows = await table.filter({ ...q, [keyField]: { $in: ids } }, "id", max);
  if (!Array.isArray(rows) || rows.length >= max || new Set(rows.map((r) => r.id)).size !== rows.length || rows.some((r) => !match(r, q) || !ids.includes(r[keyField]))) throw Error("Incomplete scoped read inventory");
  return rows;
};
function validBurstCaller(u, s) {
  return key3(u?.id) && key3(s?.tenant_id) && key3(s?.club_id) && key3(s?.tournament_id) && u.active_tenant_id === s.tenant_id && u.active_club_id === s.club_id && (u.role === "admin" || u.approval_status === "approved");
}
async function competitionReadBurst({ e, users, scope, clock = Date.now, rehearsal = false }) {
  if (!Array.isArray(users) || users.length < 1 || users.length > 32) return [];
  const out = new Array(users.length).fill(null), good = users.map((u, i) => validBurstCaller(u, scope) ? i : null).filter((i) => i !== null);
  for (let i = 0; i < users.length; i++) if (!good.includes(i)) out[i] = deny2();
  if (!good.length) return out;
  try {
    const tq = { id: scope.tournament_id, tenant_id: scope.tenant_id, host_club_id: scope.club_id };
    const tournament = await exactOne(e.Tournament, tq);
    if (!tournament || tournament.competition_engine !== ENGINE || !formats.includes(tournament.format)) {
      for (const i of good) out[i] = fail3(404, "Native competition not available.");
      return out;
    }
    if (tournament.status === "Cancelled") {
      for (const i of good) out[i] = fail3(409, "Competition is cancelled.");
      return out;
    }
    const now = clock(), ids = unique(good.filter((i) => users[i].role !== "admin").map((i) => users[i].id));
    const [policy, row, grants, eventGrants] = await Promise.all([
      exactOne(e.TenantAccessPolicy, { tenant_id: scope.tenant_id }),
      exactOne(e.CompetitionSession, scope),
      scopedFilter(e.ClubUserAccess, { tenant_id: scope.tenant_id, club_id: scope.club_id }, "user_id", ids, 501),
      scopedFilter(e.TournamentUserAccess, { tenant_id: scope.tenant_id, tournament_id: scope.tournament_id }, "user_id", ids, 321)
    ]);
    const contexts = /* @__PURE__ */ new Map(), participant = [];
    for (const i of good) {
      const u = users[i], ctx = { scope, tournament };
      if (u.role === "admin") {
        contexts.set(i, { ...ctx, role: "admin" });
        continue;
      }
      if (policy && policy.enforcement_mode !== "legacy_full_access") {
        out[i] = fail3(403, "Competition entitlement requires review.");
        continue;
      }
      const gs = grants.filter((g2) => g2.user_id === u.id), g = exact(gs.filter((g2) => time(g2, now)));
      if (gs.some((g2) => ["suspended", "revoked"].includes(g2.status)) || !g) {
        out[i] = deny2();
        continue;
      }
      if (g.permission_bundle === "club_admin" && u.active_club_role === "club_admin") {
        contexts.set(i, { ...ctx, role: "admin" });
        continue;
      }
      const hs = eventGrants.filter((h) => h.user_id === u.id);
      if (hs.some((h) => ["suspended", "revoked"].includes(h.status))) {
        out[i] = deny2();
        continue;
      }
      if (hs.filter((h) => h.tournament_club_id === scope.club_id && time(h, now) && ["event_host", "event_manager"].includes(h.role)).length === 1) {
        contexts.set(i, { ...ctx, role: "host" });
        continue;
      }
      if (g.permission_bundle !== "member" || g.relationship_type !== "member" || !key3(g.person_id) || !key3(g.player_id)) {
        out[i] = deny2();
        continue;
      }
      participant.push({ i, u, g, ctx });
    }
    const pids = unique(participant.map((x) => x.g.person_id)), playerIds = unique(participant.map((x) => x.g.player_id));
    const [people, players] = await Promise.all([
      scopedFilter(e.Person, { tenant_id: scope.tenant_id }, "id", pids, 33),
      scopedFilter(e.Player, { tenant_id: scope.tenant_id, club_id: scope.club_id }, "id", playerIds, 33)
    ]);
    for (const { i, u, g, ctx } of participant) {
      const p = exact(people.filter((p2) => p2.id === g.person_id && p2.linked_user_id === u.id)), player = exact(players.filter((p2) => p2.id === g.player_id && p2.person_id === g.person_id));
      if (!p || !player || !eligible(player)) {
        out[i] = deny2();
        continue;
      }
      contexts.set(i, { ...ctx, role: "player", playerId: player.id, personId: p.id });
    }
    const state = row && contexts.size ? await unpack(row, { scope, tournament }) : null;
    const directory = state && !state.state && [...contexts.values()].some((x) => x.role !== "player") ? await nativeDirectory(e, scope) : null;
    await Promise.all([...contexts].map(async ([i, ctx]) => {
      try {
        out[i] = ok(await view(e, ctx, row, { rehearsal, unpacked: state, directory }));
      } catch (err) {
        out[i] = err.known ? fail3(err.status, err.message) : fail3(503, "Competition unavailable.");
      }
    }));
    return out.map((x) => x ?? deny2());
  } catch (err) {
    for (const i of good) if (!out[i]) out[i] = err.known ? fail3(err.status, err.message) : fail3(503, "Competition temporarily unavailable. Refresh after a short pause.");
    return out;
  }
}
function makeReadBurstQueue(run, { delay = 400, max = 32, maxPending = 128 } = {}) {
  const queues = /* @__PURE__ */ new Map();
  return (scope, user) => {
    if (!validBurstCaller(user, scope)) return Promise.resolve(deny2());
    const k = JSON.stringify(scope);
    let q = queues.get(k);
    if (!q) {
      q = { scope, items: [], timer: null };
      queues.set(k, q);
    }
    if (q.items.length >= maxPending) return Promise.resolve(fail3(503, "Too many reads. Refresh after a short pause."));
    return new Promise((resolve) => {
      q.items.push({ user, resolve });
      if (q.timer == null) q.timer = setTimeout(flush, delay);
      function flush() {
        q.timer = null;
        const items = q.items.splice(0, max);
        if (q.items.length) q.timer = setTimeout(flush, delay);
        else queues.delete(k);
        Promise.resolve().then(() => run(scope, items.map((x) => x.user))).then((result) => {
          for (let i = 0; i < items.length; i++) items[i].resolve(result[i] ?? fail3(503, "Competition unavailable."));
        }).catch(() => {
          for (const x of items) x.resolve(fail3(503, "Competition unavailable."));
        });
      }
    });
  };
}

// ../tmp/competition-read-production.ts
var CompetitionReadBurst = class extends Actor {
  static callable = ["read"];
  #queue;
  async handleConnect(conn) {
    conn.reject(4003, "Use signed-in competition requests.");
  }
  async read(args, { identity }) {
    if (identity?.type !== "service" || !args?.scope || !args?.user) throw new ActorError(403, "Verified service access required.");
    this.#queue ??= makeReadBurstQueue((scope, users) => competitionReadBurst({ e: this.client.asServiceRole.entities, scope, users, rehearsal: false }));
    return this.#queue(args.scope, args.user);
  }
};
export {
  CompetitionReadBurst as default
};
