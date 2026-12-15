import {timedWave} from './tournivalTimedWave.js';
import {isTournivalKnockoutStageMatch} from './tournivalCompass.js';
export function currentYellowWaveClock(state){
 if(state?.rehearsal!==true||!state.actualStartedAt)return null;
 const wave=timedWave(state);
 if(!wave?.started)return null;
 const all=wave.stage?(state.knockoutState?.bracket||[]).filter(m=>isTournivalKnockoutStageMatch(m,wave.stage))
  :(state.matches||[]).filter(m=>m.round===wave.round);
 const starts=all.map(m=>typeof m.actualMatchStartedAt==='number'?m.actualMatchStartedAt:Date.parse(m.actualMatchStartedAt||'')).filter(v=>Number.isSafeInteger(v)&&v>0);
 if(!starts.length)return null;
 const startedAtMs=Math.min(...starts);
 return {id:wave.key+':'+startedAtMs,format:'timed_'+wave.minutes,status:wave.active>0&&!state.paused?'playing':'inactive',
  startedAtMs,deadlineAtMs:startedAtMs+wave.minutes*60_000};
}
