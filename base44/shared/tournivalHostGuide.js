import {estimateDuration} from './tournivalDuration.js';
export const HOST_SETUP_MINUTES=15,HOST_PACK_MINUTES=10,HOST_STANDINGS_MINUTES=5,HOST_TIMED_MINUTES=10;
export function eligiblePlanCount(rows,{rehearsal=false}={}){
 const payments=rehearsal?['paid','not_required','simulated']:['paid','not_required'];
 return new Set(rows.filter(r=>r&&(r.registration_status??r.status)==='confirmed'&&payments.includes(r.payment_status??r.paymentStatus)&&(!rehearsal||r.checkedIn===true))
  .map(r=>r.player_id??r.playerId).filter(id=>typeof id==='string'&&id)).size;
}
export function usableDoublesCourts(players,courts){
 return Number.isInteger(players)&&Number.isInteger(courts)&&players>=0&&courts>=1?Math.min(courts,Math.floor(players/4)):0;
}
export function estimateQualificationWaves(players,courts,games){
 return Math.ceil(players*games/4/Math.max(1,usableDoublesCourts(players,courts)));
}
export function proposeTournivalHostSetup({actualPlayers,planningPlayers=null,availableCourts,venueMinutes,changeoverMinutes}){
 if(!Number.isInteger(actualPlayers)||actualPlayers<0||actualPlayers>100||
   (planningPlayers!==null&&(!Number.isInteger(planningPlayers)||planningPlayers<4||planningPlayers>64))||
   !Number.isInteger(availableCourts)||availableCourts<1||availableCourts>8||
   !Number.isInteger(venueMinutes)||venueMinutes<30||venueMinutes>720||
   !Number.isInteger(changeoverMinutes)||changeoverMinutes<0||changeoverMinutes>30)throw Error('Use 1–8 courts, 30–720 minutes, and a valid player count.');
 const players=planningPlayers??actualPlayers,courts=usableDoublesCourts(players,availableCourts),hypothetical=players!==actualPlayers;
 const bits={actualPlayers,players,venueMinutes,availableCourts,usableCourts:courts,hypothetical,changeoverMinutes,
   setupMinutes:HOST_SETUP_MINUTES,packMinutes:HOST_PACK_MINUTES,standingsMinutes:HOST_STANDINGS_MINUTES,
   spareCourts:availableCourts-courts,bench:Math.max(0,players-courts*4)};
 if(!courts)return {...bits,primary:null,alternate:null,reason:'At least four players are needed for doubles.'};
 const matchFormat='timed_10',minimumTime=new Map();
 function fitting(playoffFormat,knockoutPairs){
  for(const qualification of [4,3,2]){
   if(qualification>=players||players*qualification%4)continue;
   const waves=estimateQualificationWaves(players,courts,qualification);
   const forecast=estimateDuration({numPlayers:players,numCourts:courts,numRounds:waves,matchFormat,
    venueMinutes,changeoverMinutes,setupMinutes:HOST_SETUP_MINUTES,breakMinutes:HOST_PACK_MINUTES+HOST_STANDINGS_MINUTES,playoffFormat,knockoutPairs});
   if(!forecast.valid)continue;
   if(playoffFormat==='standard')minimumTime.set(knockoutPairs,Math.min(minimumTime.get(knockoutPairs)??Infinity,forecast.totalMinutes));
   if(forecast.totalMinutes>venueMinutes)continue;
   return {kind:'tournival',playoffFormat,knockoutPairs,qualification,courts,matchFormat,matchMinutes:HOST_TIMED_MINUTES,
    qualificationWaves:waves,knockoutWaves:forecast.knockoutWaves,totalMinutes:forecast.totalMinutes,
    spareMinutes:venueMinutes-forecast.totalMinutes,outAfterQualification:Math.max(0,players-2*knockoutPairs)};
  }
  return null;
 }
 // Only exactly sixteen can all continue through the existing full Compass.
 const compass=players===16&&courts===4?fitting('compass',8):null;
 const standard=players>=8?fitting('standard',4):null;
 if(compass)return {...bits,primary:compass,alternate:standard,reason:'All 16 play through the quarters, Cup and Plate semi-finals, and placement matches.'};
 if(standard)return {...bits,primary:standard,alternate:null,reason:'Four pairs qualify for the semi-finals, gold and bronze matches.'};
 const finalOnly=fitting('standard',2);
 if(finalOnly)return {...bits,primary:finalOnly,alternate:null,reason:'Two pairs qualify for a single final. There is not time for a larger playoff under these settings.'};
 const nonPlay=HOST_SETUP_MINUTES+HOST_PACK_MINUTES,roundMinutes=HOST_TIMED_MINUTES+changeoverMinutes;
 const rounds=Math.max(0,Math.min(12,Math.floor((venueMinutes-nonPlay+changeoverMinutes)/roundMinutes)));
 const totalMinutes=nonPlay+rounds*HOST_TIMED_MINUTES+Math.max(0,rounds-1)*changeoverMinutes;
 const low=Math.floor(rounds*courts*4/players),high=Math.ceil(rounds*courts*4/players);
 const fallback=rounds?{kind:'kotc',courts,rounds,matchMinutes:HOST_TIMED_MINUTES,minGames:low,maxGames:high,totalMinutes,
   spareMinutes:venueMinutes-totalMinutes}:null;
 const semis=minimumTime.get(4),final=minimumTime.get(2);
 let reason=final?'Even the shortest timed Tournival here needs about '+final+' minutes.':'No equal qualification and knockout schedule fits these inputs.';
 if(players===15&&semis&&final)reason='With 15 players, equal qualification takes four matches each. On '+courts+' courts, allow about '+semis+' minutes for semi-finals and medals, or '+final+' minutes for a final only.';
 return {...bits,primary:null,alternate:null,fallback,reason};
}
