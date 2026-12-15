import {isYellowFixedWave,yellowFixedWavePlan,yellowRecoveryMinutes} from './tournivalYellowFixedWave.js';
import {tournivalRecoveryMinutes,tournivalUnavailableIds} from './tournivalRecovery.js';
import {recordTournivalResult,scheduleTournivalCourts,startTournivalMatch} from './tournivalScheduler.js';
import {validateTournivalScore} from './tournivalEngine.js';
export function applyMatchCommand(state,command){
 const matches=state.matches||[],m=matches.find(x=>x.id===command.matchId);
 if(!m)throw Error('Match no longer exists');
 if(command.operationId&&((command.kind==='score'&&m.operationKey===command.operationId)||(command.kind==='start'&&m.startOperationId===command.operationId)))return state;
 if(m.revision!==command.matchRevision)throw Error('This match changed; review its confirmed state');
 if(state.drawPreparedAt&&!state.actualStartedAt)throw Error('Waiting for competition commencement');
 if(state.knockoutState||m.status!=='playing')throw Error('Match is not active');
 if(command.kind==='start'){const started=startTournivalMatch(matches,m.id);if(started===matches)return state;return {...state,matches:started.map(x=>x.id===m.id?{...x,startOperationId:command.operationId}:x)};}
 if(command.kind!=='score')throw Error('Unknown match command');
 if(m.calledAt!=null&&m.actualMatchStartedAt==null)throw Error('Start match first');
 const saved=recordTournivalResult(matches,{matchId:m.id,expectedRevision:m.revision,idempotencyKey:command.operationId,scoreA:command.scoreA,scoreB:command.scoreB,matchFormat:state.matchFormat,servingSideAtHorn:command.servingSideAtHorn},validateTournivalScore);
 const yellow=isYellowFixedWave(state);
 const restMs=(yellow?yellowRecoveryMinutes(state):tournivalRecoveryMinutes(state.restMinutes))*60000;
 const restUntil=restMs?{...state.restUntil}:{};
 for(const p of [...m.teamA,...m.teamB])if(restMs)restUntil[p]=saved.match.finishedAt+restMs;
 const scheduled=yellow?yellowFixedWavePlan({...state,matches:saved.matches,restUntil})||saved:scheduleTournivalCourts(saved.matches,{courts:state.numCourts,preferredCourt:m.court,unavailable:tournivalUnavailableIds(state),restUntil,paused:state.paused===true});
 const results={...state.results};for(const x of scheduled.matches.filter(x=>x.status==='completed'))results[x.round]={...results[x.round],[x.order+1]:x.result};
 const pending=scheduled.matches.filter(x=>x.status!=='completed');
 return {...state,restUntil,matches:scheduled.matches,results,currentRound:pending.length?Math.min(...pending.map(x=>x.round)):state.rounds.length+1,status:pending.length?'In Progress':'Group Complete'};
}

export async function persistMatchCommand(command,{read,save,maxAttempts=5}){
 for(let i=0;i<maxAttempts;i++){
  const current=await read();const next=applyMatchCommand(current,command);
  if(next===current)return current;
  try{await save(next,current.revision||0,command.operationId);return next;}
  catch(e){if((e?.response?.status||e?.status)!==409||i===maxAttempts-1)throw e;}
 }
}
