import {ENGINE,formats,exactRows,exactOne,eligible} from './competitionReleaseAuthority.js';
const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v);
const active=(r,now)=>r?.status==='active'&&(!r.starts_at||Date.parse(r.starts_at)<=now)&&(!r.ends_at||Date.parse(r.ends_at)>now);
const fail=(status,error)=>({status,body:{success:false,error}});
export async function nativeCompetitionList({e,user,clock=Date.now}){
 try{
  if(!key(user?.id)||!key(user.active_tenant_id)||!key(user.active_club_id)||user.role!=='admin'&&user.approval_status!=='approved')return fail(403,'Verified club access required.');
  const tenant_id=user.active_tenant_id,club_id=user.active_club_id;
  let admin=user.role==='admin',hostIds=null,playerId=null,revokedIds=new Set();const now=clock();
  if(!admin){
   const policy=await exactOne(e.TenantAccessPolicy,{tenant_id});if(policy&&policy.enforcement_mode!=='legacy_full_access')return fail(403,'Competition entitlement requires review.');
   const grants=await exactRows(e.ClubUserAccess,{tenant_id,club_id,user_id:user.id},51);
   if(grants.some(g=>['revoked','suspended'].includes(g.status))||grants.filter(g=>active(g,now)).length!==1)return fail(403,'Verified club grant required.');
   admin=user.active_club_role==='club_admin'&&grants.some(g=>g.permission_bundle==='club_admin'&&active(g,now));
   if(!admin){const grant=grants.find(g=>active(g,now));if(grant?.permission_bundle==='member'&&grant.relationship_type==='member'&&key(grant.person_id)&&key(grant.player_id)){const [person,player]=await Promise.all([exactOne(e.Person,{tenant_id,id:grant.person_id}),exactOne(e.Player,{tenant_id,club_id,id:grant.player_id})]);if(person?.linked_user_id===user.id&&player?.person_id===person.id&&eligible(player))playerId=player.id;}const host=await exactRows(e.TournamentUserAccess,{tenant_id,user_id:user.id},101);revokedIds=new Set(host.filter(g=>['revoked','suspended'].includes(g.status)).map(g=>g.tournament_id));const activeHosts=host.filter(g=>active(g,now)&&['event_host','event_manager'].includes(g.role)&&!revokedIds.has(g.tournament_id)&&g.tournament_club_id===club_id);hostIds=new Set(activeHosts.filter(g=>activeHosts.filter(x=>x.tournament_id===g.tournament_id).length===1).map(g=>g.tournament_id));}
  }
  const q={tenant_id,host_club_id:club_id,competition_engine:ENGINE};
  const rows=await e.Tournament.filter(q,'-updated_date',101);
  if(!Array.isArray(rows)||rows.length>=101||rows.some(t=>t.tenant_id!==tenant_id||t.host_club_id!==club_id||t.competition_engine!==ENGINE||!formats.includes(t.format)))return fail(409,'Competition list requires review.');
  const tournaments=rows.filter(t=>admin||hostIds?.has(t.id)||playerId&&!revokedIds.has(t.id)&&['In Progress','Completed'].includes(t.status)&&t.player_ids?.includes(playerId)).map(t=>({id:t.id,name:t.name,format:t.format,status:t.status,start_date:t.start_date,end_date:t.end_date,location:t.location,description:admin||hostIds?.has(t.id)?t.description:undefined,partnership_type:t.partnership_type,player_ids:[],player_count:t.player_ids?.length??0,competition_engine:ENGINE,created_date:t.created_date,updated_date:t.updated_date,counts_toward_leaderboard:false,counts_toward_performance_analytics:false}));
  return {status:200,body:{success:true,tournaments}};
 }catch(e){return fail(e?.known?e.status:503,e?.known?e.message:'Competition list unavailable.');}
}
