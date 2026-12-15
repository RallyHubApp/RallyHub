import {yellowQualificationStartIsComplete} from '../../shared/tournivalYellowWaveGuard.js';
import {hasTournivalTieDecision,isTournivalTimedMode,TIMED_SERVING_TIEBREAK} from './tournivalServingAtHorn.js';
import {compassKnockoutComplete,tournivalCompassSetupError} from '../../shared/tournivalCompass.js';
/**
 * Validates inbound Tournival host state before persistence. Independent of KOTC.
 * This guards sporting invariants and corrections but is NOT an atomic DB lock.
 */
export function validateTournivalStateTransition(current:any,next:any,{
  playerIds=[],correctionReason=''
}: {playerIds?:string[];correctionReason?:string}={}) {
 const fail=(message:string):{valid:false;error:string;corrections?:number;added?:number}=>({valid:false,error:message});
 if(!next||typeof next!=='object'||!Array.isArray(next.rounds))
  return fail('A valid Tournival fixture structure is required.');
 if(!yellowQualificationStartIsComplete(current,next))return fail('Wait for every eligible Yellow timed court to be ready before starting the round.');
 if(!Number.isInteger(next.numRounds)||next.numRounds<2||next.numRounds>6)
  return fail('Qualification rounds must be between 2 and 6.');
 if(!Number.isInteger(next.numCourts)||next.numCourts<1||next.numCourts>16)
  return fail('Invalid Tournival court count.');
 if(next.rounds.length!==0&&next.rounds.length!==next.numRounds)
  return fail('Draw must contain exactly the configured qualification rounds.');
 const playoffMode=next.playoffFormat??'standard';
 if(!['standard','compass'].includes(playoffMode))return fail('Invalid playoff format.');
 if((current?.actualStartedAt||current?.knockoutState)&&(current?.playoffFormat??'standard')!==playoffMode)
  return fail('Playoff format cannot be changed after play starts.');
 const compassError=tournivalCompassSetupError({playoffFormat:playoffMode,numCourts:next.numCourts,knockoutPairs:next.knockoutPairs});
 if(compassError)return fail(compassError);
 if(next.knockoutState?.bracket?.length&&(next.knockoutState.playoffFormat??'standard')!==playoffMode)
  return fail('Knockout bracket does not match the selected playoff format.');
 if(playoffMode==='compass'&&next.status==='Completed'&&!compassKnockoutComplete(next.knockoutState))
  return fail('Finish all four Compass placements before publishing results.');
 const eligible=new Set(playerIds);
 for(const round of next.rounds) {
  const assigned=new Set<string>();
  if(!Number.isInteger(round.roundNumber)||round.roundNumber<1||round.roundNumber>next.numRounds)
   return fail('Invalid qualification round number.');
  if(!Array.isArray(round.courts)||round.courts.length>(next.qualificationGames?Math.floor(eligible.size/4):next.numCourts))
   return fail('Too many fixtures for configured courts.');
  for(const court of round.courts){
   const a=court.teamA||[],b=court.teamB||[],ids=[...a,...b];
   if(a.length!==2||b.length!==2||new Set(ids).size!==4)
    return fail('Each qualification match requires four distinct players.');
   if(ids.some(id=>!eligible.has(id)||assigned.has(id)))
    return fail('Unavailable, unknown or overlapping player in qualification round.');
   for(const id of ids)assigned.add(id);
  }
 }
 if(next.status==='Completed' && !next.knockoutState?.bracket?.some((m:any)=>m.stage==='Final'&&m.result))
  return fail('Final cannot be published without a confirmed final result.');
 if(next.results && (typeof next.results!=='object'||Array.isArray(next.results)))
  return fail('Invalid result record.');
 const format=String(next.matchFormat||'first_11_by1');
 function validScore(result:any,matchFormat:string) {
  if(!result)return false;
  const a=Number(result.scoreA),b=Number(result.scoreB);
  if(!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<0)return false;
  if(a===b)return isTournivalTimedMode(matchFormat)&&hasTournivalTieDecision(result);
  if(result.servingSideAtHorn!==undefined||result.method===TIMED_SERVING_TIEBREAK)return false;
  if(result.winner!==(a>b?'A':'B'))return false;
  if(matchFormat.startsWith('timed_'))return true;
  const winner=Math.max(a,b),loser=Math.min(a,b);
  const rule=/^first_(11|15|21)_by([12])$/.exec(matchFormat);
  if(rule){const target=Number(rule[1]),margin=Number(rule[2]);return margin===1?winner===target&&loser<target:winner>=target&&winner-loser>=2&&(winner===target||winner-loser===2);}
  return false;
 }
 const fixtures=new Map<string,any>();
 for(const round of next.rounds)for(const court of round.courts){
  fixtures.set(`${round.roundNumber}:${court.courtNumber}`,court);
 }
 const currentResults=current?.results||{},nextResults=next.results||{};
 let corrections=0,added=0;
 for(const [roundNumber,record] of Object.entries(nextResults)){
  if(!record||typeof record!=='object')return fail('Invalid round scores.');
  for(const [courtNumber,result] of Object.entries(record as any)){
   if(!fixtures.has(`${roundNumber}:${courtNumber}`))
    return fail('Score refers to an unknown fixture.');
   if(!validScore(result,format))return fail('Score violates match format.');
   const prior=currentResults?.[roundNumber]?.[courtNumber];
   if(prior){
    if(JSON.stringify(prior)!==JSON.stringify(result))corrections++;
   }else added++;
  }
 }
 for(const [roundNumber,record] of Object.entries(currentResults)){
  for(const [courtNumber,prior] of Object.entries((record||{}) as any)){
   const updated=nextResults?.[roundNumber]?.[courtNumber];
   if(!updated)return fail('A confirmed score cannot be silently removed.');
  }
 }
 if(corrections&&String(correctionReason).trim().length<6)
  return fail('Score corrections require an audit reason.');
 // Validate the server-authoritative continuous-court projection for EVERY
 // writer, not just delegated hosts. A stale/malformed host snapshot may not
 // remove matches, invent players, or double-book a player/court.
 if(next.matches!==undefined) {
  if(!Array.isArray(next.matches))return fail('Invalid match list.');
  const seenMatchIds=new Set<string>(),activeCourts=new Set<number>(),activePlayers=new Set<string>();
  for(const match of next.matches){
   if(typeof match.id!=='string'||!match.id||seenMatchIds.has(match.id))
    return fail('Missing or duplicate match identity.');
   seenMatchIds.add(match.id);
   const ids=[...(match.teamA||[]),...(match.teamB||[])];
   if(ids.length!==4||new Set(ids).size!==4||ids.some(id=>!eligible.has(id)))
    return fail('Match has unknown, missing or repeated players.');
   if(!['waiting','playing','completed'].includes(match.status))
    return fail('Invalid match lifecycle.');
   if(match.status==='playing'){
    if(!Number.isInteger(match.court)||match.court<1||match.court>next.numCourts||activeCourts.has(match.court))
     return fail('Two active matches cannot occupy one court.');
    activeCourts.add(match.court);
    for(const id of ids){
     if(activePlayers.has(id))return fail('Player cannot play simultaneous matches.');
     activePlayers.add(id);
    }
   }
   if(match.status==='completed'&&!validScore(match.result,format))
    return fail('Invalid completed match result.');
   if(match.status==='completed'){
    const projected=nextResults?.[match.round]?.[Number(match.order)+1];
    if(hasTournivalTieDecision(match.result)||hasTournivalTieDecision(projected)){
     if(!hasTournivalTieDecision(projected)||!hasTournivalTieDecision(match.result)||
        projected.winner!==match.result.winner||projected.scoreA!==match.result.scoreA)
      return fail('Serving tiebreak disagrees with the confirmed match projection.');
    }
   }
  }
  if(current?.matches?.length){
   if(current.matches.length!==next.matches.length)
    return fail('Existing match list cannot be silently shortened or expanded.');
   const existingIds=new Set(current.matches.map((m:any)=>m.id));
   if([...seenMatchIds].some(id=>!existingIds.has(id)))
    return fail('Existing fixture identity cannot be replaced.');
  }
 }
 if(current?.matches?.length){
  const previous=new Map(current.matches.map((m:any)=>[m.id,m]));
  for(const match of next.matches||[]){
   const old:any=previous.get(match.id);
   if(!old) return fail('Unexpected fixture added; controlled redraw required.');
   const changedTeams=JSON.stringify(old.teamA)!==JSON.stringify(match.teamA) ||
    JSON.stringify(old.teamB)!==JSON.stringify(match.teamB);
   if(changedTeams && old.status==='completed')
    return fail('Completed fixture participants cannot be silently replaced.');
   if(changedTeams&&old.actualMatchStartedAt!=null)
    return fail('Started fixture participants cannot be replaced.');
   if(changedTeams && String(correctionReason).trim().length<6)
    return fail('Fixture substitutions require a documented correction reason.');
   if(old.status==='playing'&&old.actualMatchStartedAt!=null&&(match.status==='waiting'||(match.status==='playing'&&match.court!==old.court)))
    return fail('Started match cannot be moved or deferred.');
   if((old.deferredUntilRound!==match.deferredUntilRound)&&
      (old.round>2||!current.matches.some((m:any)=>m.round<=2&&m.status!=='completed')))
    return fail('Opening adjustments are closed.');
   if(old.status==='completed' && match.status!=='completed')
    return fail('Confirmed match cannot be silently reopened.');
   if(old.status==='completed'&&JSON.stringify(old.result)!==JSON.stringify(match.result)
      &&String(correctionReason).trim().length<6)
    return fail('Completed match cannot be changed without correction reason.');
   if(match.status==='completed'&&!validScore(match.result,format))
    return fail('Invalid completed match score.');
  }
 }
 const snapshot=next.knockoutState?.bracket||[];
 const knockoutIds=new Set(),knockoutCourts=new Set();
 for(const match of snapshot){
  if(!match.id||knockoutIds.has(match.id))return fail('Duplicate knockout match identity.');
  knockoutIds.add(match.id);
  if(match.actualMatchStartedAt!=null&&!match.result){
   if(!Number.isInteger(match.court)||match.court<1||match.court>next.numCourts||knockoutCourts.has(match.court))return fail('Knockout court collision.');
   knockoutCourts.add(match.court);
  }
 }
 if(next.status==='Completed'&&snapshot.some((m:any)=>!m.result))return fail('Complete every knockout match before finalising.');
 for(const match of snapshot){
  if(match.result&&!validScore(match.result,String(match.matchFormat||next.knockoutMatchFormat||format)))
   return fail('Invalid knockout result.');
 }
 if(current?.knockoutState?.bracket?.length){
  const priorById=new Map(current.knockoutState.bracket.map((m:any)=>[m.id,m]));
  for(const old of current.knockoutState.bracket)if(!knockoutIds.has(old.id))return fail('Existing knockout match cannot be removed.');
  for(const match of snapshot){
   const prior:any=priorById.get(match.id);
   if(prior?.actualMatchStartedAt!=null&&(prior.actualMatchStartedAt!==match.actualMatchStartedAt||prior.court!==match.court))return fail('Started knockout match cannot be moved or restarted.');
   if(prior?.result&&JSON.stringify(prior.result)!==JSON.stringify(match.result)
      &&String(correctionReason).trim().length<6)return fail('Knockout correction requires an audit reason.');
  }
 }
 return {valid:true,corrections,added};
}
