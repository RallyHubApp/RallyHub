import {isTournivalKnockoutStageMatch} from '../../base44/shared/tournivalCompass.js';

// Only used inside the existing authenticated Yellow round UI. Reopening or
// reconnecting reconstructs the display from the recorded sporting start.
export function yellowFollowerDeadline(state,wave){
 if(state?.rehearsal!==true||!wave?.started)return null;
 const matches=wave.stage?(state.knockoutState?.bracket||[]).filter(m=>isTournivalKnockoutStageMatch(m,wave.stage))
  :(state.matches||[]).filter(m=>m.round===wave.round);
 const starts=matches.map(m=>typeof m.actualMatchStartedAt==='number'?m.actualMatchStartedAt:Date.parse(m.actualMatchStartedAt||'')).filter(v=>Number.isFinite(v)&&v>0);
 return starts.length?Math.min(...starts)+wave.minutes*60_000:null;
}

export function remainingYellowSeconds(deadline,now){
 return Math.max(0,Math.ceil((deadline-now)/1000));
}
