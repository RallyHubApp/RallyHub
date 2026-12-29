import {createCompassCompetition,applyCompassCommand} from './compassCompetition.js';
import {createRoundRobinCompetition,createRotatingRoundRobinCompetition,applyRoundRobinCommand,ROUND_ROBIN_SCORING,roundRobinStandings} from './roundRobinCompetition.js';
import {roundRobinQualifierReview} from './roundRobinKnockout.js';
import {sharedFormatAdvice,sharedCompetitionCommand,sharedPlaces,sharedWaiting,waveClock} from './sharedCompetitionControls.js';
import {validateTournivalScore,buildTournivalResult} from './tournivalEngine.js';
import {recommendRoundRobinFormats} from './roundRobinFormatPlanner.js';
const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v);
const int=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b;
export const defaults=(format,players=[])=>({format,mode:'Fixed Partners',playerIds:players,courtCount:4,firstCourt:1,duration:90,setupTakedown:15,warmUp:5,changeover:2,minutesPerWave:10,finishBuffer:0,poolCount:2,groupSize:4,games:3,playoffMode:format==='Round Robin'?'all_places':'none',matchFormat:'first_11_by1',duprReviewRequested:false,overrunAcknowledged:false});
export function validateReleaseSetup(raw,directory){
 const shape=Object.keys(defaults('Round Robin'));
 if(!raw||Object.keys(raw).length!==shape.length||shape.some(k=>!Object.hasOwn(raw,k)))throw Error('Incomplete setup.');
 if(!['Round Robin','Compass Draw'].includes(raw.format)||!['Fixed Partners','Singles','Rotating Partners'].includes(raw.mode)||!Array.isArray(raw.playerIds)||raw.playerIds.length<4||raw.playerIds.length>32||raw.playerIds.some(id=>!key(id))||new Set(raw.playerIds).size!==raw.playerIds.length||raw.playerIds.some(id=>!directory.some(p=>p.id===id)))throw Error('Select 4–32 verified players, no duplicates.');
 if(raw.mode==='Rotating Partners'&&raw.format==='Compass Draw')throw Error('Compass is a fixed-pair or singles format.');
 if(raw.mode==='Fixed Partners'&&raw.playerIds.length%2)throw Error('Complete every pair.');
 if(!int(raw.courtCount,1,20)||!int(raw.firstCourt,1,20)||raw.courtCount+raw.firstCourt-1>20||!int(raw.duration,15,1440)||!int(raw.setupTakedown,0,120)||!int(raw.warmUp,0,120)||!int(raw.changeover,0,120)||!int(raw.minutesPerWave,1,120)||!int(raw.finishBuffer,0,120)||!int(raw.poolCount,1,16)||![4,8,16].includes(raw.groupSize)||!int(raw.games,2,7)||!['none','semis_gold_bronze','all_places'].includes(raw.playoffMode)||!ROUND_ROBIN_SCORING.includes(raw.matchFormat)||![raw.duprReviewRequested,raw.overrunAcknowledged].every(v=>typeof v==='boolean'))throw Error('Review the competition settings.');
 if(raw.matchFormat.startsWith('timed_')&&(raw.duprReviewRequested||Number(raw.matchFormat.split('_')[1])!==raw.minutesPerWave))throw Error('Timed results are not available for DUPR review.');
 const input={playerCount:raw.playerIds.length,courtCount:raw.courtCount,booking:raw.duration,setupTakedown:raw.setupTakedown,warmUp:raw.warmUp,changeover:raw.changeover,minutesPerWave:raw.minutesPerWave,finishBuffer:raw.finishBuffer,mode:raw.mode,playoffs:raw.playoffMode==='semis_gold_bronze',scoring:raw.matchFormat,duprRated:raw.duprReviewRequested};
 const advice=sharedFormatAdvice(input);
 const plan=raw.format==='Compass Draw'?advice.compass:raw.playoffMode==='all_places'?(raw.poolCount===2?advice.placement:null):recommendRoundRobinFormats(input).options.find(p=>p.engineReady&&(raw.mode==='Rotating Partners'?p.groupSize===raw.groupSize&&p.games===raw.games:p.poolCount===raw.poolCount));
 if(!plan||plan.totalMatches>80)throw Error('This draw is not supported by the tested session size. Choose fewer players or pools.');
 if(!plan.fit&&!raw.overrunAcknowledged)throw Error('The forecast exceeds the hall booking. Review or acknowledge explicitly.');
 return {setup:{...raw,playerIds:[...raw.playerIds]},plan};
}
export function makeReleaseDraw(tournament,setup,directory,{rehearsal=false}={}){
 const c=validateReleaseSetup(setup,directory).setup;if(c.format!==tournament.format)throw Error('Competition format changed.');
 const players=c.playerIds.map(id=>directory.find(p=>p.id===id));
 const t={id:tournament.id,format:c.format,partnership_type:c.mode,player_ids:c.playerIds,partner_pairs:c.mode==='Fixed Partners'?Array.from({length:players.length/2},(_,i)=>({player1_id:players[i*2].id,player2_id:players[i*2+1].id,pair_name:players[i*2].full_name+' / '+players[i*2+1].full_name,seed:i+1})):[]};
 const build=c.format==='Compass Draw'?createCompassCompetition:c.mode==='Rotating Partners'?createRotatingRoundRobinCompetition:createRoundRobinCompetition;
 return {...build({tournament:t,players,courtCount:c.courtCount,firstCourt:c.firstCourt,matchFormat:c.matchFormat,sandbox:rehearsal,duprEnabled:!rehearsal&&c.duprReviewRequested,poolCount:c.mode==='Rotating Partners'?1:c.poolCount,playoffMode:c.playoffMode,groupSize:c.groupSize,games:c.games}),rosterSnapshot:players.map(({id,full_name})=>({id,full_name})),duprReviewRequested:c.duprReviewRequested};
}
export function releaseProjection(s,role,playerId){
 const placements=s?sharedPlaces(s):null;
 if(role==='player'){
  const own=s?.matches.filter(m=>[...m.team1_player_ids,...m.team2_player_ids].includes(playerId))??[];
  return {myMatches:own.map(m=>({id:m.id,round:m.round,stage:m.stage??null,section:m.section??null,court:m.court,status:m.status,team1:m.team1_names,team2:m.team2_names,score:m.scores[0]??null})),podium:placements?.map(({place,name})=>({place,name}))??null};
 }
 let qualification=null;if(s?.playoff?.phase==='qualification'&&s.matches.every(m=>m.status==='Completed'))qualification=roundRobinQualifierReview(s);
 return {state:s,qualification,podium:placements,standings:s?.format==='Round Robin'?roundRobinStandings(s):[]};
}
export function applyReleaseCommand(state,c,clock){
 if(!state||!['startWave','score','generatePlayoffs','finalise','correctScore','hold','resume','scoreWave'].includes(c.kind))throw Error('Use the verified shared competition controls.');
 if(c.expectedRevision!==state.revision||state.status==='Completed')throw Error('Competition changed or is finalised.');
 const reason=typeof c.reason==='string'?c.reason.trim():'';
 if(c.kind==='hold'){if(state.sportingHold||reason.length<5||reason.length>300)throw Error('Record a clear reason before pausing this competition.');return {...state,revision:state.revision+1,sportingHold:{reason,at:clock()}};}
 if(c.kind==='resume'){if(!state.sportingHold||reason.length<5||reason.length>300)throw Error('Record the reviewed decision before resuming.');return {...state,revision:state.revision+1,sportingHold:null,holdHistory:[...(state.holdHistory??[]),{...state.sportingHold,resumedAt:clock(),resolution:reason}]};}
 if(state.sportingHold)throw Error('Competition paused for a sporting decision. Review before resuming.');
 if(c.kind==='scoreWave'){
  if(!Array.isArray(c.scores)||!c.scores.length||c.scores.length>state.courts.length||new Set(c.scores.map(x=>x.matchId)).size!==c.scores.length)throw Error('Choose a distinct set of matches in the current wave.');
  const available=new Set(state.wave?.matchIds??[]);let next=state;
  for(const x of c.scores){
   if(!x||Object.keys(x).some(k=>!['matchId','a','b','serving'].includes(k))||!key(x.matchId)||!available.has(x.matchId)||!int(x.a,0,99)||!int(x.b,0,99))throw Error('Invalid score in the current wave.');
   next=sharedCompetitionCommand(next,{kind:'score',...x,expectedRevision:next.revision},clock);
  }
  return {...next,revision:state.revision+1};
 }
 if(c.kind==='correctScore'){
  const m=state.matches.find(m=>m.id===c.matchId);
  if(!m||m.status!=='Completed'||reason.length<5||reason.length>300||!state.wave?.matchIds.includes(m.id))throw Error('Only a confirmed score in the current wave may be corrected with a reason.');
  if(state.format==='Compass Draw'&&(m.round!==state.round||state.placements)||state.playoff&&(state.playoff.phase==='complete'||m.stage&&state.playoff.phase==='placement'&&state.matches.some(x=>x.round>m.round)))throw Error('Dependent placement fixtures already exist. Hold for sporting review.');
  if(!m.stage&&state.playoff&&state.playoff.phase!=='qualification')throw Error('Qualifiers already locked. Hold for sporting review.');
  const chk=validateTournivalScore(c.a,c.b,state.matchFormat,c.serving);if(!chk.valid)throw Error(chk.error);
  const x=buildTournivalResult(c.a,c.b,state.matchFormat,c.serving),next={...m,scores:[{team1:x.scoreA,team2:x.scoreB}],winner_team:x.winner==='A'?'team1':'team2',finishMethod:x.method||'normal',revision:m.revision+1};
  delete next.servingSideAtHorn;if(x.servingSideAtHorn)next.servingSideAtHorn=x.servingSideAtHorn;
  return {...state,revision:state.revision+1,matches:state.matches.map(v=>v.id===m.id?next:v),scoreCorrections:[...(state.scoreCorrections??[]),{matchId:m.id,previous:m.scores[0],previousWinner:m.winner_team,replacement:next.scores[0],reason,at:clock()}]};
 }
 return sharedCompetitionCommand(state,c,clock);
}
