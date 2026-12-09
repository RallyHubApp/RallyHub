export const ROSTER_UNDO_REASON = 'Roster substitution: undo last replacement';
const playersIn = ({teamA,teamB}) => [...teamA,...teamB];
const teamsEqual = (a,b) => JSON.stringify([a.teamA,a.teamB]) === JSON.stringify([b.teamA,b.teamB]);

// Store only the fixtures changed by the operation, never a tournament snapshot.
export function recordReplacementUndo(before, after, outgoing, incoming, attendance = null) {
  if (before.playerIds.includes(incoming)) throw new Error('Replacement is already in the draw.');
  const old = new Map(before.matches.map(match => [match.id, match]));
  const matchIds = after.matches.filter(match => !teamsEqual(match, old.get(match.id))).map(match => match.id);
  if (!matchIds.length) throw new Error('No fixtures were replaced.');
  const history = after.rosterHistory;
  return {...after,rosterHistory:[...history.slice(0,-1),{
    ...history.at(-1),undo:{outgoing,incoming,matchIds,attendance}
  }]};
}

export function inspectReplacementUndo(state) {
  const operation = state?.rosterHistory?.at(-1);
  const undo = operation?.undo;
  if (!undo || !['replace','replacement'].includes(operation.action)) return null;
  const blocked = reason => ({...undo,reason});
  const {outgoing,incoming,matchIds} = undo;
  if (state.knockoutState || ['Completed','Cancelled'].includes(state.status))
    return blocked('Undo is unavailable once knockout play begins or the event closes.');
  if (outgoing !== operation.playerId || incoming !== operation.incoming || outgoing === incoming ||
      !state.playerIds?.includes(outgoing) || !state.playerIds?.includes(incoming) ||
      !state.withdrawnPlayerIds?.includes(outgoing) || state.withdrawnPlayerIds?.includes(incoming) ||
      state.seedOrder?.includes(incoming) || !Array.isArray(matchIds) || !matchIds.length)
    return blocked('The roster has changed. This replacement can no longer be undone.');
  const matches = state.matches || [];
  const targets = matches.filter(match => playersIn(match).includes(incoming));
  const keys = new Set(matchIds);
  if (keys.size !== matchIds.length || targets.length !== keys.size || targets.some(match => !keys.has(match.id)))
    return blocked('The fixtures involving this player have changed.');
  if (targets.some(match => !['waiting','playing'].includes(match.status) || match.actualMatchStartedAt != null ||
      match.result || state.results?.[match.round]?.[(state.rounds.find(r=>r.roundNumber===match.round)?.courts[match.order]?.courtNumber)]))
    return blocked('One of these matches has already started or been scored.');
  if (targets.some(match => matches.some(other => other.round === match.round && playersIn(other).includes(outgoing)) ||
      !state.rounds.some(round => round.roundNumber === match.round && round.courts[match.order] && teamsEqual(round.courts[match.order],match))))
    return blocked('The original player’s round no longer matches the saved replacement.');
  return {...undo,reason:null};
}

export function undoQualificationReplacement(state, at = new Date().toISOString()) {
  const undo = inspectReplacementUndo(state);
  if (!undo || undo.reason) throw new Error(undo?.reason || 'There is no replacement to undo.');
  const {outgoing,incoming,matchIds} = undo;
  const keys = new Set(matchIds);
  const swap = ids => ids.map(id => id === incoming ? outgoing : id);
  const matches = state.matches.map(match => keys.has(match.id)
    ? {...match,teamA:swap(match.teamA),teamB:swap(match.teamB),revision:Number(match.revision||0)+1}
    : match);
  const updated = new Map(matches.filter(m=>keys.has(m.id)).map(m=>[`${m.round}:${m.order}`,m]));
  const rounds = state.rounds.map(round => ({...round,courts:round.courts.map((court,order) => {
    const match = updated.get(`${round.roundNumber}:${order}`);
    return match ? {...court,teamA:match.teamA,teamB:match.teamB} : court;
  })}));
  return {...state,matches,rounds,playerIds:state.playerIds.filter(id=>id!==incoming),
    withdrawnPlayerIds:state.withdrawnPlayerIds.filter(id=>id!==outgoing),
    rosterHistory:[...state.rosterHistory,{action:'undo-replacement',playerId:outgoing,incoming,at}]};
}
