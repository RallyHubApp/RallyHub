import {isTournivalKnockoutStageMatch} from './tournivalCompass.js';
import {planKnockoutCourts} from './tournivalKnockoutCourts.js';

export function timedWave(state){
 if(!state||!state.rounds?.length||['Completed','Cancelled'].includes(state.status))return null;
 const stage=state.knockoutState?.currentStage;
 const format=stage?(state.knockoutMatchFormat||state.matchFormat):state.matchFormat;
 const timed=/^timed_(\d+)$/.exec(format||'');
 if(!timed)return null;
 const round=Math.max(1,Math.min(state.currentRound||1,state.numRounds||1));
 const all=stage?state.knockoutState.bracket.filter(m=>isTournivalKnockoutStageMatch(m,stage)):(state.matches||[]).filter(m=>m.round===round&&m.status==='playing');
 const placements=stage?planKnockoutCourts(state.knockoutState.bracket,stage,Number(state.numCourts)):null;
 const ready=all.filter(m=>!m.result&&m.actualMatchStartedAt==null).map(m=>({match:m,court:placements?placements.get(m.id):m.court})).filter(x=>Number.isInteger(x.court)&&x.court>0&&x.court<=state.numCourts);
 return {key:stage||'qualification-'+round,stage,round,minutes:Math.min(60,Math.max(1,Number(timed[1]))),ready,
  active:all.filter(m=>m.actualMatchStartedAt!=null&&!m.result).length,
  started:all.some(m=>m.actualMatchStartedAt!=null),canStart:!!state.actualStartedAt&&!state.paused};
}

export function startTimedWave(state,at=Date.now()){
 const wave=timedWave(state);
 if(!wave?.canStart||!wave.ready.length||wave.started||!Number.isSafeInteger(at)||at<1)
  throw Error('There is no unstarted timed round with courts ready.');
 const available=new Map(wave.ready.map(({match,court})=>[match.id,court]));
 if(new Set(available.values()).size!==available.size||available.size!==wave.ready.length)throw Error('Two matches cannot start on the same court.');
 return wave.stage?{...state,knockoutState:{...state.knockoutState,bracket:state.knockoutState.bracket.map(m=>available.has(m.id)?{...m,court:available.get(m.id),actualMatchStartedAt:at}:m)}}
  :{...state,matches:state.matches.map(m=>available.has(m.id)?{...m,actualMatchStartedAt:at,revision:m.revision+1}:m)};
}

// The delegated save may only perform the exact start for the current timed wave.
export function isOnlyTimedWaveStart(before,after){
 const wave=timedWave(before);
 if(!wave?.canStart||!wave.ready.length||wave.started)return false;
 const changes=wave.stage?after?.knockoutState?.bracket:after?.matches;
 const at=changes?.find(m=>m.id===wave.ready[0].match.id)?.actualMatchStartedAt;
 if(!Number.isSafeInteger(at)||Math.abs(Date.now()-at)>120000)return false;
 try{return JSON.stringify(startTimedWave(before,at))===JSON.stringify(after);}catch{return false;}
}
