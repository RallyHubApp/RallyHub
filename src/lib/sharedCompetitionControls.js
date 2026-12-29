import {createCompassCompetition,applyCompassCommand,recommendCompassFormat,compassCourtState} from './compassCompetition.js';
import {createRoundRobinCompetition,createRotatingRoundRobinCompetition,applyRoundRobinCommand,roundRobinCourtState,estimateRoundRobinBooking} from './roundRobinCompetition.js';
import {recommendRoundRobinFormats} from './roundRobinFormatPlanner.js';
import {roundRobinPodium} from './roundRobinKnockout.js';
export const formats=['Round Robin','Compass Draw'];
const ids=m=>[...m.team1_player_ids,...m.team2_player_ids];
// Exact canonical participant projection follows current KotcHostSession mapping;
// only explicit selected IDs in the exact authorised source may populate a draw.
export function canonicalCompetitionRoster({source,scope,selectedIds}){
 if(!source?.session||source.session.tenant_id!==scope.tenant_id||source.session.club_id!==scope.club_id||source.session.id!==scope.session_id||!Array.isArray(source.participants)||!Array.isArray(selectedIds)||new Set(selectedIds).size!==selectedIds.length)throw Error('Review the exact authorised session roster.');
 const rows=new Map();
 for(const p of source.participants){const id=p.player_id;if(!id||rows.has(id)||p.tenant_id!==scope.tenant_id||p.club_id!==scope.club_id||p.session_id!==scope.session_id||!String(p.display_name||'').trim())throw Error('Roster identity requires review.');rows.set(id,p);}
 return selectedIds.map(id=>{const p=rows.get(id);if(!p||!['present','confirmed','registered'].includes(p.status))throw Error('Selected player is not available in this roster.');return {id,full_name:p.display_name,skill_rating:p.rating_snapshot??null,dupr_rating:p.dupr_rating_snapshot??null};});
}
export function allPlacesPlan(input){
 const {playerCount,courtCount,mode,scoring,duprRated}=input;
 if(mode==='Rotating Partners'||(mode==='Fixed Partners'?playerCount!==16:mode!=='Singles'||playerCount!==8)||duprRated&&!String(scoring).startsWith('first_'))return null;
 const n=mode==='Fixed Partners'?4:2, waves=5*Math.ceil(4/courtCount);
 const t=estimateRoundRobinBooking({...input,waves});if(!t)return null;const totalMinutes=t.total+(input.finishBuffer||0),spareMinutes=input.booking-totalMinutes;
 return {format:'Round Robin',key:'all-places',poolCount:2,poolSizes:[4,4],totalMatches:20,totalWaves:waves,minGames:5,maxGames:5,guaranteedGames:5,totalMinutes,spareMinutes,fit:spareMinutes>=0,engineReady:true,allPlaySimultaneously:courtCount>=4,maxSittingOut:Math.max(0,playerCount-courtCount*n)};
}
export function sharedFormatAdvice(input){
 const compass=recommendCompassFormat(input).recommended,placement=allPlacesPlan(input),roundRobin=recommendRoundRobinFormats({...input,playoffs:input.playoffs===true}).recommended;
 const options=[compass,placement,roundRobin&&{...roundRobin,format:'Round Robin'}].filter(Boolean);
 const recommended=options.find(p=>p.fit&&p.allPlaySimultaneously&&p.key==='all-places')||options.find(p=>p.fit&&p.allPlaySimultaneously)||options.find(p=>p.fit&&p.engineReady)||null;
 return {options,recommended,compass,placement,roundRobin};
}
export function buildSharedCompetition({id,setup,players}){
 if(!formats.includes(setup.format)||players.map(p=>p.id).join('|')!==setup.playerIds.join('|'))throw Error('Review the exact roster order.');
 const t={id,format:setup.format,partnership_type:setup.mode,player_ids:setup.playerIds,partner_pairs:setup.mode==='Fixed Partners'?Array.from({length:players.length/2},(_,i)=>({player1_id:players[i*2].id,player2_id:players[i*2+1].id,pair_name:players[i*2].full_name+' / '+players[i*2+1].full_name,seed:i+1})):[]};
 const builder=setup.format==='Compass Draw'?createCompassCompetition:setup.mode==='Rotating Partners'?createRotatingRoundRobinCompetition:createRoundRobinCompetition;
 return builder({tournament:t,players,courtCount:setup.courtCount,firstCourt:setup.firstCourt,matchFormat:setup.matchFormat,sandbox:true,duprEnabled:false,poolCount:setup.mode==='Rotating Partners'?1:setup.poolCount,playoffMode:setup.playoffMode,groupSize:setup.groupSize,games:setup.games});
}
export function sharedWaiting(state){const q=state.format==='Compass Draw'?compassCourtState(state):roundRobinCourtState(state);const min=q.waiting.length?Math.min(...q.waiting.map(m=>m.round)):null;return {...q,waiting:q.waiting.filter(m=>m.round===min)};}
export function sharedPlaces(s){return s.format==='Compass Draw'?s.placements?.map(p=>({place:p.rank,id:p.entryId,name:p.name}))??null:roundRobinPodium(s);}
export function waveClock(state,now=Date.now()){const w=state.wave;if(!w||!w.deadlineAt)return null;return {...w,remainingSeconds:Math.max(0,Math.ceil((Date.parse(w.deadlineAt)-now)/1000))};}
export function sharedCompetitionCommand(state,c,clock=()=>new Date().toISOString()){
 const apply=state.format==='Compass Draw'?applyCompassCommand:applyRoundRobinCommand;
 if(c.expectedRevision!==state.revision)throw Error('The event changed. Refresh first.');
 if(c.kind==='startWave'){
  if(state.status==='Completed'||state.matches.some(m=>['Assigned','In Progress'].includes(m.status)))throw Error('Finish the current wave first.');
  const q=sharedWaiting(state),count=Math.min(q.waiting.length,state.courts.length);if(!count)throw Error('No matches ready.');
  const chosen=q.waiting.slice(0,count);if(new Set(chosen.flatMap(ids)).size!==chosen.flatMap(ids).length)throw Error('A player has overlapping matches.');
  let next=state;const at=clock();
  for(let i=0;i<chosen.length;i++){next=apply(next,{kind:'allocate',matchId:chosen[i].id,court:state.courts[i],expectedRevision:next.revision},()=>at);next=apply(next,{kind:'start',matchId:chosen[i].id,expectedRevision:next.revision},()=>at);}
  const minutes=state.matchFormat.startsWith('timed_')?Number(state.matchFormat.split('_')[1]):null;
  return {...next,revision:state.revision+1,wave:{number:(state.wave?.number||0)+1,matchIds:chosen.map(m=>m.id),startedAt:at,deadlineAt:minutes?new Date(Date.parse(at)+minutes*60000).toISOString():null}};
 }
 if(c.kind==='score'){
  if(!state.wave?.matchIds.includes(c.matchId))throw Error('Start the match wave first.');
  if(state.wave.deadlineAt&&Date.parse(clock())<Date.parse(state.wave.deadlineAt))throw Error('Wait for the round timer before recording the final timed result.');
 }
 if(!['score','generatePlayoffs','finalise'].includes(c.kind))throw Error('Use the shared wave controls.');
 return apply(state,c,clock);
}
