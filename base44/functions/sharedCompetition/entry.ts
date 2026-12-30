// ../tmp/sharedCompetition-production.ts
import { createClientFromRequest } from "npm:@base44/sdk@0.8.74";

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
async function nativeDirectory(e, scope) {
  const rows = await exactRows(e.Player, { tenant_id: scope.tenant_id, club_id: scope.club_id }, 501);
  return rows.filter(eligible).map((p) => ({ id: p.id, full_name: String(p.full_name).slice(0, 120), skill_rating: typeof p.skill_rating === "number" ? p.skill_rating : null, dupr_rating: typeof p.dupr_rating === "number" ? p.dupr_rating : null })).sort((a, b) => a.full_name.localeCompare(b.full_name, "en-IE"));
}

// src/lib/competitionStateCodec.js
var MAX_RAW = 512e3;
var MAX_FIELD = 18e3;
var THRESHOLD = 12e3;
var PREFIX = "gz1:";
var utf8 = new TextEncoder();
var encode64 = (bytes) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 4096) s += String.fromCharCode(...bytes.subarray(i, i + 4096));
  return btoa(s);
};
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
async function packCompetitionJSON(value) {
  const plain = JSON.stringify(value), raw = utf8.encode(plain);
  if (raw.length > MAX_RAW) throw Error("Competition state exceeds safe capacity");
  if (raw.length <= THRESHOLD) return plain;
  const zipped = await collect(new Blob([raw]).stream().pipeThrough(new CompressionStream("gzip")), MAX_FIELD);
  const result = PREFIX + encode64(zipped);
  if (utf8.encode(result).length > MAX_FIELD) throw Error("Competition state exceeds tested storage capacity");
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
async function packCompetitionReceipts(receipts) {
  if (!Array.isArray(receipts) || receipts.length > RECEIPT_LIMIT) throw Error("Competition receipt capacity exceeded");
  const fields = {};
  for (let i = 0; i < 8; i++) {
    const name = i === 0 ? "receipts_json" : "receipts_" + (i + 1) + "_json";
    fields[name] = await packCompetitionJSON(receipts.slice(i * 32, (i + 1) * 32));
  }
  return fields;
}
async function unpackCompetitionReceipts(row) {
  const names2 = ["receipts_json", ...Array.from({ length: 7 }, (_, i) => "receipts_" + (i + 2) + "_json")], segments = await Promise.all(names2.map((n) => unpackCompetitionJSON(row[n] ?? "[]")));
  if (segments.some((x) => !Array.isArray(x))) throw Error("Invalid receipt storage");
  const combined = segments.flat();
  if (combined.length > RECEIPT_LIMIT || new Set(combined.map((x) => x.id)).size !== combined.length) throw Error("Invalid receipt history");
  return combined;
}

// src/lib/drawEngine.js
function nextPow2(n) {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}
function seededSlots(size) {
  if (size === 1) return [1];
  const half = size / 2;
  const top = seededSlots(half);
  const bottom = top.map((s) => size + 1 - s);
  const result = [];
  for (let i = 0; i < top.length; i++) {
    result.push(top[i]);
    result.push(bottom[i]);
  }
  return result;
}
function makeMatch(tournamentId, entry1, entry2, round, matchNumber, section2 = "Main") {
  const isBye = !entry2;
  return {
    tournament_id: tournamentId,
    team1_player_ids: [entry1.player1_id, entry1.player2_id].filter(Boolean),
    team2_player_ids: entry2 ? [entry2.player1_id, entry2.player2_id].filter(Boolean) : [],
    team1_names: entry1.name,
    team2_names: entry2 ? entry2.name : "BYE",
    status: isBye ? "Completed" : "Scheduled",
    winner_team: isBye ? "team1" : void 0,
    round,
    match_number: matchNumber,
    scores: [],
    section: section2,
    // 'Main', 'Consolation', 'North', 'South', 'East', 'West'
    club_team1: entry1.club,
    club_team2: entry2?.club || ""
  };
}
function generateSingleElimination(tournamentId, entries) {
  const seeded = [...entries].sort((a, b) => (a.seed || 999) - (b.seed || 999));
  const size = nextPow2(seeded.length);
  const slots = seededSlots(size);
  const padded = [...seeded];
  while (padded.length < size) padded.push(null);
  const slotted = slots.map((s) => padded[s - 1] || null);
  const matches = [];
  let mNum = 1;
  for (let i = 0; i < slotted.length; i += 2) {
    const e1 = slotted[i];
    const e2 = slotted[i + 1];
    if (e1) {
      matches.push(makeMatch(tournamentId, e1, e2, 1, mNum++, "Main"));
    }
  }
  return matches;
}
function generateRoundRobin(tournamentId, entries) {
  const matches = [];
  let mNum = 1;
  const list = entries.length % 2 !== 0 ? [...entries, { id: "bye", name: "BYE", player1_id: null }] : [...entries];
  const n = list.length;
  const rounds = n - 1;
  const fixed = list[0];
  const rotating = list.slice(1);
  for (let r = 0; r < rounds; r++) {
    const roundEntries = [fixed, ...rotating];
    for (let i = 0; i < n / 2; i++) {
      const e1 = roundEntries[i];
      const e2 = roundEntries[n - 1 - i];
      if (e1.id !== "bye" && e2.id !== "bye") {
        matches.push(makeMatch(tournamentId, e1, e2, r + 1, mNum++, "Round Robin"));
      }
    }
    rotating.unshift(rotating.pop());
  }
  return matches;
}
function buildEntries(tournament, players) {
  if (tournament.partnership_type === "Fixed Partners" && tournament.partner_pairs?.length) {
    return tournament.partner_pairs.map((pair2) => {
      const p1 = players.find((p) => p.id === pair2.player1_id);
      const p2 = players.find((p) => p.id === pair2.player2_id);
      return {
        id: `pair_${pair2.player1_id}_${pair2.player2_id}`,
        name: pair2.pair_name || `${p1?.full_name || "?"} / ${p2?.full_name || "?"}`,
        club: pair2.club || "",
        seed: pair2.seed || null,
        player1_id: pair2.player1_id,
        player2_id: pair2.player2_id,
        is_pair: true
      };
    });
  }
  return (tournament.player_ids || []).map((id) => players.find((p) => p.id === id)).filter(Boolean).map((p) => ({
    id: p.id,
    name: p.full_name,
    club: p.club || "",
    seed: null,
    player1_id: p.id,
    player2_id: null,
    is_pair: false
  }));
}

// src/lib/roundRobinKnockout.js
var key2 = (ids3) => JSON.stringify([...ids3].sort());
var teamIds = (e) => [e.player1_id, e.player2_id].filter(Boolean);
var kval = (m) => !m.stage;
var completed = (m) => m.status === "Completed" && m.scores?.length === 1;
var signWinner = (m) => m.winner_team === "team1" ? 0 : m.winner_team === "team2" ? 1 : -1;
function validateRoundRobinPlayoff(entries, pools, type) {
  if (type == null || type === "none") return;
  if (type === "all_places") {
    if (pools.length !== 2 || !pools.every((p) => p.length === 4)) throw Error("All places requires two pools of four entries.");
    return;
  }
  if (type !== "semis_gold_bronze") throw Error("Choose a supported knockout format.");
  if (!(pools.length === 1 && entries.length >= 4 || pools.length === 2 && pools.every((p) => p.length >= 2))) throw Error("Semi-finals require one pool of at least four entries or two pools of at least two entries.");
}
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
  return poolIds.map((ids3, i) => {
    const rows = ids3.map((id) => {
      const g = results.filter((m) => m.a === id || m.b === id);
      if (g.length !== ids3.length - 1 || g.some((m) => !ids3.includes(m.a) || !ids3.includes(m.b))) throw Error("Pool qualification is incomplete.");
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
var pair = (state, id1, id2, stage, id, round, match_number) => {
  const a = state.entries.find((e) => e.id === id1), b = state.entries.find((e) => e.id === id2);
  if (!a || !b || a.id === b.id) throw Error("Invalid knockout entries.");
  return {
    id,
    tournament_id: state.id,
    round,
    match_number,
    team1_player_ids: teamIds(a),
    team2_player_ids: teamIds(b),
    team1_names: a.name,
    team2_names: b.name,
    section: stage,
    stage,
    status: "Scheduled",
    court: null,
    revision: 0,
    scores: [],
    knockoutEntryIds: [a.id, b.id]
  };
};
function generateRoundRobinSemis(state, command, clock) {
  const review2 = roundRobinQualifierReview(state);
  const choice = command.qualifierOrderByPool || {};
  const required = review2.some((p) => p.requiresReview), why = String(command.tieReason || "").trim();
  if (required && (!why || why.length > 300)) throw Error("Resolve tied qualification positions and record the reason before generating semi-finals.");
  const selected = review2.map((p) => {
    const ids3 = p.rows.map((r) => r.id);
    if (!p.requiresReview) return ids3.slice(0, p.qualifiers);
    const actual = choice[p.pool];
    if (!Array.isArray(actual) || actual.length !== ids3.length || new Set(actual).size !== ids3.length || actual.some((id) => !ids3.includes(id)))
      throw Error("Review the exact tied pool ordering.");
    const ranks = new Map(p.rows.map((r) => [r.id, r.rankKey]));
    if (actual.some((id, i) => ranks.get(id) !== ranks.get(ids3[i]))) throw Error("Only tied entries may change order.");
    return actual.slice(0, p.qualifiers);
  });
  const all = state.playoff.type === "all_places";
  const semifinalPairs = all ? [[selected[0][0], selected[1][1]], [selected[1][0], selected[0][1]], [selected[0][2], selected[1][3]], [selected[1][2], selected[0][3]]] : selected.length === 2 ? [[selected[0][0], selected[1][1]], [selected[1][0], selected[0][1]]] : [[selected[0][0], selected[0][3]], [selected[0][1], selected[0][2]]];
  const round = Math.max(...state.matches.map((m) => m.round)) + 1, n = state.matches.length;
  return {
    ...state,
    matches: [...state.matches, ...semifinalPairs.map(([a, b], i) => pair(state, a, b, all && i >= 2 ? "Places 5\u20138 semi-final" : "Semi-final", "rr-ko-semi-" + (i + 1), round, n + i + 1))],
    playoff: { ...state.playoff, phase: "semis", decision: { selected, qualificationReview: review2, tieReason: required ? why : null, confirmedAt: clock() } }
  };
}
function advanceRoundRobinPlayoffs(state) {
  if (!state.playoff) return state;
  if (state.playoff.phase === "semis") {
    const semis = state.matches.filter((m) => m.stage === "Semi-final");
    const lower = state.matches.filter((m) => m.stage === "Places 5\u20138 semi-final");
    const all = state.playoff.type === "all_places";
    if (semis.length !== 2 || semis.some((m) => !completed(m)) || all && (lower.length !== 2 || lower.some((m) => !completed(m)))) return state;
    const winner = (m) => m.knockoutEntryIds[signWinner(m)], loser = (m) => m.knockoutEntryIds[1 - signWinner(m)];
    const [a, b] = semis, r = Math.max(a.round, b.round) + 1, n = state.matches.length;
    return { ...state, matches: [...state.matches, pair(state, winner(a), winner(b), "Gold final", "rr-ko-gold", r, n + 1), pair(state, loser(a), loser(b), "Bronze final", "rr-ko-bronze", r, n + 2), ...all ? [pair(state, winner(lower[0]), winner(lower[1]), "5th place final", "rr-ko-fifth", r, n + 3), pair(state, loser(lower[0]), loser(lower[1]), "7th place final", "rr-ko-seventh", r, n + 4)] : []], playoff: { ...state.playoff, phase: "placement" } };
  }
  if (state.playoff.phase === "placement") {
    const finals = state.matches.filter((m) => ["Gold final", "Bronze final", "5th place final", "7th place final"].includes(m.stage));
    if (finals.length === (state.playoff.type === "all_places" ? 4 : 2) && finals.every(completed)) return { ...state, playoff: { ...state.playoff, phase: "complete" } };
  }
  return state;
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

// src/lib/rr-shared/tournivalServingAtHorn.js
var TIMED_SERVING_TIEBREAK = "timed_serving_tiebreak";
var isTournivalTimedMode = (format) => format === "timed_10" || format === "timed_15";
var isServingSide = (side) => side === "A" || side === "B";
function resolveTournivalResult(scoreA, scoreB, format, servingSideAtHorn) {
  const a = Number(scoreA), b = Number(scoreB);
  if (a !== b) return { scoreA: a, scoreB: b, winner: a > b ? "A" : "B" };
  if (!isTournivalTimedMode(format) || !isServingSide(servingSideAtHorn)) return null;
  return { scoreA: a, scoreB: b, winner: servingSideAtHorn, method: TIMED_SERVING_TIEBREAK, servingSideAtHorn };
}

// src/lib/tournivalOptimiser.js
function optimiseQualification(ids3, courts, games = 4, attempts = 2500) {
  const n = ids3.length;
  if (n < 4 || new Set(ids3).size !== n || !Number.isInteger(courts) || courts < 1 || !Number.isInteger(games) || games < 1 || games >= n || n * games % 4) throw Error("Equal qualification schedule is not feasible for these inputs");
  let seed = 87321;
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 | 0) >>> 0) / 4294967296;
  const shuffle = (a) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const key7 = (a, b) => Math.min(a, b) * n + Math.max(a, b);
  let best;
  for (let trial = 0; trial < attempts; trial++) {
    const remaining = Array(n).fill(games), partners = /* @__PURE__ */ new Set(), opp = /* @__PURE__ */ new Map(), rounds = [], ps = Array(n).fill(0), os = Array(n).fill(0);
    let gaps = 0, max = 0, repeats = 0, same = 0, failed = false;
    while (remaining.some((x) => x)) {
      const active2 = shuffle(Array.from({ length: n }, (_, i) => i).filter((i) => remaining[i] > 0)).sort((a, b) => remaining[b] - remaining[a]);
      const count = Math.min(courts, Math.floor(active2.length / 4), Math.floor(remaining.reduce((a, b) => a + b, 0) / 4)) * 4;
      if (!count) {
        failed = true;
        break;
      }
      const pool = active2.slice(0, count).sort((a, b) => a - b), teams = [];
      while (pool.length) {
        const a = pool.shift();
        const options = pool.filter((b2) => !partners.has(key7(a, b2))).map((b2) => ({ b: b2, c: (a < n / 2 === b2 < n / 2 ? 30 : 0) + Math.abs(a + b2 - (n - 1)) + random() * 12 }));
        options.sort((a2, b2) => a2.c - b2.c);
        if (!options.length) {
          failed = true;
          break;
        }
        const b = options[0].b;
        pool.splice(pool.indexOf(b), 1);
        teams.push([a, b]);
        partners.add(key7(a, b));
        ps[a] += b;
        ps[b] += a;
        same += Number(a < n / 2 === b < n / 2);
      }
      if (failed) break;
      const matches = [];
      while (teams.length) {
        const a = teams.shift();
        const cost = (b2) => Math.abs(a[0] + a[1] - b2[0] - b2[1]) * 4 + a.reduce((s, x) => s + b2.reduce((t, y) => t + (opp.get(key7(x, y)) || 0), 0), 0) * 5;
        teams.sort((b2, c) => cost(b2) - cost(c));
        const b = teams.shift(), d = Math.abs(a[0] + a[1] - b[0] - b[1]);
        gaps += d;
        max = Math.max(max, d);
        for (const x of a) for (const y of b) {
          const k = key7(x, y);
          repeats += opp.get(k) || 0;
          opp.set(k, (opp.get(k) || 0) + 1);
          os[x] += y;
          os[y] += x;
        }
        for (const x of [...a, ...b]) remaining[x]--;
        matches.push([a, b]);
      }
      rounds.push(matches);
    }
    if (failed) continue;
    const variance = (v, scale) => v.reduce((s, x, i) => s + (x / scale - (i < n / 2 ? (3 * n - 2) / 4 : (n - 2) / 4)) ** 2, 0);
    const score = same * 1e3 + gaps * 5 + max * 12 + repeats * 8 + variance(ps, games) * 0.5 + os.reduce((s, x) => s + (x / (2 * games) - (n - 1) / 2) ** 2, 0) * 0.5 + rounds.length * 10;
    if (!best || score < best.score) best = { score, rounds, gaps, max, repeats, same };
  }
  if (!best) throw Error("No valid unique-partner draw found; change configuration or retry with more search attempts");
  return { ...best, rounds: best.rounds.map((matches, i) => {
    const courts2 = matches.map(([a, b], j) => ({ courtNumber: j + 1, teamA: a.map((k) => ids3[k]), teamB: b.map((k) => ids3[k]) }));
    const active2 = new Set(courts2.flatMap((c) => [...c.teamA, ...c.teamB]));
    return { roundNumber: i + 1, courts: courts2, bench: ids3.filter((x) => !active2.has(x)) };
  }) };
}

// src/lib/tournivalValidatedDraws.js
var validatedDraws = { "16": [[0, 12, 2, 9, 1, 13, 3, 11, 4, 10, 6, 8, 5, 15, 7, 14], [0, 15, 1, 12, 4, 13, 7, 9, 2, 14, 6, 11, 3, 10, 5, 8], [0, 13, 4, 8, 1, 14, 2, 12, 5, 10, 6, 9, 7, 11, 3, 15], [0, 14, 7, 8, 6, 10, 3, 12, 2, 15, 5, 13, 4, 9, 1, 11]], "20": [[2, 9, 4, 8, 0, 6, 1, 5, 3, 12, 7, 10, 14, 17, 15, 16, 11, 19, 13, 18], [3, 11, 4, 10, 1, 13, 2, 12, 0, 18, 9, 14, 5, 19, 7, 17, 6, 16, 8, 15], [1, 4, 5, 6, 0, 2, 3, 7, 8, 9, 10, 12, 16, 17, 18, 19, 11, 13, 14, 15], [0, 4, 1, 2, 3, 8, 5, 7, 6, 12, 9, 11, 10, 16, 13, 15, 14, 19, 17, 18]], "24": [[8, 3, 1, 9, 23, 15, 17, 22, 0, 7, 2, 6, 18, 16, 13, 20, 5, 10, 11, 4, 19, 14, 21, 12], [22, 18, 23, 16, 20, 15, 21, 14, 4, 6, 9, 0, 13, 17, 19, 10, 7, 2, 1, 8, 11, 5, 12, 3], [15, 9, 7, 16, 4, 0, 1, 3, 2, 8, 6, 5, 20, 21, 23, 17, 14, 22, 18, 19, 10, 13, 11, 12], [21, 22, 23, 20, 5, 15, 14, 6, 16, 11, 17, 9, 19, 12, 18, 13, 7, 8, 10, 4, 3, 0, 1, 2]] };

// src/lib/tournivalEngine.js
function generateQualificationFixtures(ids3, courts, games = 4) {
  const template = games === 4 && courts === 4 && validatedDraws[ids3.length];
  if (!template) return optimiseQualification(ids3, courts, games).rounds;
  return template.map((row, i) => {
    const matches = Array.from({ length: row.length / 4 }, (_, j) => ({ courtNumber: j + 1, teamA: row.slice(j * 4, j * 4 + 2).map((k) => ids3[k]), teamB: row.slice(j * 4 + 2, j * 4 + 4).map((k) => ids3[k]) }));
    return { roundNumber: i + 1, courts: matches, bench: ids3.filter((id) => !row.some((k) => ids3[k] === id)) };
  });
}
function validateTournivalScore(scoreA, scoreB, matchFormat = "first_11_by1", servingSideAtHorn) {
  if (scoreA === "" || scoreB === "" || scoreA === null || scoreB === null || scoreA === void 0 || scoreB === void 0) return { valid: false, error: "Both scores are required." };
  const a = Number(scoreA), b = Number(scoreB);
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || b < 0) return { valid: false, error: "Scores must be non-negative whole numbers." };
  if (a === b) {
    if (!isTournivalTimedMode(matchFormat)) return { valid: false, error: "Scores cannot be equal \u2014 there must be a winner." };
    return isServingSide(servingSideAtHorn) ? { valid: true } : { valid: false, error: "Choose which team was serving at the horn." };
  }
  const winner = Math.max(a, b), loser = Math.min(a, b);
  if (String(matchFormat).startsWith("timed_")) return { valid: true };
  const pointRule = /^first_(11|15)_by([12])$/.exec(matchFormat);
  if (pointRule) {
    const target = Number(pointRule[1]), margin = Number(pointRule[2]);
    if (margin === 1 && (winner !== target || loser >= target)) return { valid: false, error: `First-to-${target} (win by 1) must finish at ${target} with the losing score ${target - 1} or lower.` };
    if (margin === 2 && (winner < target || winner - loser < 2)) return { valid: false, error: `Winner must reach at least ${target} and win by 2.` };
    if (margin === 2 && winner > target && winner - loser !== 2) return { valid: false, error: `After ${target - 1}\u2013${target - 1}, play continues until one pair leads by 2.` };
    return { valid: true };
  }
  return { valid: false, error: "Unknown Tournival match format." };
}
function buildTournivalResult(a, b, format, servingSideAtHorn) {
  return validateTournivalScore(a, b, format, servingSideAtHorn).valid ? resolveTournivalResult(a, b, format, servingSideAtHorn) : null;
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
function estimateAvailableRounds({ scheduledStart, actualStart = /* @__PURE__ */ new Date(), plannedDurationMinutes, playMinutes, changeoverMinutes }) {
  const block = Math.max(1, Number(playMinutes || 0) + Number(changeoverMinutes || 0));
  const planned = Math.max(0, Number(plannedDurationMinutes || 0));
  let remaining = planned;
  if (scheduledStart) {
    const delay = Math.max(0, (new Date(actualStart).getTime() - new Date(scheduledStart).getTime()) / 6e4);
    remaining = Math.max(0, planned - delay);
  }
  return { remainingMinutes: Math.floor(remaining), estimatedRounds: Math.floor(remaining / block), roundBlockMinutes: block };
}

// src/lib/roundRobinCompetition.js
var ROUND_ROBIN_SCORING = ["first_11_by1", "first_11_by2", "timed_10", "timed_15"];
var keys = (ids3) => JSON.stringify([...ids3].sort());
var shortText = (x) => String(x ?? "").trim();
function createRoundRobinCompetition({ tournament, players, courtCount, firstCourt = 1, matchFormat = "first_11_by1", duprEnabled = false, sandbox = false, poolCount = 1, playoffMode = "none" }) {
  const limit = Number(courtCount), start = Number(firstCourt);
  if (tournament?.format !== "Round Robin" || !tournament?.id) throw Error("Choose a Round Robin event.");
  if (!Number.isInteger(limit) || !Number.isInteger(start) || limit < 1 || start < 1 || start + limit - 1 > 20) throw Error("Use one to twenty physical courts.");
  if (!ROUND_ROBIN_SCORING.includes(matchFormat)) throw Error("Select a supported score rule.");
  const fixed = tournament.partnership_type === "Fixed Partners";
  if (!fixed && tournament.partnership_type !== "Singles") throw Error("Use singles or fixed doubles pairs for Round Robin.");
  const entries = buildEntries(tournament, players);
  const expected = fixed ? (tournament.partner_pairs || []).length : (tournament.player_ids || []).length;
  const count = Number(poolCount);
  if (!Number.isInteger(count) || count < 1 || count > Math.floor(entries.length / 2) || entries.length < 2 || entries.length !== expected || entries.length > 64 || Math.ceil(entries.length / count) > 24) throw Error("Use complete entries: 2 to 24 per pool, up to 64 entries in total.");
  const roster = new Map(players.map((p) => [p.id, p]));
  const used = /* @__PURE__ */ new Set();
  const uniqueEntries = /* @__PURE__ */ new Set();
  for (const entry of entries) {
    const ids3 = [entry.player1_id, entry.player2_id].filter(Boolean);
    if (ids3.length !== (fixed ? 2 : 1) || ids3.some((id) => !roster.has(id) || used.has(id)) || new Set(ids3).size !== ids3.length || uniqueEntries.has(entry.id))
      throw Error("Each player must belong to exactly one complete entry.");
    ids3.forEach((id) => used.add(id));
    uniqueEntries.add(entry.id);
  }
  if (duprEnabled && (!matchFormat.startsWith("first_") || sandbox)) throw Error("DUPR reporting is only available for eligible official point-scored events.");
  const ordered = entries.map((e, i) => ({ e, i })).sort((a, b) => (a.e.seed ?? 999) - (b.e.seed ?? 999) || a.i - b.i).map((x) => x.e);
  const pools = Array.from({ length: count }, () => []);
  ordered.forEach((entry, i) => {
    const slot = i % count;
    const group = Math.floor(i / count) % 2 ? count - 1 - slot : slot;
    pools[group].push(entry);
  });
  validateRoundRobinPlayoff(entries, pools, playoffMode);
  const matches = count === 1 ? generateRoundRobin(tournament.id, entries).map((m) => ({ ...m, id: "rr-" + m.match_number, court: null, revision: 0 })) : pools.flatMap((pool, i) => generateRoundRobin(tournament.id, pool).map((m) => ({ ...m, id: "rr-p" + (i + 1) + "-" + m.match_number, group: i + 1, section: "Pool " + (i + 1), court: null, revision: 0 }))).sort((a, b) => a.round - b.round || a.group - b.group || a.match_number - b.match_number).map((m, i) => ({ ...m, match_number: i + 1 }));
  return {
    id: tournament.id,
    format: "Round Robin",
    entries,
    matchFormat,
    sandbox: sandbox === true,
    duprEnabled: duprEnabled === true,
    courts: Array.from({ length: limit }, (_, i) => start + i),
    matches,
    revision: 0,
    status: "Ready",
    ...count > 1 ? { poolCount: count, poolEntries: pools.map((p) => p.map((e) => e.id)) } : {},
    ...playoffMode !== "none" ? { playoff: { type: playoffMode, phase: "qualification" } } : {}
  };
}
function createRotatingRoundRobinCompetition({ tournament, players, courtCount, firstCourt = 1, matchFormat = "first_11_by1", duprEnabled = false, sandbox = false, groupSize = 8, games = 3 }) {
  if (tournament?.partnership_type !== "Rotating Partners") throw Error("Select rotating partners.");
  const size = Number(groupSize), n = Number(games), ids3 = tournament.player_ids || [];
  if (![4, 8, 16].includes(size) || !Number.isInteger(n) || n < 2 || n > (size === 16 ? 5 : size - 1) || ![4, 8, 16].includes(ids3.length) || ids3.length % size)
    throw Error("Use full groups of four or eight, or up to five rounds across 16.");
  const base = createRoundRobinCompetition({ tournament: { ...tournament, partnership_type: "Singles" }, players, courtCount, firstCourt, matchFormat, duprEnabled, sandbox });
  const groups = [], names2 = new Map(players.map((p) => [p.id, p.full_name]));
  for (let i = 0; i < ids3.length; i += size) {
    const group = ids3.slice(i, i + size), draw = generateQualificationFixtures(group, size / 4, n);
    const partnerSets = new Map(group.map((id) => [id, /* @__PURE__ */ new Set()]));
    const matches = draw.flatMap((w) => w.courts.map((m) => {
      for (const [a, b] of [m.teamA, m.teamB]) {
        partnerSets.get(a)?.add(b);
        partnerSets.get(b)?.add(a);
      }
      return {
        id: "rr-g" + (groups.length + 1) + "-r" + w.roundNumber + "-c" + m.courtNumber,
        tournament_id: tournament.id,
        round: w.roundNumber,
        group: groups.length + 1,
        team1_player_ids: m.teamA,
        team2_player_ids: m.teamB,
        team1_names: m.teamA.map((id) => names2.get(id)).join(" / "),
        team2_names: m.teamB.map((id) => names2.get(id)).join(" / "),
        status: "Scheduled",
        scores: [],
        court: null,
        revision: 0,
        section: "Rotating Round Robin"
      };
    }));
    if ([...partnerSets.values()].some((p) => p.size !== n)) throw Error("Could not guarantee different partners each round.");
    groups.push(matches);
  }
  const flat = groups.flat().sort((a, b) => a.round - b.round || a.group - b.group);
  return { ...base, mode: "rotating", groupSize: size, games: n, matches: flat.map((m, i) => ({ ...m, match_number: i + 1 })) };
}
function estimateRoundRobinBooking({ booking = 90, setupTakedown = 15, warmUp = 5, changeover = 2, minutesPerWave = 14, waves }) {
  const [bookingM, setup, warm, change, play, n] = [booking, setupTakedown, warmUp, changeover, minutesPerWave, waves].map(Number);
  if (![bookingM, setup, warm, change, play, n].every(Number.isFinite) || bookingM <= 0 || Math.min(setup, warm, change) < 0 || play <= 0 || !Number.isInteger(n) || n < 1) return null;
  const availableMinutes = Math.max(0, bookingM - setup - warm);
  const { estimatedRounds } = estimateAvailableRounds({ plannedDurationMinutes: availableMinutes + change, playMinutes: play, changeoverMinutes: change });
  const total = Math.ceil(setup + warm + play * n + change * (n - 1)), spare = bookingM - total;
  return { availableMinutes, estimatedWaves: estimatedRounds, waves: n, total, spare, overrun: Math.max(0, -spare) };
}
function roundRobinCourtState(state) {
  const active2 = state.matches.filter((m) => m.status === "Assigned" || m.status === "In Progress");
  const waiting = state.matches.filter((m) => m.status === "Scheduled");
  const occupied = new Set(active2.map((m) => m.court));
  return { availableCourts: state.courts.filter((c) => !occupied.has(c)), active: active2, waiting, completed: state.matches.filter((m) => m.status === "Completed") };
}
function applyRoundRobinCommand(state, command, clock = () => (/* @__PURE__ */ new Date()).toISOString()) {
  const matches = state.matches.map((m) => ({ ...m })), old = matches.find((m) => m.id === command.matchId), kind = command.kind;
  if (Number(command.expectedRevision) !== state.revision) throw Error("The event changed. Refresh first.");
  if (state.status === "Completed") throw Error("The event is already finalised.");
  if (kind === "generatePlayoffs") {
    const next = generateRoundRobinSemis(state, command, clock);
    return { ...next, status: "In Progress", revision: state.revision + 1 };
  }
  if (kind === "finalise") {
    if (state.playoff && state.playoff.phase !== "complete") throw Error("Complete the knockout stages before finalising.");
    if (!matches.length || matches.some((m) => m.status !== "Completed")) throw Error("Confirm every match before finalising.");
    return { ...state, status: "Completed", revision: state.revision + 1 };
  }
  if (kind === "swapPlayers") {
    const [a, b] = command.playerIds || [];
    const byPlayer = new Map(state.entries.map((entry) => [entry.player1_id, entry]));
    const onCourt = (id) => matches.some((m) => m.status === "Assigned" && [...m.team1_player_ids, ...m.team2_player_ids].includes(id));
    if (!a || !b || a === b) throw Error("Choose two different players.");
    if (state.entries.some((entry) => entry.player2_id)) throw Error("Fixed partners stay together. Move their whole court instead.");
    if (!byPlayer.has(a) || !byPlayer.has(b) || !onCourt(a) || !onCourt(b)) throw Error("Choose players on assigned courts.");
    if (matches.some((m) => ["In Progress", "Completed"].includes(m.status) && [...m.team1_player_ids, ...m.team2_player_ids].some((id) => id === a || id === b)))
      throw Error("A player who has already started a match cannot swap draw positions.");
    if (state.mode === "rotating" || state.poolCount > 1) {
      const groupFor = (id) => matches.find((m) => [...m.team1_player_ids, ...m.team2_player_ids].includes(id))?.group;
      if (groupFor(a) !== groupFor(b)) throw Error("Players in different pools or rotating groups cannot swap.");
    }
    const swap = (id) => id === a ? b : id === b ? a : id;
    for (const match of matches) {
      if (![...match.team1_player_ids, ...match.team2_player_ids].some((id) => id === a || id === b)) continue;
      for (const side of ["team1", "team2"]) {
        match[side + "_player_ids"] = match[side + "_player_ids"].map(swap);
        match[side + "_names"] = match[side + "_player_ids"].map((id) => byPlayer.get(id).name).join(" / ");
      }
      match.revision++;
    }
    return { ...state, matches, status: "In Progress", revision: state.revision + 1 };
  }
  if (!old) throw Error("Match does not exist in this event.");
  if (kind === "moveCourt") {
    if (old.status !== "Assigned") throw Error("Only an unstarted match can move courts.");
    const court = Number(command.court);
    if (!state.courts.includes(court) || court === old.court) throw Error("Choose another physical court.");
    const target = matches.find((m) => m.court === court && ["Assigned", "In Progress"].includes(m.status));
    if (target?.status === "In Progress") throw Error("That court has a match in progress.");
    if (target) {
      target.court = old.court;
      target.revision++;
    }
    old.court = court;
  } else if (kind === "allocate") {
    if (!["Scheduled", "Assigned"].includes(old.status)) throw Error("A started or completed match cannot be moved.");
    const court = Number(command.court);
    if (!state.courts.includes(court) || matches.some((m) => m.id !== old.id && m.court === court && ["Assigned", "In Progress"].includes(m.status)))
      throw Error("Choose a free physical court.");
    const startingPlayers = /* @__PURE__ */ new Set([...old.team1_player_ids, ...old.team2_player_ids]);
    const unavailable = new Set(command.unavailablePlayerIds || []);
    if ([...startingPlayers].some((id) => unavailable.has(id)) || matches.some((m) => m.id !== old.id && ["Assigned", "In Progress"].includes(m.status) && [...m.team1_player_ids, ...m.team2_player_ids].some((id) => startingPlayers.has(id)))) throw Error("All match players must be available.");
    old.status = "Assigned";
    old.court = court;
  } else if (kind === "defer") {
    if (old.status !== "Assigned") throw Error("Only an unstarted match can go back into the queue.");
    old.court = null;
    old.status = "Scheduled";
  } else if (kind === "start") {
    if (old.status !== "Assigned") throw Error("Allocate a court first.");
    old.status = "In Progress";
    old.startedAt = clock();
  } else if (kind === "score") {
    if (old.status !== "In Progress") throw Error("Start the match before recording a score.");
    const check = validateTournivalScore(command.a, command.b, state.matchFormat, command.serving);
    if (!check.valid) throw Error(check.error);
    const score = buildTournivalResult(command.a, command.b, state.matchFormat, command.serving);
    old.scores = [{ team1: score.scoreA, team2: score.scoreB }];
    old.winner_team = score.winner === "A" ? "team1" : "team2";
    old.finishMethod = score.method || "normal";
    if (score.servingSideAtHorn) old.servingSideAtHorn = score.servingSideAtHorn;
    old.status = "Completed";
    old.completedAt = clock();
  } else throw Error("Unsupported Round Robin action.");
  old.revision++;
  return advanceRoundRobinPlayoffs({ ...state, status: "In Progress", revision: state.revision + 1, matches });
}
function roundRobinStandings(state) {
  const rows = new Map(state.entries.map((p) => [keys([p.player1_id, p.player2_id].filter(Boolean)), { id: p.id, name: p.name, played: 0, wins: 0, losses: 0, pointsFor: 0, pointsAgainst: 0 }]));
  for (const m of state.matches.filter((m2) => m2.status === "Completed" && m2.scores.length && !m2.stage)) {
    const s = m.scores[0], side = (ids3) => state.mode === "rotating" ? ids3.map((id) => rows.get(keys([id]))) : [rows.get(keys(ids3))];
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

// src/lib/roundRobinFormatPlanner.js
var integer = (v, min, max) => Number.isInteger(Number(v)) && Number(v) >= min && Number(v) <= max;
var balanced = (n, k) => Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0));
var rrRounds = (n) => n % 2 ? n : n - 1;
var sum = (xs) => xs.reduce((a, b) => a + b, 0);
function poolStats(sizes2, courts) {
  const max = Math.max(...sizes2.map(rrRounds));
  const rounds = Array.from({ length: max }, (_, i) => sum(sizes2.map((n) => i < rrRounds(n) ? Math.floor(n / 2) : 0)));
  return { qualifyingMatches: sum(sizes2.map((n) => n * (n - 1) / 2)), qualificationWaves: sum(rounds.map((n) => Math.ceil(n / courts))), minGames: Math.min(...sizes2) - 1, maxGames: Math.max(...sizes2) - 1 };
}
function playoffsFor(sizes2, courts, mode, playoffs) {
  if (!playoffs) return { kind: "standings", matches: 0, waves: 0, available: true };
  if (mode === "Rotating Partners") return { kind: "rotating_placement", matches: 0, waves: 0, available: false };
  if (sizes2.length === 2 && sizes2.every((n) => n >= 2) || sizes2.length === 1 && sizes2[0] >= 4) {
    return { kind: "semis_gold_bronze", matches: 4, waves: 2 * Math.ceil(2 / courts), available: true };
  }
  return { kind: "bracket_not_modelled", matches: 0, waves: 0, available: false };
}
function recommendRoundRobinFormats({ playerCount, courtCount, booking = 90, setupTakedown = 15, warmUp = 5, changeover = 2, minutesPerWave = 14, finishBuffer = 0, mode = "Fixed Partners", playoffs = false, scoring = "first_11_by1", duprRated = false } = {}) {
  const invalid = (message) => ({ status: "invalid", message, options: [], recommended: null });
  if (!integer(playerCount, 2, 128) || !integer(courtCount, 1, 20) || !integer(booking, 1, 1440) || !integer(setupTakedown, 0, 1440) || !integer(warmUp, 0, 1440) || !integer(changeover, 0, 1440) || !integer(minutesPerWave, 1, 1440) || !integer(finishBuffer, 0, 1440)) return invalid("Enter valid player, court and time numbers.");
  const n = Number(playerCount), c = Number(courtCount);
  if (!["Fixed Partners", "Singles", "Rotating Partners"].includes(mode)) return invalid("Choose singles, fixed pairs or rotating partners.");
  if (mode === "Fixed Partners" && (n < 4 || n % 2)) return invalid("Fixed doubles needs an even roster, with two players per pair.");
  if (mode === "Rotating Partners" && (n < 4 || n % 4)) return invalid("The tested rotating format uses full groups of four; choose another format or review your roster.");
  if (duprRated && !/^first_(11|15|21)_by[12]$/.test(scoring)) return invalid("Use points scoring for the current DUPR review. Timed eligibility is not yet commissioned.");
  const options = [];
  function option({ sizes: sizes2, qualificationWaves, qualifyingMatches, minGames, maxGames, games, groupSize, key: key7, engineReady }) {
    const playoff = playoffsFor(sizes2, c, mode, playoffs);
    if (!playoff.available) return;
    const totalWaves = qualificationWaves + playoff.waves;
    const timing = estimateRoundRobinBooking({ booking: Number(booking), setupTakedown: Number(setupTakedown), warmUp: Number(warmUp), changeover: Number(changeover), minutesPerWave: Number(minutesPerWave), waves: totalWaves });
    if (!timing) return;
    const total = timing.total + Number(finishBuffer), spare = Number(booking) - total;
    options.push({ key: key7, mode, poolSizes: sizes2, poolCount: sizes2.length, groupSize, games, minGames, maxGames, qualifyingMatches, qualificationWaves, playoffKind: playoff.kind, playoffMatches: playoff.matches, playoffWaves: playoff.waves, totalMatches: qualifyingMatches + playoff.matches, totalWaves, totalMinutes: total, spareMinutes: spare, fit: spare >= 0, engineReady, advisories: [...minGames !== maxGames ? ["Unequal pool sizes: use separate pool standings and agree qualification rules."] : [], ...playoffs ? ["Pool qualifiers advance to cross-over semi-finals, then gold and bronze; unresolved ties require a host review."] : [], ...!engineReady ? ["Planning only: draw size or grouping is not yet supported by the tested engine."] : []] });
  }
  if (mode === "Rotating Partners") {
    for (const size of [4, 8, 16]) {
      if (n % size) continue;
      const max = size === 16 ? 5 : size - 1;
      for (let games = 2; games <= max; games++) {
        const matches = n / 4 * games;
        option({ sizes: Array(n / size).fill(size), qualificationWaves: games * Math.ceil(n / 4 / c), qualifyingMatches: matches, minGames: games, maxGames: games, games, groupSize: size, key: "rotate-" + size + "-" + games, engineReady: [4, 8, 16].includes(n) });
      }
    }
  } else {
    const entries = mode === "Fixed Partners" ? n / 2 : n;
    for (let k = 1; k <= Math.floor(entries / 2); k++) {
      const sizes2 = balanced(entries, k);
      option({ sizes: sizes2, ...poolStats(sizes2, c), key: "pool-" + k, engineReady: entries <= 64 && Math.ceil(entries / k) <= 24 });
    }
  }
  options.sort((a, b) => Number(b.fit) - Number(a.fit) || Number(b.minGames >= 3) - Number(a.minGames >= 3) || Number(a.minGames !== a.maxGames) - Number(b.minGames !== b.maxGames) || (a.fit && b.fit ? b.minGames - a.minGames : a.totalMinutes - b.totalMinutes) || Number(b.engineReady) - Number(a.engineReady) || a.totalMinutes - b.totalMinutes || a.poolCount - b.poolCount || a.key.localeCompare(b.key));
  return { status: options.length ? "ok" : "unsupported", message: options.length ? "" : "No supported estimate for that playoff configuration. Use standings or choose fixed pairs/singles.", scoring, duprRated, options, recommended: options.find((o) => o.fit && o.engineReady) || options.find((o) => o.fit) || null };
}

// src/lib/compassCompetition.js
var sizes = [4, 8, 16, 32];
var integer2 = (n, a, b) => Number.isInteger(n) && n >= a && n <= b;
var ids = (e) => [e.player1_id, e.player2_id].filter(Boolean);
var names = ["East", "North", "West", "South"];
var section = (path) => path.length === 0 ? "Opening draw" : path.length === 1 ? path === "W" ? "East" : "West" : path.length === 2 ? names[["WW", "WL", "LW", "LL"].indexOf(path)] : `Places branch ${path}`;
function rankRange(n, path) {
  const width = n / 2 ** path.length;
  let start = 1;
  for (let i = 0; i < path.length; i++) if (path[i] === "L") start += n / 2 ** (i + 1);
  return [start, start + width - 1];
}
function entryById(state, id) {
  const e = state.entries.find((x) => x.id === id);
  if (!e) throw Error("Missing draw entry");
  return e;
}
function fixture(state, round, path, i, a, b, index) {
  const A = entryById(state, a), B = entryById(state, b), [first, last] = rankRange(state.entries.length, path);
  return { id: `comp-r${round}-${path || "opening"}-${i + 1}`, tournament_id: state.id, round, match_number: index, section: section(path), stage: `Compass round ${round} \xB7 places ${first}\u2013${last}`, placementRange: [first, last], compassPath: path, entryIds: [a, b], team1_player_ids: ids(A), team2_player_ids: ids(B), team1_names: A.name, team2_names: B.name, status: "Scheduled", scores: [], court: null, revision: 0, club_team1: A.club, club_team2: B.club };
}
function createCompassCompetition({ tournament, players, courtCount, firstCourt = 1, matchFormat = "first_11_by1", duprEnabled = false, sandbox = false }) {
  if (tournament?.format !== "Compass Draw" || !tournament.id || !Array.isArray(players) || !Array.isArray(tournament.player_ids) || !["Singles", "Fixed Partners"].includes(tournament.partnership_type)) throw Error("Choose a fixed-pair or singles Compass draw.");
  if (!integer2(courtCount, 1, 20) || !integer2(firstCourt, 1, 20) || firstCourt + courtCount - 1 > 20) throw Error("Choose valid physical courts.");
  if (!ROUND_ROBIN_SCORING.includes(matchFormat) || duprEnabled && (sandbox || !matchFormat.startsWith("first_"))) throw Error("Use individual points scoring for rated events.");
  const entries = buildEntries(tournament, players), fixed = tournament.partnership_type === "Fixed Partners";
  if (!sizes.includes(entries.length)) throw Error("Use exactly 4, 8, 16 or 32 complete entries without byes.");
  const roster = new Set(tournament.player_ids), all = /* @__PURE__ */ new Set(), entryIds = /* @__PURE__ */ new Set(), master = new Set(players.map((p) => p.id));
  if (roster.size !== tournament.player_ids.length || roster.size !== entries.length * (fixed ? 2 : 1) || master.size !== players.length) throw Error("Incomplete or duplicate roster.");
  for (const e of entries) {
    if (ids(e).length !== (fixed ? 2 : 1) || entryIds.has(e.id) || ids(e).some((id) => !roster.has(id) || !master.has(id) || all.has(id)) || new Set(ids(e)).size !== ids(e).length) throw Error("Each player must belong to exactly one complete entry.");
    entryIds.add(e.id);
    ids(e).forEach((id) => all.add(id));
  }
  if (all.size !== roster.size) throw Error("Incomplete roster.");
  const byRoster = new Map(entries.map((e) => [JSON.stringify(ids(e)), e.id]));
  const opening = generateSingleElimination(tournament.id, entries);
  if (opening.length !== entries.length / 2 || opening.some((m) => m.is_bye || !m.team2_player_ids.length)) throw Error("Incomplete opening draw.");
  let state = { id: tournament.id, format: "Compass Draw", entries, matchFormat, sandbox: sandbox === true, duprEnabled: duprEnabled === true, courts: Array.from({ length: courtCount }, (_, i) => firstCourt + i), round: 1, totalRounds: Math.log2(entries.length), matches: [], revision: 0, status: "Ready", placements: null };
  state.matches = opening.map((m, i) => fixture(state, 1, "", i, byRoster.get(JSON.stringify(m.team1_player_ids)), byRoster.get(JSON.stringify(m.team2_player_ids)), i + 1));
  return state;
}
function applyCompassCommand(state, command, clock = () => (/* @__PURE__ */ new Date()).toISOString()) {
  if (state?.format !== "Compass Draw" || command.expectedRevision !== state.revision) throw Error("The Compass draw changed. Refresh first.");
  if (command.kind === "finalise") {
    if (!state.placements || state.placements.length !== state.entries.length) throw Error("Every placement match must finish.");
    return applyRoundRobinCommand(state, command, clock);
  }
  if (!["allocate", "start", "score", "moveCourt", "defer"].includes(command.kind)) throw Error("Use the shared court and scoring controls. Reshuffle only before the draw.");
  const m = state.matches.find((m2) => m2.id === command.matchId);
  if (!m || m.round !== state.round || state.placements) throw Error("Only the current Compass round is editable.");
  let next = applyRoundRobinCommand(state, command, clock);
  const current2 = next.matches.filter((x) => x.round === state.round);
  if (!current2.every((x) => x.status === "Completed")) return next;
  const branches = /* @__PURE__ */ new Map();
  for (const x of current2) {
    if (!["team1", "team2"].includes(x.winner_team) || x.entryIds.length !== 2) throw Error("A confirmed winner is required.");
    const idx = x.winner_team === "team1" ? 0 : 1;
    for (const [direction, id] of [["W", x.entryIds[idx]], ["L", x.entryIds[1 - idx]]]) {
      const branch = x.compassPath + direction;
      const g = branches.get(branch) || [];
      g.push(id);
      branches.set(branch, g);
    }
  }
  if (state.round === state.totalRounds) {
    const placements = [...branches].map(([path, x]) => {
      if (x.length !== 1) throw Error("Incomplete final places.");
      const entry = entryById(next, x[0]);
      return { rank: rankRange(next.entries.length, path)[0], entryId: entry.id, name: entry.name, playerIds: ids(entry), path };
    }).sort((a, b) => a.rank - b.rank);
    if (placements.length !== next.entries.length || new Set(placements.map((p) => p.rank)).size !== next.entries.length || new Set(placements.map((p) => p.entryId)).size !== next.entries.length) throw Error("Incomplete final places.");
    return { ...next, placements };
  }
  const round = state.round + 1, newMatches = [];
  let index = next.matches.length + 1;
  for (const [path, list] of [...branches].sort((a, b) => rankRange(next.entries.length, a[0])[0] - rankRange(next.entries.length, b[0])[0])) {
    if (list.length % 2) throw Error("Placement branch has an odd number of entries.");
    for (let i = 0; i < list.length; i += 2) newMatches.push(fixture(next, round, path, i / 2, list[i], list[i + 1], index++));
  }
  if (newMatches.length !== next.entries.length / 2 || new Set(newMatches.flatMap((x) => x.entryIds)).size !== next.entries.length) throw Error("Everyone must play in every round.");
  return { ...next, round, matches: [...next.matches, ...newMatches] };
}
function compassCourtState(state) {
  const c = roundRobinCourtState(state);
  return { ...c, waiting: c.waiting.filter((m) => m.round === state.round), placements: state.placements };
}
function recommendCompassFormat({ playerCount, courtCount, mode = "Fixed Partners", booking = 90, setupTakedown = 15, warmUp = 5, changeover = 2, minutesPerWave = 18, finishBuffer = 0, scoring = "first_11_by1", duprRated = false } = {}) {
  const invalid = (message) => ({ status: "unsupported", message, recommended: null });
  if (!integer2(playerCount, 4, 64) || !integer2(courtCount, 1, 20) || !["Fixed Partners", "Singles"].includes(mode)) return invalid("Compass needs complete fixed pairs or singles; use rotating partners for social play.");
  const entries = mode === "Fixed Partners" ? playerCount / 2 : playerCount;
  if (!sizes.includes(entries)) return invalid("Choose 4, 8, 16 or 32 complete entries. No byes in this format.");
  if (!ROUND_ROBIN_SCORING.includes(scoring) || duprRated && !scoring.startsWith("first_")) return invalid("For DUPR review, use independent points-scored matches.");
  if (![booking, setupTakedown, warmUp, changeover, minutesPerWave, finishBuffer].every(Number.isFinite) || finishBuffer < 0) return invalid("Review booking time.");
  if (scoring.startsWith("timed_") && Number(scoring.split("_")[1]) !== minutesPerWave) return invalid("Match duration must agree with the timed score rule.");
  const rounds = Math.log2(entries), matchesPerRound = entries / 2, wavesPerRound = Math.ceil(matchesPerRound / courtCount), waves = rounds * wavesPerRound;
  const timing = estimateRoundRobinBooking({ booking, setupTakedown, warmUp, changeover, minutesPerWave, waves });
  if (!timing) return invalid("Review booking time.");
  const totalMinutes = timing.total + finishBuffer, spareMinutes = booking - totalMinutes, allPlaySimultaneously = courtCount >= matchesPerRound;
  return { status: "ok", recommended: { key: "compass", format: "Compass Draw", mode, entries, rounds, matchesPerRound, guaranteedGames: rounds, totalMatches: rounds * matchesPerRound, wavesPerRound, totalWaves: waves, allPlaySimultaneously, maxSittingOut: Math.max(0, playerCount - courtCount * (mode === "Fixed Partners" ? 4 : 2)), totalMinutes, spareMinutes, fit: spareMinutes >= 0, engineReady: true, advisories: [...allPlaySimultaneously ? ["Every player is on court in every round."] : ["Not enough courts for simultaneous play; some players will wait between waves."], ...scoring.startsWith("first_") ? ["Points match times are estimates, not guaranteed finish times."] : [], ...duprRated ? ["Every settled result must pass the existing DUPR identity, consent and score review."] : []] } };
}

// src/lib/sharedCompetitionControls.js
var ids2 = (m) => [...m.team1_player_ids, ...m.team2_player_ids];
function allPlacesPlan(input) {
  const { playerCount, courtCount, mode, scoring, duprRated } = input;
  if (mode === "Rotating Partners" || (mode === "Fixed Partners" ? playerCount !== 16 : mode !== "Singles" || playerCount !== 8) || duprRated && !String(scoring).startsWith("first_")) return null;
  const n = mode === "Fixed Partners" ? 4 : 2, waves = 5 * Math.ceil(4 / courtCount);
  const t = estimateRoundRobinBooking({ ...input, waves });
  if (!t) return null;
  const totalMinutes = t.total + (input.finishBuffer || 0), spareMinutes = input.booking - totalMinutes;
  return { format: "Round Robin", key: "all-places", poolCount: 2, poolSizes: [4, 4], totalMatches: 20, totalWaves: waves, minGames: 5, maxGames: 5, guaranteedGames: 5, totalMinutes, spareMinutes, fit: spareMinutes >= 0, engineReady: true, allPlaySimultaneously: courtCount >= 4, maxSittingOut: Math.max(0, playerCount - courtCount * n) };
}
function sharedFormatAdvice(input) {
  const compass = recommendCompassFormat(input).recommended, placement = allPlacesPlan(input), roundRobin = recommendRoundRobinFormats({ ...input, playoffs: input.playoffs === true }).recommended;
  const options = [compass, placement, roundRobin && { ...roundRobin, format: "Round Robin" }].filter(Boolean);
  const recommended = options.find((p) => p.fit && p.allPlaySimultaneously && p.key === "all-places") || options.find((p) => p.fit && p.allPlaySimultaneously) || options.find((p) => p.fit && p.engineReady) || null;
  return { options, recommended, compass, placement, roundRobin };
}
function sharedWaiting(state) {
  const q = state.format === "Compass Draw" ? compassCourtState(state) : roundRobinCourtState(state);
  const min = q.waiting.length ? Math.min(...q.waiting.map((m) => m.round)) : null;
  return { ...q, waiting: q.waiting.filter((m) => m.round === min) };
}
function sharedPlaces(s) {
  return s.format === "Compass Draw" ? s.placements?.map((p) => ({ place: p.rank, id: p.entryId, name: p.name })) ?? null : roundRobinPodium(s);
}
function sharedCompetitionCommand(state, c, clock = () => (/* @__PURE__ */ new Date()).toISOString()) {
  const apply = state.format === "Compass Draw" ? applyCompassCommand : applyRoundRobinCommand;
  if (c.expectedRevision !== state.revision) throw Error("The event changed. Refresh first.");
  if (c.kind === "startWave") {
    if (state.status === "Completed" || state.matches.some((m) => ["Assigned", "In Progress"].includes(m.status))) throw Error("Finish the current wave first.");
    const q = sharedWaiting(state), count = Math.min(q.waiting.length, state.courts.length);
    if (!count) throw Error("No matches ready.");
    const chosen = q.waiting.slice(0, count);
    if (new Set(chosen.flatMap(ids2)).size !== chosen.flatMap(ids2).length) throw Error("A player has overlapping matches.");
    let next = state;
    const at = clock();
    for (let i = 0; i < chosen.length; i++) {
      next = apply(next, { kind: "allocate", matchId: chosen[i].id, court: state.courts[i], expectedRevision: next.revision }, () => at);
      next = apply(next, { kind: "start", matchId: chosen[i].id, expectedRevision: next.revision }, () => at);
    }
    const minutes = state.matchFormat.startsWith("timed_") ? Number(state.matchFormat.split("_")[1]) : null;
    return { ...next, revision: state.revision + 1, wave: { number: (state.wave?.number || 0) + 1, matchIds: chosen.map((m) => m.id), startedAt: at, deadlineAt: minutes ? new Date(Date.parse(at) + minutes * 6e4).toISOString() : null } };
  }
  if (c.kind === "score") {
    if (!state.wave?.matchIds.includes(c.matchId)) throw Error("Start the match wave first.");
    if (state.wave.deadlineAt && Date.parse(clock()) < Date.parse(state.wave.deadlineAt)) throw Error("Wait for the round timer before recording the final timed result.");
  }
  if (!["score", "generatePlayoffs", "finalise"].includes(c.kind)) throw Error("Use the shared wave controls.");
  return apply(state, c, clock);
}

// src/lib/competitionReleaseEngine.js
var key3 = (v) => typeof v === "string" && /^[A-Za-z0-9_-]{1,160}$/.test(v);
var int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
var defaults = (format, players = []) => ({ format, mode: "Fixed Partners", playerIds: players, courtCount: 4, firstCourt: 1, duration: 90, setupTakedown: 15, warmUp: 5, changeover: 2, minutesPerWave: 10, finishBuffer: 0, poolCount: 2, groupSize: 4, games: 3, playoffMode: format === "Round Robin" ? "all_places" : "none", matchFormat: "first_11_by1", duprReviewRequested: false, overrunAcknowledged: false });
function validateReleaseSetup(raw, directory) {
  const shape = Object.keys(defaults("Round Robin"));
  if (!raw || Object.keys(raw).length !== shape.length || shape.some((k) => !Object.hasOwn(raw, k))) throw Error("Incomplete setup.");
  if (!["Round Robin", "Compass Draw"].includes(raw.format) || !["Fixed Partners", "Singles", "Rotating Partners"].includes(raw.mode) || !Array.isArray(raw.playerIds) || raw.playerIds.length < 4 || raw.playerIds.length > 32 || raw.playerIds.some((id) => !key3(id)) || new Set(raw.playerIds).size !== raw.playerIds.length || raw.playerIds.some((id) => !directory.some((p) => p.id === id))) throw Error("Select 4\u201332 verified players, no duplicates.");
  if (raw.mode === "Rotating Partners" && raw.format === "Compass Draw") throw Error("Compass is a fixed-pair or singles format.");
  if (raw.mode === "Fixed Partners" && raw.playerIds.length % 2) throw Error("Complete every pair.");
  if (!int(raw.courtCount, 1, 20) || !int(raw.firstCourt, 1, 20) || raw.courtCount + raw.firstCourt - 1 > 20 || !int(raw.duration, 15, 1440) || !int(raw.setupTakedown, 0, 120) || !int(raw.warmUp, 0, 120) || !int(raw.changeover, 0, 120) || !int(raw.minutesPerWave, 1, 120) || !int(raw.finishBuffer, 0, 120) || !int(raw.poolCount, 1, 16) || ![4, 8, 16].includes(raw.groupSize) || !int(raw.games, 2, 7) || !["none", "semis_gold_bronze", "all_places"].includes(raw.playoffMode) || !ROUND_ROBIN_SCORING.includes(raw.matchFormat) || ![raw.duprReviewRequested, raw.overrunAcknowledged].every((v) => typeof v === "boolean")) throw Error("Review the competition settings.");
  if (raw.matchFormat.startsWith("timed_") && (raw.duprReviewRequested || Number(raw.matchFormat.split("_")[1]) !== raw.minutesPerWave)) throw Error("Timed results are not available for DUPR review.");
  const input = { playerCount: raw.playerIds.length, courtCount: raw.courtCount, booking: raw.duration, setupTakedown: raw.setupTakedown, warmUp: raw.warmUp, changeover: raw.changeover, minutesPerWave: raw.minutesPerWave, finishBuffer: raw.finishBuffer, mode: raw.mode, playoffs: raw.playoffMode === "semis_gold_bronze", scoring: raw.matchFormat, duprRated: raw.duprReviewRequested };
  const advice = sharedFormatAdvice(input);
  const plan = raw.format === "Compass Draw" ? advice.compass : raw.playoffMode === "all_places" ? raw.poolCount === 2 ? advice.placement : null : recommendRoundRobinFormats(input).options.find((p) => p.engineReady && (raw.mode === "Rotating Partners" ? p.groupSize === raw.groupSize && p.games === raw.games : p.poolCount === raw.poolCount));
  if (!plan || plan.totalMatches > 80) throw Error("This draw is not supported by the tested session size. Choose fewer players or pools.");
  if (!plan.fit && !raw.overrunAcknowledged) throw Error("The forecast exceeds the hall booking. Review or acknowledge explicitly.");
  return { setup: { ...raw, playerIds: [...raw.playerIds] }, plan };
}
function makeReleaseDraw(tournament, setup, directory, { rehearsal = false } = {}) {
  const c = validateReleaseSetup(setup, directory).setup;
  if (c.format !== tournament.format) throw Error("Competition format changed.");
  const players = c.playerIds.map((id) => directory.find((p) => p.id === id));
  const t = { id: tournament.id, format: c.format, partnership_type: c.mode, player_ids: c.playerIds, partner_pairs: c.mode === "Fixed Partners" ? Array.from({ length: players.length / 2 }, (_, i) => ({ player1_id: players[i * 2].id, player2_id: players[i * 2 + 1].id, pair_name: players[i * 2].full_name + " / " + players[i * 2 + 1].full_name, seed: i + 1 })) : [] };
  const build = c.format === "Compass Draw" ? createCompassCompetition : c.mode === "Rotating Partners" ? createRotatingRoundRobinCompetition : createRoundRobinCompetition;
  return { ...build({ tournament: t, players, courtCount: c.courtCount, firstCourt: c.firstCourt, matchFormat: c.matchFormat, sandbox: rehearsal, duprEnabled: !rehearsal && c.duprReviewRequested, poolCount: c.mode === "Rotating Partners" ? 1 : c.poolCount, playoffMode: c.playoffMode, groupSize: c.groupSize, games: c.games }), rosterSnapshot: players.map(({ id, full_name }) => ({ id, full_name })), duprReviewRequested: c.duprReviewRequested };
}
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
function applyReleaseCommand(state, c, clock) {
  if (!state || !["startWave", "score", "generatePlayoffs", "finalise", "correctScore", "hold", "resume", "scoreWave"].includes(c.kind)) throw Error("Use the verified shared competition controls.");
  if (c.expectedRevision !== state.revision || state.status === "Completed") throw Error("Competition changed or is finalised.");
  const reason = typeof c.reason === "string" ? c.reason.trim() : "";
  if (c.kind === "hold") {
    if (state.sportingHold || reason.length < 5 || reason.length > 300) throw Error("Record a clear reason before pausing this competition.");
    return { ...state, revision: state.revision + 1, sportingHold: { reason, at: clock() } };
  }
  if (c.kind === "resume") {
    if (!state.sportingHold || reason.length < 5 || reason.length > 300) throw Error("Record the reviewed decision before resuming.");
    return { ...state, revision: state.revision + 1, sportingHold: null, holdHistory: [...state.holdHistory ?? [], { ...state.sportingHold, resumedAt: clock(), resolution: reason }] };
  }
  if (state.sportingHold) throw Error("Competition paused for a sporting decision. Review before resuming.");
  if (c.kind === "scoreWave") {
    if (!Array.isArray(c.scores) || !c.scores.length || c.scores.length > state.courts.length || new Set(c.scores.map((x) => x.matchId)).size !== c.scores.length) throw Error("Choose a distinct set of matches in the current wave.");
    const available = new Set(state.wave?.matchIds ?? []);
    let next = state;
    for (const x of c.scores) {
      if (!x || Object.keys(x).some((k) => !["matchId", "a", "b", "serving"].includes(k)) || !key3(x.matchId) || !available.has(x.matchId) || !int(x.a, 0, 99) || !int(x.b, 0, 99)) throw Error("Invalid score in the current wave.");
      next = sharedCompetitionCommand(next, { kind: "score", ...x, expectedRevision: next.revision }, clock);
    }
    return { ...next, revision: state.revision + 1 };
  }
  if (c.kind === "correctScore") {
    const m = state.matches.find((m2) => m2.id === c.matchId);
    if (!m || m.status !== "Completed" || reason.length < 5 || reason.length > 300 || !state.wave?.matchIds.includes(m.id)) throw Error("Only a confirmed score in the current wave may be corrected with a reason.");
    if (state.format === "Compass Draw" && (m.round !== state.round || state.placements) || state.playoff && (state.playoff.phase === "complete" || m.stage && state.playoff.phase === "placement" && state.matches.some((x2) => x2.round > m.round))) throw Error("Dependent placement fixtures already exist. Hold for sporting review.");
    if (!m.stage && state.playoff && state.playoff.phase !== "qualification") throw Error("Qualifiers already locked. Hold for sporting review.");
    const chk = validateTournivalScore(c.a, c.b, state.matchFormat, c.serving);
    if (!chk.valid) throw Error(chk.error);
    const x = buildTournivalResult(c.a, c.b, state.matchFormat, c.serving), next = { ...m, scores: [{ team1: x.scoreA, team2: x.scoreB }], winner_team: x.winner === "A" ? "team1" : "team2", finishMethod: x.method || "normal", revision: m.revision + 1 };
    delete next.servingSideAtHorn;
    if (x.servingSideAtHorn) next.servingSideAtHorn = x.servingSideAtHorn;
    return { ...state, revision: state.revision + 1, matches: state.matches.map((v) => v.id === m.id ? next : v), scoreCorrections: [...state.scoreCorrections ?? [], { matchId: m.id, previous: m.scores[0], previousWinner: m.winner_team, replacement: next.scores[0], reason, at: clock() }] };
  }
  return sharedCompetitionCommand(state, c, clock);
}

// src/lib/competitionReleaseService.js
var key4 = (v) => typeof v === "string" && /^[A-Za-z0-9_-]{1,160}$/.test(v);
var fail2 = (status, message) => {
  throw Object.assign(Error(message), { status, known: true });
};
var ok = (body) => ({ status: 200, body: { success: true, ...body } });
var no = (status, error) => ({ status, body: { success: false, error } });
var eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
var validate = (fn) => {
  try {
    return fn();
  } catch (err) {
    fail2(400, String(err.message).slice(0, 160));
  }
};
var hex = async (v) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(v)))), (x) => x.toString(16).padStart(2, "0")).join("");
var patchLimit = (p) => Object.values(p).every((v) => typeof v !== "string" || new TextEncoder().encode(v).length <= 18e3);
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
async function exactSession(table, scope) {
  return exactOne(table, scope);
}
async function noLegacy(e, id) {
  const m = await e.Match.filter({ tournament_id: id }, "id", 1);
  if (!Array.isArray(m) || m.length) fail2(409, "Existing legacy matches require review; no draw was changed.");
}
function mirrorFields(saved) {
  const status = saved.state.status === "Completed" ? "Completed" : "In Progress";
  const pairs = saved.setup.mode === "Fixed Partners" ? saved.state.entries.map((p, i) => ({ player1_id: p.player1_id, player2_id: p.player2_id, pair_name: p.name, seed: i + 1 })) : [];
  return { status, format: saved.state.format, player_ids: saved.setup.playerIds, partner_pairs: pairs, partnership_type: saved.setup.mode === "Rotating Partners" ? "Random Partners" : saved.setup.mode, counts_toward_leaderboard: false, counts_toward_performance_analytics: false };
}
function mirrorNeeded(ctx, row, saved) {
  return !!saved.state && !Object.entries(mirrorFields(saved)).every(([k, v]) => eq(ctx.tournament[k], v));
}
async function mirror(e, ctx, row, saved) {
  if (!saved.state || !mirrorNeeded(ctx, row, saved)) return;
  await noLegacy(e, ctx.tournament.id);
  const t = await exactOne(e.Tournament, { id: ctx.tournament.id, tenant_id: ctx.scope.tenant_id, host_club_id: ctx.scope.club_id });
  if (!t || t.competition_engine !== ENGINE || t.competition_state_id !== row.id || t.competition_init_lock !== row.init_lock || !["Draft", "In Progress", "Completed"].includes(t.status)) fail2(409, "Tournament metadata requires review.");
  const fields = mirrorFields(saved), { status, partner_pairs: pairs } = fields;
  if (t.status !== "Draft" && (!eq(t.player_ids ?? [], saved.setup.playerIds) || t.format !== saved.state.format || !eq(t.partner_pairs ?? [], pairs) || t.counts_toward_leaderboard !== false || t.counts_toward_performance_analytics !== false)) fail2(409, "Tournament metadata changed separately. Review the exact saved competition.");
  if (Object.entries(fields).every(([k, v]) => eq(t[k], v))) return;
  if (t.status === "Completed" && status !== "Completed") fail2(409, "Completed competition cannot be reopened.");
  try {
    await e.Tournament.updateMany({ id: t.id, tenant_id: ctx.scope.tenant_id, host_club_id: ctx.scope.club_id, competition_engine: ENGINE, competition_state_id: row.id, competition_init_lock: row.init_lock, status: t.status }, { $set: fields });
  } catch {
  }
  const f = await exactOne(e.Tournament, { id: t.id, tenant_id: ctx.scope.tenant_id, host_club_id: ctx.scope.club_id });
  if (!f || f.competition_state_id !== row.id || !Object.entries(fields).every(([k, v]) => eq(f[k], v))) fail2(503, "Sporting state saved. Recover the exact operation to verify tournament metadata.");
  ctx.tournament = f;
}
async function initialize(e, ctx) {
  const table = e.CompetitionSession, t = ctx.tournament;
  await noLegacy(e, t.id);
  if (!["Draft", "In Progress", "Completed"].includes(t.status)) fail2(409, "Unsupported competition stage.");
  let row = await exactSession(table, ctx.scope);
  if (row) {
    if (row.engine !== ENGINE || !key4(row.init_lock) || row.init_lock !== t.competition_init_lock) fail2(409, "Competition setup needs review.");
    if (t.competition_state_id === row.id) return row;
    if (t.competition_state_id != null) fail2(409, "Competition link changed.");
  } else {
    if (t.status !== "Draft" || t.competition_state_id != null || t.competition_init_lock != null) fail2(409, "Competition setup is held for review; do not create a duplicate.");
    const lock = crypto.randomUUID();
    let changed;
    try {
      changed = await e.Tournament.updateMany({ id: t.id, tenant_id: ctx.scope.tenant_id, host_club_id: ctx.scope.club_id, competition_engine: ENGINE, status: "Draft", competition_init_lock: { $eq: null }, competition_state_id: { $eq: null } }, { $set: { competition_init_lock: lock } });
    } catch {
    }
    const read = await exactOne(e.Tournament, { id: t.id, tenant_id: ctx.scope.tenant_id, host_club_id: ctx.scope.club_id });
    if (changed?.updated !== 1 || read?.competition_init_lock !== lock || read.competition_state_id != null) fail2(409, "Another setup may be in progress. Refresh before retrying.");
    t.competition_init_lock = lock;
    const directory = await nativeDirectory(e, ctx.scope), initial = (t.player_ids ?? []).filter((id) => directory.some((p) => p.id === id));
    const setup = defaults(t.format, initial);
    if (t.partnership_type === "Singles") setup.mode = "Singles";
    else if (t.partnership_type === "Random Partners" && t.format === "Round Robin") {
      setup.mode = "Rotating Partners";
      setup.playoffMode = "none";
    }
    const fields = { ...ctx.scope, init_lock: lock, engine: ENGINE, status: "Draft", revision: 0, setup_json: JSON.stringify(setup), state_json: "null", receipts_json: "[]", consents_json: "{}" };
    try {
      await table.create(fields);
    } catch {
    }
    row = await exactSession(table, ctx.scope);
    if (!row || row.init_lock !== lock || row.engine !== ENGINE || row.revision !== 0) fail2(503, "Setup claim saved. Exact session creation requires review; never create a second row.");
  }
  try {
    await e.Tournament.updateMany({ id: t.id, tenant_id: ctx.scope.tenant_id, host_club_id: ctx.scope.club_id, competition_engine: ENGINE, competition_init_lock: row.init_lock, competition_state_id: { $eq: null } }, { $set: { competition_state_id: row.id } });
  } catch {
  }
  const fresh = await exactOne(e.Tournament, { id: t.id, tenant_id: ctx.scope.tenant_id, host_club_id: ctx.scope.club_id });
  if (fresh?.competition_state_id !== row.id || fresh.competition_init_lock !== row.init_lock) fail2(503, "Link save requires recovery.");
  ctx.tournament = fresh;
  return row;
}
async function view(e, ctx, row, { rehearsal, unpacked = null, directory = null }) {
  if (!row) {
    if (ctx.role === "player") fail2(403, "Competition fixtures not available.");
    return { role: ctx.role, tournamentId: ctx.tournament.id, notPrepared: true, format: ctx.tournament.format, rehearsal };
  }
  const p = unpacked ?? await unpack(row, ctx), base = { role: ctx.role, tournamentId: ctx.tournament.id, format: ctx.tournament.format, eventId: row.id, revision: row.revision, status: row.status, rehearsal, metadataPending: mirrorNeeded(ctx, row, p) };
  if (ctx.role === "player") {
    if (!p.setup.playerIds.includes(ctx.playerId)) fail2(403, "This account is not part of this competition.");
    return { ...base, ...releaseProjection(p.state, "player", ctx.playerId), consent: p.consents[ctx.playerId]?.accepted === true, duprReviewRequested: p.setup.duprReviewRequested };
  }
  const roster = p.state?.rosterSnapshot ?? [];
  return { ...base, setup: p.setup, roster: p.state ? roster : directory ?? await nativeDirectory(e, ctx.scope), ...releaseProjection(p.state, ctx.role, ctx.playerId) };
}
async function review(e, ctx, p, rehearsal) {
  if (!p.state || p.state.status !== "Completed") return { mode: "review_only", providerCalled: false, gate: "event_not_finalised", eligible: 0, excluded: [] };
  if (rehearsal || p.state.sandbox) return { mode: "review_only", providerCalled: false, gate: "unrated_environment", eligible: 0, excluded: [] };
  if (!p.setup.duprReviewRequested) return { mode: "review_only", providerCalled: false, gate: "event_not_opted_in", eligible: 0, excluded: [] };
  return { mode: "review_only", providerCalled: false, gate: "existing_dupr_transport_not_commissioned", eligible: 0, excluded: [], consented: p.setup.playerIds.filter((id) => p.consents[id]?.accepted === true).length };
}
async function nativeCompetitionRelease({ e, user, input, clock = () => (/* @__PURE__ */ new Date()).toISOString(), rehearsal = false }) {
  try {
    if (!input || typeof input !== "object" || Array.isArray(input) || Object.keys(input).some((k) => !["action", "tournamentId", "eventId", "operationId", "expectedRevision", "setup", "command", "consent"].includes(k))) return no(400, "Invalid competition request.");
    const ctx = await eventContext(e, user, input.tournamentId, Date.parse(clock()));
    let row = await exactSession(e.CompetitionSession, ctx.scope);
    if (input.action === "read") return ok(await view(e, ctx, row, { rehearsal }));
    if (input.action === "initialize") {
      if (ctx.role === "player") return no(403, "Host access required.");
      row = await initialize(e, ctx);
      return ok(await view(e, ctx, row, { rehearsal }));
    }
    if (!row || input.eventId !== row.id) return no(404, "Exact competition required.");
    const p = await unpack(row, ctx);
    if (input.action === "review_dupr") {
      if (ctx.role === "player") return no(403, "Host review only.");
      return ok({ review: await review(e, ctx, p, rehearsal) });
    }
    if (!["save_setup", "create_draw", "command", "consent", "sync_metadata"].includes(input.action) || !key4(input.operationId) || !Number.isInteger(input.expectedRevision)) return no(400, "Invalid competition command.");
    if (ctx.role === "player" && input.action !== "consent" || ctx.role !== "player" && input.action === "consent") return no(403, "Verified role required.");
    const h = await hex({ action: input.action, expectedRevision: input.expectedRevision, setup: input.setup ?? null, command: input.command ?? null, consent: input.consent ?? null });
    const receipt = p.receipts.find((x) => x.id === input.operationId);
    if (receipt) {
      if (receipt.actor !== user.id || receipt.hash !== h) return no(409, "Operation already used.");
      if (ctx.role !== "player" && p.state) {
        await noLegacy(e, ctx.tournament.id);
        await mirror(e, ctx, row, p);
      }
      return ok({ ...await view(e, ctx, row, { rehearsal }), alreadyApplied: true, appliedRevision: receipt.revision });
    }
    if (input.expectedRevision !== row.revision) return no(409, "Competition changed. Refresh first.");
    if (p.receipts.length >= RECEIPT_LIMIT) return no(409, "Competition operation history limit reached.");
    await noLegacy(e, ctx.tournament.id);
    if (p.state && ctx.role !== "player") await mirror(e, ctx, row, p);
    let setup = p.setup, state = p.state, consents = p.consents;
    if (input.action === "save_setup") {
      if (state) return no(409, "Draw is locked.");
      if (p.receipts.length >= 30) return no(409, "Setup history limit reached; create a new draft before play.");
      if (!rehearsal && input.setup?.duprReviewRequested) return no(409, "DUPR-rated mode is not commissioned for this format.");
      const directory = await nativeDirectory(e, ctx.scope);
      setup = validate(() => validateReleaseSetup(input.setup, directory)).setup;
      if (Number.isInteger(ctx.tournament.max_players) && setup.playerIds.length > ctx.tournament.max_players) return no(400, "Selected roster exceeds the competition capacity.");
    } else if (input.action === "create_draw") {
      if (!rehearsal && setup.duprReviewRequested) return no(409, "DUPR-rated mode is not commissioned for this format.");
      if (state || ctx.tournament.status !== "Draft") return no(409, "Draw already created.");
      if (Number.isInteger(ctx.tournament.max_players) && setup.playerIds.length > ctx.tournament.max_players) return no(400, "Selected roster exceeds the competition capacity.");
      const directory = await nativeDirectory(e, ctx.scope);
      state = validate(() => makeReleaseDraw({ ...ctx.tournament, format: setup.format }, setup, directory, { rehearsal }));
    } else if (input.action === "command") {
      const optional = ["correctScore", "hold"].includes(input.command?.kind);
      if (optional && (state?.scoreCorrections?.length ?? 0) + (state?.holdHistory?.length ?? 0) * 2 >= 20) return no(409, "Optional sporting review limit reached. Existing scores are retained.");
      if (!state || !input.command || Object.keys(input.command).some((k) => !["kind", "matchId", "a", "b", "serving", "qualifierOrderByPool", "tieReason", "reason", "scores"].includes(k))) return no(400, "Invalid sporting action.");
      if (["score", "correctScore"].includes(input.command.kind) && (!key4(input.command.matchId) || !Number.isInteger(input.command.a) || !Number.isInteger(input.command.b) || Math.min(input.command.a, input.command.b) < 0 || Math.max(input.command.a, input.command.b) > 99)) return no(400, "Enter two valid scores.");
      state = validate(() => applyReleaseCommand(state, { ...input.command, expectedRevision: state.revision }, clock));
    } else if (input.action === "consent") {
      if (!rehearsal || !setup.duprReviewRequested || !setup.playerIds.includes(ctx.playerId) || typeof input.consent !== "boolean") return no(409, "Explicit participant consent is not available.");
      consents = { ...consents, [ctx.playerId]: { accepted: input.consent, personId: ctx.personId, accountId: user.id, recordedAt: clock(), version: "dupr-event-review-v1" } };
    } else if (input.action === "sync_metadata" && !state) return no(409, "No draw to synchronise.");
    const revision = row.revision + 1;
    const nextReceipt = { id: input.operationId, actor: user.id, hash: h, revision, at: clock() };
    let packed, receiptFields;
    try {
      [packed, receiptFields] = await Promise.all([Promise.all([setup, state, consents].map(packCompetitionJSON)), packCompetitionReceipts([...p.receipts, nextReceipt])]);
    } catch {
      return no(409, "Competition exceeds tested storage capacity. No change was saved.");
    }
    const patch = { status: state?.status ?? "Draft", revision, setup_json: packed[0], state_json: packed[1], ...receiptFields, consents_json: packed[2] };
    if (!patchLimit(patch)) return no(409, "Competition exceeds tested storage limits.");
    const freshCtx = await eventContext(e, user, input.tournamentId, Date.parse(clock()));
    if (freshCtx.role !== ctx.role || freshCtx.playerId !== ctx.playerId || freshCtx.tournament.competition_state_id !== row.id) return no(403, "Access changed.");
    let count, writeError;
    try {
      count = (await e.CompetitionSession.updateMany({ ...ctx.scope, id: row.id, engine: ENGINE, init_lock: row.init_lock, revision: row.revision, status: row.status }, { $set: patch })).updated;
    } catch (err) {
      writeError = err;
    }
    const fresh = count === 1 ? { ...row, ...patch } : await exactSession(e.CompetitionSession, ctx.scope), now = await unpack(fresh, freshCtx), proof = now.receipts.find((r) => r.id === input.operationId && r.actor === user.id && r.hash === h && r.revision === revision);
    if (!proof) {
      if (fresh.revision !== row.revision) return no(409, "Competition changed. Refresh first.");
      if (writeError?.status === 429 || writeError?.response?.status === 429) return { status: 503, body: { success: false, error: "Service is temporarily busy. Your scores are retained on this device.", retryAfterSeconds: 15 } };
      return no(503, "Save not verified. Refresh; retry only the same operation.");
    }
    if (ctx.role !== "player" && now.state) await mirror(e, freshCtx, fresh, now);
    return ok({ ...await view(e, freshCtx, fresh, { rehearsal }), alreadyApplied: count !== 1, appliedRevision: revision });
  } catch (err) {
    if (err.status === 429 || err.response?.status === 429) return { status: 503, body: { success: false, error: "Service is temporarily busy. Your scores are retained on this device.", retryAfterSeconds: 15 } };
    return no(err.known ? err.status : 503, err.known ? err.message : "Competition unavailable. Refresh before retrying.");
  }
}

// src/lib/competitionReadBurst.js
async function competitionReadRoomId(scope) {
  const digest2 = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(["rallyhub-scoped-competition-read-burst-v1", scope.tenant_id, scope.club_id, scope.tournament_id])));
  const a = Array.from(new Uint8Array(digest2).slice(0, 16), (x) => x.toString(16).padStart(2, "0")).join("");
  return a.slice(0, 8) + "-" + a.slice(8, 12) + "-" + a.slice(12, 16) + "-" + a.slice(16, 20) + "-" + a.slice(20, 32);
}

// src/lib/competitionList.js
var key5 = (v) => typeof v === "string" && /^[A-Za-z0-9_-]{1,160}$/.test(v);
var active = (r, now) => r?.status === "active" && (!r.starts_at || Date.parse(r.starts_at) <= now) && (!r.ends_at || Date.parse(r.ends_at) > now);
var fail3 = (status, error) => ({ status, body: { success: false, error } });
async function nativeCompetitionList({ e, user, clock = Date.now }) {
  try {
    if (!key5(user?.id) || !key5(user.active_tenant_id) || !key5(user.active_club_id) || user.role !== "admin" && user.approval_status !== "approved") return fail3(403, "Verified club access required.");
    const tenant_id = user.active_tenant_id, club_id = user.active_club_id;
    let admin = user.role === "admin", hostIds = null, playerId = null, revokedIds = /* @__PURE__ */ new Set();
    const now = clock();
    if (!admin) {
      const policy = await exactOne(e.TenantAccessPolicy, { tenant_id });
      if (policy && policy.enforcement_mode !== "legacy_full_access") return fail3(403, "Competition entitlement requires review.");
      const grants = await exactRows(e.ClubUserAccess, { tenant_id, club_id, user_id: user.id }, 51);
      if (grants.some((g) => ["revoked", "suspended"].includes(g.status)) || grants.filter((g) => active(g, now)).length !== 1) return fail3(403, "Verified club grant required.");
      admin = user.active_club_role === "club_admin" && grants.some((g) => g.permission_bundle === "club_admin" && active(g, now));
      if (!admin) {
        const grant = grants.find((g) => active(g, now));
        if (grant?.permission_bundle === "member" && grant.relationship_type === "member" && key5(grant.person_id) && key5(grant.player_id)) {
          const [person, player] = await Promise.all([exactOne(e.Person, { tenant_id, id: grant.person_id }), exactOne(e.Player, { tenant_id, club_id, id: grant.player_id })]);
          if (person?.linked_user_id === user.id && player?.person_id === person.id && eligible(player)) playerId = player.id;
        }
        const host = await exactRows(e.TournamentUserAccess, { tenant_id, user_id: user.id }, 101);
        revokedIds = new Set(host.filter((g) => ["revoked", "suspended"].includes(g.status)).map((g) => g.tournament_id));
        const activeHosts = host.filter((g) => active(g, now) && ["event_host", "event_manager"].includes(g.role) && !revokedIds.has(g.tournament_id) && g.tournament_club_id === club_id);
        hostIds = new Set(activeHosts.filter((g) => activeHosts.filter((x) => x.tournament_id === g.tournament_id).length === 1).map((g) => g.tournament_id));
      }
    }
    const q = { tenant_id, host_club_id: club_id, competition_engine: ENGINE };
    const rows = await e.Tournament.filter(q, "-updated_date", 101);
    if (!Array.isArray(rows) || rows.length >= 101 || rows.some((t) => t.tenant_id !== tenant_id || t.host_club_id !== club_id || t.competition_engine !== ENGINE || !formats.includes(t.format))) return fail3(409, "Competition list requires review.");
    const tournaments = rows.filter((t) => admin || hostIds?.has(t.id) || playerId && !revokedIds.has(t.id) && ["In Progress", "Completed"].includes(t.status) && t.player_ids?.includes(playerId)).map((t) => ({ id: t.id, name: t.name, format: t.format, status: t.status, start_date: t.start_date, end_date: t.end_date, location: t.location, description: admin || hostIds?.has(t.id) ? t.description : void 0, partnership_type: t.partnership_type, player_ids: [], player_count: t.player_ids?.length ?? 0, competition_engine: ENGINE, created_date: t.created_date, updated_date: t.updated_date, counts_toward_leaderboard: false, counts_toward_performance_analytics: false }));
    return { status: 200, body: { success: true, tournaments } };
  } catch (e2) {
    return fail3(e2?.known ? e2.status : 503, e2?.known ? e2.message : "Competition list unavailable.");
  }
}

// src/lib/competitionHostAccess.js
var hostAccessRoomId = (scope) => competitionReadRoomId({ ...scope, tournament_id: "host-" + scope.tournament_id });

// src/lib/competitionCreate.js
var digest = async (v) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(v)))), (b) => b.toString(16).padStart(2, "0")).join("");
async function competitionCreateRoomId(user, op) {
  const d = await digest(["competition-create-v1", user.id, user.active_tenant_id, user.active_club_id, op]);
  return d.slice(0, 8) + "-" + d.slice(8, 12) + "-" + d.slice(12, 16) + "-" + d.slice(16, 20) + "-" + d.slice(20, 32);
}

// ../tmp/sharedCompetition-production.ts
var fail4 = (status, error) => Response.json({ success: false, error }, { status, headers: { "Cache-Control": "private, no-store" } });
var key6 = (x) => typeof x === "string" && /^[A-Za-z0-9_-]{1,160}$/.test(x);
Deno.serve(async (req) => {
  try {
    if (req.method !== "POST") return fail4(405, "POST required.");
    const raw = await req.text();
    if (raw.length > 16e3) return fail4(413, "Request too large.");
    const input = JSON.parse(raw);
    if (!input || typeof input !== "object" || Array.isArray(input)) return fail4(400, "Invalid competition request.");
    const b = createClientFromRequest(req), auth = await b.auth.me();
    if (!auth?.id) return fail4(401, "Sign in.");
    const user = { id: auth.id, role: auth.role, approval_status: auth.approval_status, active_tenant_id: auth.active_tenant_id, active_club_id: auth.active_club_id, active_club_role: auth.active_club_role };
    const e = b.asServiceRole.entities;
    let out;
    if (input.action === "native_list") {
      if (Object.keys(input).length !== 1) return fail4(400, "Invalid competition list request.");
      out = await nativeCompetitionList({ e, user });
    } else if (["host_options", "host_set"].includes(input.action)) {
      if (!key6(input.tournamentId) || !key6(user.active_tenant_id) || !key6(user.active_club_id)) return fail4(400, "Exact competition required.");
      const scope = { tenant_id: user.active_tenant_id, club_id: user.active_club_id, tournament_id: input.tournamentId };
      const actor = b.asServiceRole.actors.CompetitionCreateGate(await hostAccessRoomId(scope));
      out = await actor.hostAccess({ user, input });
    } else if (input.action === "create") {
      if (!key6(input.operationId) || !key6(user.active_tenant_id) || !key6(user.active_club_id)) return fail4(400, "Exact creation request required.");
      const actor = b.asServiceRole.actors.CompetitionCreateGate(await competitionCreateRoomId(user, input.operationId));
      out = await actor.create({ user, input });
    } else if (input.action === "read") {
      if (Object.keys(input).some((k) => !["action", "tournamentId"].includes(k)) || !key6(input.tournamentId) || !key6(user.active_tenant_id) || !key6(user.active_club_id)) return fail4(400, "Exact competition required.");
      const scope = { tenant_id: user.active_tenant_id, club_id: user.active_club_id, tournament_id: input.tournamentId };
      const actor = b.asServiceRole.actors.CompetitionReadBurst(await competitionReadRoomId(scope));
      out = await actor.read({ scope, user });
    } else out = await nativeCompetitionRelease({ e, user, input, rehearsal: false });
    return Response.json(out.body, { status: out.status, headers: { "Cache-Control": "private, no-store", ...out.body.retryAfterSeconds ? { "Retry-After": String(out.body.retryAfterSeconds) } : {} } });
  } catch (e) {
    if (e?.status === 429) return Response.json({ success: false, error: "Service temporarily busy. Your saved request can be recovered.", retryAfterSeconds: 15 }, { status: 503, headers: { "Retry-After": "15", "Cache-Control": "private, no-store" } });
    return fail4([400, 401, 403, 404, 409].includes(e?.status) ? e.status : 503, "Competition unavailable. Recover the exact saved operation.");
  }
});
