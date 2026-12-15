/** A revision advanced on another court; never reapply a manual result to a changed fixture. */
export function canRetryTournivalKnockoutResult(before, latest, matchId, status) {
 if (Number(status)!==409 || !before?.knockoutState || !latest?.knockoutState) return false;
 if (Number(latest.revision)<=Number(before.revision) || latest.paused || latest.status==='Cancelled' || latest.status==='Completed') return false;
 const a=before.knockoutState,b=latest.knockoutState;
 if(a.currentStage!==b.currentStage)return false;
 const oldMatch=a.bracket?.find(m=>m.id===matchId),match=b.bracket?.find(m=>m.id===matchId);
 return !!oldMatch && !!match && !oldMatch.result && !match.result &&
  oldMatch.actualMatchStartedAt!=null && JSON.stringify(oldMatch)===JSON.stringify(match);
}
