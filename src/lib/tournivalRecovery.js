export const DEFAULT_TOURNIVAL_RECOVERY_MINUTES=2;

export function tournivalRecoveryMinutes(value){
 return Number.isInteger(value)&&value>=0&&value<=5?value:DEFAULT_TOURNIVAL_RECOVERY_MINUTES;
}

export function tournivalUnavailableIds(state){
 return [...new Set([...(state.unavailablePlayerIds||[]),...(state.withdrawnPlayerIds||[])])];
}

export function recoveryClock(until,now){
 const seconds=Math.max(0,Math.ceil((until-now)/1000));
 return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
}

export function knockoutPlayerIds(match){
 return [match.pair1,match.pair2].flatMap(pair=>[pair?.player1?.id,pair?.player2?.id]).filter(Boolean);
}

export function knockoutRecoveryWindows(state,bracket){
 if(!state)return {};
 const ms=tournivalRecoveryMinutes(state.restMinutes)*60000;
 if(!ms)return {};
 const windows={...state.restUntil};
 for(const match of bracket||[]){
  const at=new Date(match.finishedAt).getTime();
  if(!match.result||!Number.isFinite(at)||at<=0)continue;
  for(const id of knockoutPlayerIds(match))windows[id]=Math.max(windows[id]||0,at+ms);
 }
 return windows;
}
