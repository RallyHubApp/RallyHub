import {eventContext,exactRows,exactOne} from './competitionReleaseAuthority.js';
import {competitionReadRoomId} from './competitionReadBurst.js';
const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v);
const active=(r,now)=>r?.status==='active'&&(!r.starts_at||Date.parse(r.starts_at)<=now)&&(!r.ends_at||Date.parse(r.ends_at)>now);
const fail=(status,error)=>({status,body:{success:false,error}});
const ok=body=>({status:200,body:{success:true,...body}});
export const hostAccessRoomId=scope=>competitionReadRoomId({...scope,tournament_id:'host-'+scope.tournament_id});
export async function nativeHostAccess({e,user,input,clock=Date.now}){
 try{
  if(!input||!['host_options','host_set'].includes(input.action)||Object.keys(input).some(k=>!['action','tournamentId','targetUserId','enabled'].includes(k)))return fail(400,'Invalid host access request.');
  const ctx=await eventContext(e,user,input.tournamentId,clock());if(ctx.role!=='admin')return fail(403,'Club administrator access required.');
  const {tenant_id,club_id,tournament_id}=ctx.scope,now=clock(),table=e.TournamentUserAccess,base={tenant_id,tournament_id,tournament_club_id:club_id};
  if(input.action==='host_set'){
   if(!key(input.targetUserId)||typeof input.enabled!=='boolean'||input.targetUserId===user.id)return fail(400,'Choose another verified account.');
   const q={...base,user_id:input.targetUserId,role:'event_host'},prior=await exactOne(table,q);
   if(prior?.status==='revoked'&&!input.enabled||!prior&&!input.enabled)return ok({alreadyApplied:true,enabled:false});
   if(input.enabled){
    if(ctx.tournament.status==='Completed')return fail(409,'Completed competition cannot appoint a new host.');
    const grants=await exactRows(e.ClubUserAccess,{tenant_id,club_id,user_id:input.targetUserId},51),target=await exactOne(e.User,{id:input.targetUserId});
    if(!target||target.approval_status!=='approved'||target.role==='admin'||grants.some(g=>['revoked','suspended'].includes(g.status))||grants.filter(g=>active(g,now)).length!==1)return fail(403,'Selected account is not an approved club member.');
   }
   if(prior&&prior.status===(input.enabled?'active':'revoked')&&(!input.enabled||active(prior,now)))return ok({alreadyApplied:true,enabled:input.enabled});
   const patch={status:input.enabled?'active':'revoked',...(input.enabled?{starts_at:new Date(now).toISOString(),ends_at:null}:{})};
   try{if(prior)await table.updateMany({id:prior.id,...q,status:prior.status},{$set:patch});else await table.create({...q,...patch});}catch{}
   const verified=await exactOne(table,q);
   if(!verified||verified.status!==patch.status||input.enabled&&!active(verified,now))return fail(503,'Host access save not verified. Retry the same selection.');
   return ok({enabled:input.enabled});
  }
  if(Object.keys(input).length!==2)return fail(400,'Invalid host list request.');
  const [clubGrants,eventGrants]=await Promise.all([exactRows(e.ClubUserAccess,{tenant_id,club_id},501),exactRows(table,base,501)]);
  const ids=[...new Set(clubGrants.filter(g=>active(g,now)&&!clubGrants.some(x=>x.user_id===g.user_id&&['revoked','suspended'].includes(x.status))).map(g=>g.user_id))].filter(id=>id!==user.id&&key(id));
  const users=[];for(let i=0;i<ids.length;i+=100){const part=ids.slice(i,i+100),batch=await e.User.filter({id:{$in:part}},'id',101);if(!Array.isArray(batch)||batch.length>=101||batch.some(u=>!part.includes(u.id)))return fail(409,'Host account inventory requires review.');users.push(...batch);}
  const hosts=eventGrants.filter(g=>g.role==='event_host'&&active(g,now));
  const options=users.filter(u=>u.approval_status==='approved'&&u.role!=='admin'&&clubGrants.filter(g=>g.user_id===u.id&&active(g,now)).length===1).map(u=>({id:u.id,name:String(u.full_name||u.name||'Approved account').slice(0,120),enabled:hosts.some(g=>g.user_id===u.id)})).sort((a,b)=>a.name.localeCompare(b.name));
  return ok({options,orphanHosts:hosts.filter(g=>!options.some(o=>o.id===g.user_id)).map(g=>({id:g.user_id,name:'Previously appointed account',enabled:true}))});
 }catch(err){return fail(err?.known?err.status:503,err?.known?err.message:'Host access unavailable. Retry after a short pause.');}
}
