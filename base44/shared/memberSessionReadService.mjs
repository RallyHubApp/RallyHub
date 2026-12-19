import {readCccAccess} from '../functions/cccActivity/accessGate.mjs';
import {activityMemberSession,createMemberSessionActivityStore,memberSessionHostRoster} from './memberSessionActivityStore.mjs';
import {createVerifiedMemberSessionAdapter} from './verifiedMemberSessionAdapter.mjs';

const allowed=['scheduled','registration_open','registration_closed','in_progress'];
const maxRows=100;
const token=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(x);
const scopeFilter=s=>({tenant_id:s.tenantId,club_id:s.clubId});
const scoped=(r,s)=>r?.tenant_id===s.tenantId&&r?.club_id===s.clubId;
const fail=(status,message)=>Object.assign(new Error(message),{status});
const unavailable=()=>fail(404,'Session is not available.');
const incomplete=()=>fail(503,'Session records could not be fully checked.');
const denied=()=>fail(403,'Verified club access is required.');
function bounded(rows,max=maxRows){
 if(!Array.isArray(rows)||rows.length>=max)throw incomplete();
 return rows;
}
const namesFor=(people,tenantId,ids)=>{
 if(people.some(x=>x.tenant_id!==tenantId||!ids.has(x.id)))throw incomplete();
 if(new Set(people.map(x=>x.id)).size!==people.length)throw incomplete();
 return new Map(people.map(x=>[x.id,x.preferred_name||x.full_name||'Name unavailable']));
};

/**
 * Shared authenticated read handlers. This module is not mounted. The
 * entrypoint must provide a server-owned Yellow scope and the service-only
 * ledger entity. No transport, fixture IDs, Spond calls, payments or writes.
 */
export function createMemberSessionReadService({sdk,config,clock=Date.now}){
 const entities=sdk.asServiceRole.entities;
 if(config?.mode!=='yellow'||![config.tenantId,config.clubId,config.rehearsalId,config.season].every(token))throw denied();
 const scope=Object.freeze({tenantId:config.tenantId,clubId:config.clubId,rehearsalId:config.rehearsalId,season:config.season});
 const store=createMemberSessionActivityStore({activities:entities.ClubActivity,bookings:entities.MemberSessionLedger});
 async function actor(){
  const user=await sdk.auth.me();
  if(!token(user?.id)||user.active_tenant_id!==scope.tenantId||user.active_club_id!==scope.clubId||
     user.approval_status!=='approved')throw denied();
  return user;
 }
 async function sessionBundle(){
  const now=clock(), f=scopeFilter(scope);
  // Calendar reads only the next four weeks; historic ledgers cannot
  // exhaust the result limit or make this screen scan all prior seasons.
  const activities=bounded(await entities.ClubActivity.filter({...f,type:'session',status:{$in:allowed},
   starts_at:{$gt:new Date(now).toISOString(),$lte:new Date(now+28*86400000).toISOString()}},'starts_at',maxRows));
  if(activities.some(a=>!scoped(a,scope)||!token(a.id))||
     new Set(activities.map(a=>a.id)).size!==activities.length)throw incomplete();
  const activityIds=new Set(activities.map(a=>a.id));
  const ledgers=activityIds.size?bounded(await entities.MemberSessionLedger.filter({...f,activity_id:{$in:[...activityIds]}},
   '-created_date',maxRows)):[];
  if(ledgers.some(x=>!scoped(x,scope)||!activityIds.has(x.activity_id))||
     new Set(ledgers.map(x=>x.activity_id)).size!==ledgers.length)throw incomplete();
  const byActivity=new Map(ledgers.map(l=>[l.activity_id,l]));
  const sessions=activities.filter(a=>byActivity.has(a.id)).map(a=>(
   {...activityMemberSession(a,scope,byActivity.get(a.id)),rehearsalId:scope.rehearsalId}));
  const ids=[...new Set(sessions.map(s=>s.invitationGroupId))];
  const groups=ids.length?bounded(await entities.SessionInvitationGroup.filter({...f,id:{$in:ids}},'-created_date',maxRows)):[];
  if(groups.some(g=>!scoped(g,scope)||!ids.includes(g.id)))throw incomplete();
  // Require explicit verified Person IDs; never infer access from legacy
  // user IDs or a partially imported list.
  return {sessions,groups:groups.map(g=>({...scope,id:g.id,active:g.active===true&&g.master_person_ids_verified===true,
   personIds:Array.isArray(g.member_person_ids)?g.member_person_ids.filter(token):[]})),complete:true,mark:'read-only'};
 }
 return {
  async mySessions(){
   const user=await actor();
   const f=scopeFilter(scope);
   const grants=bounded(await entities.ClubUserAccess.filter({...f,user_id:user.id},'-created_date',maxRows));
   if(grants.some(g=>!scoped(g,scope)||g.user_id!==user.id||['revoked','suspended'].includes(g.status)))throw denied();
   const service=createVerifiedMemberSessionAdapter({clock,ports:{
    purpose:'isolated-member-session-fixture',
    resolveActor:async()=>({...scope,accountId:user.id,role:'member',mode:'yellow',authenticated:true,mark:'read-only'}),
    readClubAccess:async()=>({rows:grants.filter(g=>g.status==='active'),mark:'read-only'}),
    readMasterMember:async(_scope,personId)=>{
     const [people,memberships]=await Promise.all([
      entities.Person.filter({tenant_id:scope.tenantId,id:personId},'-created_date',2),
      entities.ClubMembership.filter({...f,person_id:personId,membership_season:scope.season},'-created_date',2),
     ]);
     return {people,memberships,mark:'read-only'};
    },
    readSessionBundle:sessionBundle,
    compareAndSwap:async()=>{throw denied()},
   }});
   return service.calendar(undefined);
  },
  async hostRoster(activityId){
   if(!token(activityId))throw unavailable();
   const user=await actor();
   const access=await readCccAccess(sdk,user,scope.tenantId,scope.clubId);
   if(!access.admin&&!access.member)throw denied();
   // Privileged ledger and name queries happen only after the actual
   // occurrence host check, not just because the user is a club member.
   const rows=await entities.ClubActivity.filter({...scopeFilter(scope),id:activityId,type:'session'},'-created_date',2);
   if(!Array.isArray(rows)||rows.length!==1||!scoped(rows[0],scope)||rows[0].id!==activityId||
      (!access.admin&&rows[0].host_user_id!==user.id))throw unavailable();
   const snapshot=await store.read(scope,activityId);
   if(!access.admin&&snapshot.activity.host_user_id!==user.id)throw unavailable();
   const ids=new Set(Object.keys(snapshot.session.rows));
   const personIds=[...ids];
   const pages=[];
   for(let i=0;i<personIds.length;i+=75){
    const chunk=personIds.slice(i,i+75);
    pages.push(...bounded(await entities.Person.filter({tenant_id:scope.tenantId,id:{$in:chunk}},'-created_date',76),76));
   }
   return memberSessionHostRoster(snapshot,{...scope,userId:user.id,admin:access.admin,member:access.member},
    namesFor(pages,scope.tenantId,ids),clock());
  },
 };
}
