export function isUnplayedPreparedDraw(state){
 return !!state?.drawPreparedAt&&!!state.rounds?.length&&!state.actualStartedAt
  &&!state.knockoutState&&!['Completed','Cancelled'].includes(state.status)
  &&!Object.values(state.results||{}).some(result=>result&&Object.keys(result).length>0)
  &&!(state.matches||[]).some(match=>match?.actualMatchStartedAt!=null||!!match?.result||match?.status==='completed');
}
