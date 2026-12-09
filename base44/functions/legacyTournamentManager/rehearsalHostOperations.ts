export function hasRehearsalHostAccess(operations:any,userId:string,now:number){
 return !!userId&&(operations?.hosts||[]).some((h:any)=>h.hostUserId===userId&&!h.revokedAt&&Date.parse(h.expiresAt)>now);
}
export function rehearsalHostOperation(rows:any[],operations:any,action:string,body:any,now:number){
 const candidates=rows.filter(r=>r.status==='confirmed'&&r.playerId).map(r=>({id:r.playerId,full_name:r.name}));
 const hosts=operations.hosts||[];
 if(action==='rehearsal_host_candidates')return {response:{success:true,people:candidates}};
 if(action==='rehearsal_list_host_links')return {response:{success:true,hosts:hosts.map(({hostUserId,...row}:any)=>row)}};
 if(action==='rehearsal_contacts')return {response:{success:true,contacts:rows.filter(r=>r.status==='confirmed').map(r=>({id:r.id,name:r.name,checkedIn:!!r.checkedIn}))}};
 if(action==='rehearsal_appoint_host'){
  const target=body.canonicalHost||candidates.find(p=>p.id===body.personId);
  if(!target)return {response:{success:false,error:'Select an eligible rehearsal player'}};
  const existing=hosts.find((h:any)=>h.id===target.id);
  if(existing&&!existing.revokedAt)return {response:{success:true,simulated:true}};
  const next={id:target.id,name:target.full_name,hostUserId:target.hostUserId,expiresAt:new Date(now+72*3600000).toISOString()};
  return {response:{success:true,simulated:true},operations:{...operations,hosts:[...hosts.filter((h:any)=>h.id!==next.id),next]}};
 }
 if(action==='rehearsal_revoke_host'){
  if(!hosts.some((h:any)=>h.id===body.hostLinkId))return {response:{success:false,error:'Rehearsal host not found'}};
  return {response:{success:true,simulated:true},operations:{...operations,hosts:hosts.map((h:any)=>h.id===body.hostLinkId?{...h,revokedAt:new Date(now).toISOString()}:h)}};
 }
 throw Error('Unsupported rehearsal host operation');
}
