// Plan only: does not modify the existing proposal or start any match.
export function planKotcOpeningRedraw({session, round, participants, benchIds, assignedIds = []}) {
  if (session.status !== 'ready' || session.actual_first_round_start || session.current_round_number !== 1 ||
      session.current_round_id !== round.id || round.round_number !== 1 || round.status !== 'proposed' || round.started_at) {
    return {valid:false, reason:'Round 1 has already started or changed.'};
  }
  const available = participants.filter(p => ['present','registered','confirmed'].includes(p.status));
  const resting = participants.filter(p => p.status === 'voluntary_rest' &&
    p.availability_effective_from_round === 1 && p.available_again_from_round === 2);
  const included = [...available, ...resting];
  const rosterIds = new Set(included.map(p => p.id));
  const n = Number(session.available_court_limit);
  if (!Number.isInteger(n) || n < 1 || rosterIds.size !== included.length) {
    return {valid:false, reason:'Review the saved court and roster settings.'};
  }
  const courts = Math.min(n, Math.floor(available.length / 4));
  if (!courts) return {valid:false,reason:'At least four players must be available.'};
  const benchCount = included.length - courts * 4;
  const bench = [...new Set(benchIds ?? resting.map(p=>p.id))];
  const missingRest = resting.some(p => !bench.includes(p.id));
  const invalidBench = bench.length !== benchCount || bench.some(id=>!rosterIds.has(id)) || missingRest;
  const unavailableIds = assignedIds.filter(id=>!available.some(p=>p.id===id) || bench.includes(id));
  return {valid:!invalidBench, reason:invalidBench?`Choose exactly ${benchCount} eligible bench players, including anyone marked to sit out this round.`:null,
    courts, benchCount, benchIds:bench, unavailableIds,
    courtCandidateIds:available.filter(p=>!bench.includes(p.id)).map(p=>p.id)};
}
