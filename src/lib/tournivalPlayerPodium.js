// Some already-open player views can receive the previous publication flag
// after the final points commit. Only advance a previously released knockout
// using official results already visible to that player. Never publish a draw.
export function withConfirmedPlayerPodium(snapshot) {
 if(snapshot?.stage!=='knockout'||['Draft','Registration Open','Cancelled'].includes(snapshot.event?.status))return snapshot;
 const bracket=snapshot.bracket;
 const confirmed=stage=>Array.isArray(bracket)&&bracket.some(m=>m.stage===stage&&['A','B'].includes(m.result?.winner)&&Number.isInteger(m.result.scoreA)&&Number.isInteger(m.result.scoreB));
 return confirmed('Final')&&confirmed('3rd')?{...snapshot,stage:'results',finalised:true}:snapshot;
}
