import {resolveTournivalResult} from '../../base44/functions/legacyTournamentManager/tournivalServingAtHorn.js';
/**
 * Tournival V1 pure scheduling domain. No KOTC state, payment, network or
 * communication side effects. Server persistence must enforce compare-and-swap.
 */
import {tournivalRecoveryMinutes,tournivalUnavailableIds} from './tournivalRecovery.js';
export {DEFAULT_TOURNIVAL_RECOVERY_MINUTES} from './tournivalRecovery.js';
const ids = match => [...(match.teamA || []), ...(match.teamB || [])];
export function indexTournivalMatches(rounds) {
  return rounds.flatMap(round => round.courts.map((court, i) => ({
    id: `qualification:${round.roundNumber}:${i + 1}`,
    round: round.roundNumber, order: i,
    teamA: [...court.teamA], teamB: [...court.teamB],
    status: 'waiting', court: null, revision: 0, result: null,
  })));
}

export function verifyCourtIntegrity(matches, courts) {
  const active = matches.filter(m => m.status === 'playing');
  const courtsSeen = new Set(), playersSeen = new Set();
  for (const m of active) {
    if (!Number.isInteger(m.court) || m.court < 1 || m.court > courts || courtsSeen.has(m.court)) {
      throw new Error('Court collision or invalid court assignment');
    }
    courtsSeen.add(m.court);
    for (const player of ids(m)) {
      if (playersSeen.has(player)) throw new Error('Player scheduled on overlapping matches');
      playersSeen.add(player);
    }
  }
  return true;
}

/**
 * Allocate eligible waiting matches to free courts, lowest round first.
 * No result is ever synthesised. A blocked fixture is skipped in favour of
 * a later eligible one, and matches already playing are untouched.
 */
/** @param {any[]} matches
 * @param {{courts?:number,unavailable?:number[],restUntil?:Record<string,number>,at?:number,paused?:boolean}} [options]
 */
export function qualificationQueue(matches,{unavailable=[],restUntil={},at=Date.now()}={}){
 const engaged=new Set(matches.filter(m=>m.status==='playing').flatMap(ids));
 const blocked=new Set(unavailable),last=new Map();
 for(const m of matches.filter(m=>m.status==='completed'))for(const p of ids(m))last.set(p,Math.max(last.get(p)||0,m.finishedAt||0));
 return matches.filter(m=>m.status==='waiting').map(m=>{
  const players=ids(m), unavailableIds=players.filter(p=>blocked.has(p)||engaged.has(p)||(restUntil[p]??0)>at);
  const onCourtIds=players.filter(p=>engaged.has(p));
  const absentIds=players.filter(p=>blocked.has(p));
  const restingIds=players.filter(p=>!blocked.has(p)&&!engaged.has(p)&&(restUntil[p]??0)>at);
  const valid=players.length===4&&new Set(players).size===4;
  return {...m,ready:valid&&!unavailableIds.length,unavailableIds,onCourtIds,absentIds,restingIds,
   recoveryEndsAt:Math.max(0,...restingIds.map(p=>restUntil[p]||0)),
   canOverrideRecovery:valid&&!absentIds.length&&!onCourtIds.length&&restingIds.length>0,
   waitPriority:players.reduce((sum,p)=>sum+(last.get(p)||0),0)};
 }).sort((a,b)=>(a.deferredUntilRound??a.round)-(b.deferredUntilRound??b.round)||a.waitPriority-b.waitPriority||a.order-b.order||a.id.localeCompare(b.id));
}
export function scheduleTournivalCourts(matches, {
  courts, unavailable = [], restUntil = {}, at = Date.now(), paused = false, preferredCourt = null,
} = {}) {
  if (!Number.isInteger(courts) || courts < 1) throw new Error('Invalid court count');
  verifyCourtIntegrity(matches, courts);
  if (paused) return { matches, assignments: [] };
  const blocked = new Set(unavailable);
  const active = matches.filter(m => m.status === 'playing');
  const occupied = new Set(active.map(m => m.court));
  const engaged = new Set(active.flatMap(ids));
  const next = matches.map(m => ({...m}));
  const assignments = [];
  const queue = qualificationQueue(next,{unavailable,restUntil,at}).map(m=>next.find(x=>x.id===m.id));
  const courtOrder=Array.from({length:courts},(_,i)=>i+1).sort((a,b)=>Number(b===preferredCourt)-Number(a===preferredCourt));
  for(const court of courtOrder) {
    if(occupied.has(court))continue;
    const candidate=queue.find(m => m.status==='waiting' &&
      ids(m).length===4 && new Set(ids(m)).size===4 &&
      ids(m).every(p => !blocked.has(p) && !engaged.has(p) && (restUntil[p] ?? 0) <= at));
    if(!candidate)continue;
    candidate.status='playing';
    candidate.court=court;
    candidate.revision++;
    candidate.calledAt=at;
    candidate.startedAt=at; // legacy allocation timestamp; actual start is recorded separately
    candidate.actualMatchStartedAt=null;
    assignments.push({matchId:candidate.id,court});
    for(const p of ids(candidate))engaged.add(p);
  }
  verifyCourtIntegrity(next,courts);
  return {matches:next,assignments};
}

/** Immutable, version-guarded, idempotent score mutation (transaction boundary). */
export function recordTournivalResult(matches, {
  matchId, expectedRevision, idempotencyKey, scoreA, scoreB, matchFormat = 'first_11_by1', servingSideAtHorn,
}, validate) {
  if(!idempotencyKey)throw new Error('Idempotency key required');
  const target=matches.find(m=>m.id===matchId);
  if(!target)throw new Error('Unknown match');
  if(target.operationKey===idempotencyKey) return {matches,duplicate:true,match:target};
  if(target.status!=='playing')throw new Error('Match not active');
  if(target.revision!==expectedRevision)throw new Error('Stale match revision');
  const valid=validate(scoreA,scoreB,matchFormat,servingSideAtHorn);
  if(!valid.valid)throw new Error(valid.error);
  const result=resolveTournivalResult(scoreA,scoreB,matchFormat,servingSideAtHorn);
  if(!result)throw new Error('A tied result requires the serving team at the horn.');
  const changed={...target,status:'completed',completedCourt:target.court,court:null,finishedAt:Date.now(),scoreConfirmedAt:Date.now(),
    result,revision:target.revision+1,operationKey:idempotencyKey};
  return {matches:matches.map(m=>m.id===matchId?changed:m),duplicate:false,match:changed};
}

export function startTournivalMatch(matches,id,at=Date.now()){
 const m=matches.find(x=>x.id===id);
 if(!m||m.status!=='playing')throw Error('Match must be allocated first');
 if(m.actualMatchStartedAt!=null)return matches;
 return matches.map(x=>x.id===id?{...x,actualMatchStartedAt:at,revision:x.revision+1}:x);
}

export function adjustOpeningMatches(state,{kind,matchId,court,playerId}){
 const matches=state.matches||[], opening=matches.some(m=>m.round<=2&&m.status!=='completed');
 if(!opening||state.knockoutState)throw Error('Opening adjustments are closed');
 const movable=m=>m&&m.round<=2&&m.status!=='completed'&&m.actualMatchStartedAt==null;
 const release=m=>({...m,status:'waiting',court:null,calledAt:null,startedAt:null,actualMatchStartedAt:null,revision:m.revision+1});
 let next=matches, unavailable=[...(state.unavailablePlayerIds||[])], delayed=[...(state.delayedPlayerIds||[])];
 const target=matches.find(m=>m.id===matchId);
 if(kind==='move'){
  if(!movable(target)||target.status!=='playing'||!Number.isInteger(court)||court<1||court>state.numCourts||court===target.court)throw Error('Select an unstarted match and another court');
  const other=matches.find(m=>m.status==='playing'&&m.court===court);
  if(other&&!movable(other))throw Error('Destination match already started or outside opening rounds');
  next=matches.map(m=>m.id===target.id?{...m,court,revision:m.revision+1}:m.id===other?.id?{...m,court:target.court,revision:m.revision+1}:m);
 }else if(kind==='defer'){
  if(!movable(target))throw Error('Only unstarted opening matches can be deferred');
  next=matches.map(m=>m.id===target.id?{...release(m),deferredUntilRound:3}:m);
 }else if(kind==='advance'){
  if(!movable(target)||target.status!=='waiting')throw Error('Select a waiting opening match');
  next=matches.map(m=>m.id===target.id?{...m,deferredUntilRound:0,revision:m.revision+1}:m);
 }else if(kind==='delay'){
  if(!state.playerIds.includes(playerId)||unavailable.includes(playerId)||matches.some(m=>m.status==='playing'&&m.actualMatchStartedAt!=null&&ids(m).includes(playerId)))throw Error('Player unavailable or already playing');
  if(matches.some(m=>m.status==='playing'&&ids(m).includes(playerId)&&!movable(m)))throw Error('Player has a later match allocated');
  unavailable.push(playerId);delayed.push(playerId);
  next=matches.map(m=>m.status==='playing'&&ids(m).includes(playerId)?release(m):m);
 }else if(kind==='arrive'){
  if(!delayed.includes(playerId))throw Error('Player is not marked delayed');
  delayed=delayed.filter(p=>p!==playerId);unavailable=unavailable.filter(p=>p!==playerId);
 }else throw Error('Unknown adjustment');
 verifyCourtIntegrity(next,state.numCourts);
 return {...state,matches:next,unavailablePlayerIds:unavailable,delayedPlayerIds:delayed};
}

export function callTournivalRecoveryMatch(state,matchId,at=Date.now()){
 if(!state.actualStartedAt||state.knockoutState||state.paused)throw Error('Resume qualification allocations first');
 const matches=state.matches||[],unavailable=tournivalUnavailableIds(state);
 const restUntil=tournivalRecoveryMinutes(state.restMinutes)?state.restUntil||{}:{};
 const entry=qualificationQueue(matches,{unavailable,restUntil,at}).find(m=>m.id===matchId);
 if(!entry||(!entry.canOverrideRecovery&&!entry.ready))throw Error('A player is still on court or unavailable; only recovery can be overridden');
 const occupied=new Set(matches.filter(m=>m.status==='playing').map(m=>m.court));
 const court=Array.from({length:state.numCourts},(_,i)=>i+1).find(n=>!occupied.has(n));
 if(!court)throw Error('No court is free');
 return moveUnstartedMatch(state,matchId,court,at);
}

export function moveUnstartedMatch(state,matchId,court,at=Date.now()){
 const matches=state.matches||[],target=matches.find(m=>m.id===matchId),other=matches.find(m=>m.status==='playing'&&m.court===court);
 if(state.knockoutState||!target||target.status==='completed'||target.actualMatchStartedAt!=null||!Number.isInteger(court)||court<1||court>state.numCourts||other?.actualMatchStartedAt!=null)throw Error('Choose an unstarted match and available or unstarted court');
 if(target.id===other?.id)return state;
 const next=matches.map(m=>m.id===target.id?{...m,status:'playing',court,calledAt:at,startedAt:at,revision:m.revision+1}:m.id===other?.id?{...m,status:target.status,court:target.court??null,calledAt:target.status==='waiting'?null:m.calledAt,startedAt:target.status==='waiting'?null:m.startedAt,revision:m.revision+1}:m);
 if(ids(target).some(p=>tournivalUnavailableIds(state).includes(p)))throw Error('Player unavailable');
 verifyCourtIntegrity(next,state.numCourts);return {...state,matches:next};
}

export function changeQualificationAvailability(state,playerId,action,at=Date.now()){
 if(!['late','withdraw','reinstate','unavailable','injured','sick'].includes(action))throw Error('Unknown roster action');
 if(state.knockoutState||!state.playerIds?.includes(playerId)||!state.matches?.length)throw Error('Select a qualification roster player.');
 if((state.withdrawnPlayerIds||[]).includes(playerId))throw Error('This player was permanently replaced.');
 const release=action!=='reinstate';
 if(release&&state.matches.some(m=>m.status==='playing'&&m.actualMatchStartedAt!=null&&ids(m).includes(playerId)))throw Error('Resolve the active match first.');
 const unavailable=new Set(state.unavailablePlayerIds||[]),delayed=new Set(state.delayedPlayerIds||[]);
 if(release)unavailable.add(playerId);else unavailable.delete(playerId);
 if(action==='late')delayed.add(playerId);else delayed.delete(playerId);
 const adjusted=state.matches.map(m=>release&&m.status==='playing'&&m.actualMatchStartedAt==null&&ids(m).includes(playerId)
  ?{...m,status:'waiting',court:null,calledAt:null,startedAt:null,actualMatchStartedAt:null,revision:m.revision+1}:m);
 const matches=state.actualStartedAt
  ?scheduleTournivalCourts(adjusted,{courts:state.numCourts,unavailable:[...unavailable],restUntil:state.restUntil||{},at,paused:state.paused===true}).matches
  :adjusted;
 return {...state,matches,unavailablePlayerIds:[...unavailable],delayedPlayerIds:[...delayed],rosterHistory:[...(state.rosterHistory||[]),{playerId,action,at:new Date(at).toISOString()}]};
}
