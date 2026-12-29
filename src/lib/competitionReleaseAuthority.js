const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v);
const deny=(status,message)=>Object.assign(Error(message),{status,known:true});
export const ENGINE='shared_competition_v1';
export const formats=['Round Robin','Compass Draw'];
const exactly=(row,q)=>Object.entries(q).every(([k,v])=>row?.[k]===v);
const current=(r,now)=>r?.status==='active'&&(!r.starts_at||Number.isFinite(Date.parse(r.starts_at))&&Date.parse(r.starts_at)<=now)&&(!r.ends_at||Number.isFinite(Date.parse(r.ends_at))&&Date.parse(r.ends_at)>now);
const fail=(s,m)=>{throw deny(s,m)};
export async function exactRows(table,q,limit=2){
 const r=await table.filter(q,'id',limit);if(!Array.isArray(r)||r.length>=limit||r.some(x=>!exactly(x,q)))fail(409,'Exact records require review.');return r;
}
export async function exactOne(table,q){const a=await exactRows(table,q);return a[0]??null;}
export async function eventContext(e,user,tournamentId,now=Date.now()){
 if(!key(user?.id)||!key(tournamentId)||!key(user.active_tenant_id)||!key(user.active_club_id)||user.role!=='admin'&&user.approval_status!=='approved')fail(403,'Verified club access required.');
 const q={id:tournamentId,tenant_id:user.active_tenant_id,host_club_id:user.active_club_id};
 const tournament=await exactOne(e.Tournament,q);if(!tournament||tournament.competition_engine!==ENGINE||!formats.includes(tournament.format))fail(404,'Native competition not available.');
 if(tournament.status==='Cancelled')fail(409,'Competition is cancelled.');
 const scope={tenant_id:q.tenant_id,club_id:q.host_club_id,tournament_id:q.id};
 const policy=await exactOne(e.TenantAccessPolicy,{tenant_id:scope.tenant_id});
 // Never use a generic competition to bypass a trial/entitlement or enable a new provider.
 if(user.role!=='admin'&&policy&&policy.enforcement_mode!=='legacy_full_access')fail(403,'Competition entitlement requires review.');
 if(user.role==='admin')return {role:'admin',scope,tournament};
 const grants=await exactRows(e.ClubUserAccess,{tenant_id:scope.tenant_id,club_id:scope.club_id,user_id:user.id},51);
 if(grants.some(g=>['suspended','revoked'].includes(g.status)))fail(403,'Club access revoked.');
 const active=grants.filter(g=>current(g,now));if(active.length!==1)fail(403,'Exact active club access required.');
 const grant=active[0];
 if(grant.permission_bundle==='club_admin'&&user.active_club_role==='club_admin')return {role:'admin',scope,tournament};
 const host=await exactRows(e.TournamentUserAccess,{tenant_id:scope.tenant_id,tournament_id:tournamentId,user_id:user.id},11);
 if(host.some(g=>['suspended','revoked'].includes(g.status)))fail(403,'Event access revoked.');
 if(host.filter(g=>g.tournament_club_id===scope.club_id&&current(g,now)&&['event_host','event_manager'].includes(g.role)).length===1)return {role:'host',scope,tournament};
 if(grant.permission_bundle!=='member'||grant.relationship_type!=='member'||!key(grant.person_id)||!key(grant.player_id))fail(403,'Verified participant link required.');
 const person=await exactOne(e.Person,{tenant_id:scope.tenant_id,id:grant.person_id,linked_user_id:user.id});
 const player=await exactOne(e.Player,{tenant_id:scope.tenant_id,club_id:scope.club_id,id:grant.player_id,person_id:grant.person_id});
 if(!person||!player||!eligible(player))fail(403,'Verified participant link required.');
 return {role:'player',scope,tournament,playerId:player.id,personId:person.id};
}
export function eligible(p){return p?.status==='Active'&&p.relationship_status==='active'&&['member','guest','booking_only'].includes(p.relationship_type)&&key(p.id)&&String(p.full_name||'').trim().length>0;}
export async function nativeDirectory(e,scope){
 const rows=await exactRows(e.Player,{tenant_id:scope.tenant_id,club_id:scope.club_id},501);
 return rows.filter(eligible).map(p=>({id:p.id,full_name:String(p.full_name).slice(0,120),skill_rating:typeof p.skill_rating==='number'?p.skill_rating:null,dupr_rating:typeof p.dupr_rating==='number'?p.dupr_rating:null})).sort((a,b)=>a.full_name.localeCompare(b.full_name,'en-IE'));
}
