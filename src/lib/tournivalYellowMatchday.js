// The caller supplies the existing Yellow organiser context or Yellow host route's
// record ID; both must be paired with hydrated server-marked rehearsal state.
export function isYellowMatchday(rehearsalId,state){
 return typeof rehearsalId==='string'&&rehearsalId.length>0&&state?.rehearsal===true;
}
