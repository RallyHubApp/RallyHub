export function tournamentSeedDraftKey(tournament,rehearsal=false){
  return 'rallyhub:seed:'+(rehearsal?'rehearsal:'+tournament.rehearsalEventId:'live:'+tournament.id);
}
export function readTournamentSeedDraft(storage,tournament,rehearsal=false,handoffId=null){
  try{
    const draft=JSON.parse(storage.getItem(tournamentSeedDraftKey(tournament,rehearsal)));
    if(!Array.isArray(draft?.ids)||handoffId&&draft.handoffId!==handoffId)return null;
    const ids=[...new Set(draft.ids.filter(x=>typeof x==='string'&&x))];
    return ids.length?{...draft,ids}:null;
  }catch{return null;}
}
export function parseTournivalSetupState(tournament){
  try{
    const saved=tournament?.tournival_state??(String(tournament?.format||'').toLowerCase()==='tournival'?tournament.kotc_state:null);
    return typeof saved==='string'?JSON.parse(saved):saved||null;
  }catch{return null;}
}
export function hasRehearsalDraw(state){
  return !!(state?.rounds?.length||state?.matches?.length||state?.drawPreparedAt||
    state?.actualStartedAt||state?.knockoutState||
    Object.values(state?.results||{}).some(round=>round&&Object.keys(round).length));
}
export function liveSeedSource(saved,draft){
  const confirmed=Array.isArray(saved?.seedOrder)&&saved.seedOrder.length?{ids:saved.seedOrder,confirmed:saved.seedOrderConfirmed===true}:null;
  if((hasRehearsalDraw(saved)||saved?.seedOrderLocked===true)&&confirmed)return confirmed;
  return draft?.ids?.length?{ids:draft.ids,confirmed:false,fallback:confirmed}:confirmed;
}
export function reconcileRehearsalSeeds(source,playerIds){
  if(!source?.ids?.length)return null;
  const eligible=[...new Set(playerIds.filter(id=>typeof id==='string'&&id))],set=new Set(eligible);
  const known=[...new Set(source.ids.filter(id=>set.has(id)))];
  if(!known.length)return source.fallback?reconcileRehearsalSeeds(source.fallback,eligible):null;
  const knownSet=new Set(known);
  return {seedOrder:[...known,...eligible.filter(id=>!knownSet.has(id))],
    seedOrderConfirmed:source.confirmed===true&&known.length===eligible.length&&known.length===source.ids.length};
}
export function inheritRehearsalSeeds(state,source,playerIds){
  // Never rebuild a prepared or played rehearsal when the live ranking changes.
  if(hasRehearsalDraw(state))return state;
  const seed=reconcileRehearsalSeeds(source,playerIds);
  return seed?{...state,...seed,seedOrderLocked:false}:state;
}
export function orderRehearsalRows(rows,source){
  const ordered=reconcileRehearsalSeeds(source,rows.map(r=>r.playerId));
  if(!ordered)return rows;
  const positions=new Map(ordered.seedOrder.map((id,i)=>[id,i]));
  return [...rows].sort((a,b)=>(positions.get(a.playerId)??Infinity)-(positions.get(b.playerId)??Infinity));
}


// A confirmation belongs to an exact set of playing registrations.
export function seedOrderMatchesRoster(seedOrder,playerIds){
 if(!Array.isArray(seedOrder)||!Array.isArray(playerIds)||!playerIds.length||seedOrder.length!==playerIds.length)return false;
 const roster=new Set(playerIds);
 return roster.size===playerIds.length&&new Set(seedOrder).size===seedOrder.length&&seedOrder.every(id=>typeof id==='string'&&id&&roster.has(id));
}
