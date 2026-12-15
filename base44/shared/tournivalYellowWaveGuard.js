const ids=m=>[...(m.teamA||[]),...(m.teamB||[])];
export function yellowQualificationStartIsComplete(before,after,now=Date.now()){
 if(before?.rehearsal!==true||before.knockoutState||!/^timed_\d+$/.test(before.matchFormat||''))return true;
 const previous=before.matches||[], next=after?.matches||[];
 const beforeById=new Map(previous.map(m=>[m.id,m]));
 const starts=next.filter(m=>m.actualMatchStartedAt!=null&&beforeById.get(m.id)?.actualMatchStartedAt==null);
 if(!starts.length)return true;
 const pending=previous.filter(m=>m.status!=='completed');
 const round=Math.min(...pending.map(m=>m.round));
 const expected=pending.filter(m=>m.round===round);
 const blocked=new Set([...(before.unavailablePlayerIds||[]),...(before.withdrawnPlayerIds||[])]);
 const explicitRest=Number.isInteger(before.restMinutes)&&before.restMinutes>0&&before.restMinutes<=5;
 return !before.paused&&expected.length<=before.numCourts&&expected.length===starts.length
  && starts.every(m=>m.round===round&&m.status==='playing'&&m.actualMatchStartedAt===starts[0].actualMatchStartedAt)
  && expected.every(m=>m.status==='playing'&&m.actualMatchStartedAt==null&&starts.some(s=>s.id===m.id)
   &&ids(m).every(id=>!blocked.has(id)&&(!explicitRest||(before.restUntil?.[id]||0)<=now)));
}
