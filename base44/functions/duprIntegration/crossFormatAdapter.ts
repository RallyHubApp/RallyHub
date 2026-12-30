/**
 * Cross-format UAT preparation only. Inputs MUST be reconstructed by a trusted
 * server from an authorised tenant/event and verified player-owned SSO records.
 * This module never sends results. Transport must independently recheck the
 * submitter, entitlement, approval and ledger at the time of submission.
 */
type Identity={duprId:string; verified:boolean; consented:boolean};
type Event={id:string; name:string; date:string; location:string; format:string;
 completed:boolean; optedIn:boolean; rehearsal:boolean; matchType:'SIDEOUT'|'RALLY';
 source:{kind:'PARTNER'}|{kind:'CLUB';clubId:string;authorised:boolean}};
type Match={id:string; status:string; rule:string; a:string[]; b:string[];
 scoreA:number; scoreB:number; method?:string; showcase?:boolean};
const formats=new Set(['King of the Court','Interclub','Round Robin','Compass Draw']);
const cleanId=(x:unknown)=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(x);
function validDate(s:string){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;
 const d=new Date(s+'T00:00:00.000Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;
}
export function validPoints(a:number,b:number,rule:string){
 const m=/^first_(11|15|21)_by([12])$/.exec(rule||'');
 if(!m||!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<0||a===b)return false;
 const target=Number(m[1]),margin=Number(m[2]),hi=Math.max(a,b),lo=Math.min(a,b);
 if(margin===1)return hi===target&&lo<target;
 return (hi===target&&hi-lo>=2)||(hi>target&&hi-lo===2);
}
// Adapters preserve the recorded sides and scores; no score conversion.
export function nativeMatch(m:any,rule:string):Match{
 return {id:m.id,status:m.status,rule,a:m.team1_player_ids,b:m.team2_player_ids,
  scoreA:m.scores?.[0]?.team1,scoreB:m.scores?.[0]?.team2,method:m.finishMethod||'normal',
  showcase:m.is_showcase===true};
}
export function kotcMatch(m:any,roundRule:string):Match{
 return {id:m.id,status:m.status,rule:roundRule,a:m.team_a_participant_ids,b:m.team_b_participant_ids,
  scoreA:m.team_a_score,scoreB:m.team_b_score,method:m.result_method,
  showcase:m.is_showcase===true||m.preset_finish_index!=null};
}
export function interclubMatch(m:any,rule:string):Match{
 return {id:m.id,status:m.status,rule,a:m.club_a_participant_ids,b:m.club_b_participant_ids,
  scoreA:m.score_a,scoreB:m.score_b,method:m.result_method||'normal',showcase:m.is_showcase===true};
}
export function prepareCrossFormat(event:Event,records:Match[],identities:Record<string,Identity>){
 const excluded:{matchId:string;reason:string}[]=[],matches:any[]=[];
 const reject=(id:string,reason:string)=>excluded.push({matchId:id,reason});
 if(!formats.has(event.format)||!cleanId(event.id)||!validDate(event.date)||
    !event.name?.trim()||!event.location?.trim()||event.rehearsal||!event.optedIn||!event.completed||
    !['SIDEOUT','RALLY'].includes(event.matchType)||!event.source||
    (event.source.kind==='CLUB'&&(!/^\d+$/.test(event.source.clubId)||!Number.isSafeInteger(Number(event.source.clubId))||Number(event.source.clubId)<=0||event.source.authorised!==true))||
    !['PARTNER','CLUB'].includes(event.source.kind))
  return {matches,excluded:[{matchId:'*',reason:'event_not_eligible'}]};
 const counts=new Map<string,number>();
 for(const m of records)counts.set(m.id,(counts.get(m.id)||0)+1);
 for(const m of records){
  if(!cleanId(m.id)||counts.get(m.id)!==1){reject(String(m.id||''),'invalid_or_duplicate_match_id');continue;}
  if(String(m.status).toLowerCase()!=='completed'||m.showcase||(m.method&&m.method!=='normal')){reject(m.id,'not_normal_completed_match');continue;}
  if(!validPoints(m.scoreA,m.scoreB,m.rule)){reject(m.id,'unsupported_or_invalid_score');continue;}
  if(!Array.isArray(m.a)||!Array.isArray(m.b)||![1,2].includes(m.a.length)||m.a.length!==m.b.length||
     ![...m.a,...m.b].every(cleanId)||
     new Set([...m.a,...m.b]).size!==m.a.length*2){reject(m.id,'invalid_roster');continue;}
  const linked=[...m.a,...m.b].map(id=>Object.hasOwn(identities,id)?identities[id]:undefined);
  if(linked.some(x=>x?.verified!==true||x?.consented!==true||!/^[A-Za-z0-9]{6,12}$/.test(x.duprId||''))||
     new Set(linked.map(x=>x?.duprId)).size!==linked.length){reject(m.id,'verified_consent_missing_or_duplicate');continue;}
  const identifier='RH-X-'+event.id.length+'_'+event.id+'_'+m.id;
  if(identifier.length>180){reject(m.id,'identifier_too_long');continue;}
  const side=(ids:string[],score:number)=>({player1:identities[ids[0]].duprId,
   ...(ids.length===2?{player2:identities[ids[1]].duprId}:{}),game1:score});
  matches.push({identifier,matchDate:event.date,event:event.name.trim().slice(0,180),
   location:event.location.trim().slice(0,180),bracket:event.format,format:m.a.length===2?'DOUBLES':'SINGLES',
   matchType:event.matchType,matchSource:event.source.kind,
   ...(event.source.kind==='CLUB'?{clubId:Number(event.source.clubId)}:{}),
   matchPlayType:'TOURNAMENT',matchCompletionType:'COMPLETED',
   teamA:side(m.a,m.scoreA),teamB:side(m.b,m.scoreB)});
 }
 return {matches,excluded};
}
