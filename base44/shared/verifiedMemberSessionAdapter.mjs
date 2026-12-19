import {hasExistingBooking,projectSessionAudience} from '../../src/lib/ccc/memberSessionAudience.mjs';
import {changeSession} from '../../src/lib/ccc/memberSessionJourney.mjs';
import {memberSessionCards} from '../../src/lib/ccc/memberSessionReadModel.mjs';

const key=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(value);
const scoped=(data,scope)=>data?.tenant_id===scope.tenantId&&data?.club_id===scope.clubId;
const withinScope=(data,scope)=>data?.tenantId===scope.tenantId&&data?.clubId===scope.clubId&&data?.rehearsalId===scope.rehearsalId;
const one=rows=>Array.isArray(rows)&&rows.length===1?rows[0]:null;
const deny=(status,message)=>Object.assign(new Error(message),{status});
const unavailable=()=>deny(404,'Session is not available.');
const conflict=()=>deny(409,'Membership or session changed. Check the latest details and try again.');
const noAccess=()=>deny(403,'Verified club membership is required.');
const allowedCommand=new Set(['accept','decline','cancel']);
const timeValid=(value,check)=>value==null||(typeof value==='string'&&check(Date.parse(value)));
const presentMark=value=>typeof value==='string'&&value.length>0&&value.length<=200;

/**
 * Unmounted private server port. Auth and scope are supplied by the server, not
 * request JSON. Repository reads return a versioned result; compareAndSwap
 * must atomically match auth, member, group and occurrence marks and commit
 * booking state plus notice intents. No external send, payment or entity write.
 */
export function createVerifiedMemberSessionAdapter({ports,clock=Date.now,startCheckout}){
 if(ports?.purpose!=='isolated-member-session-fixture')throw Error('An isolated rehearsal repository is required.');
 async function readIdentity(context){
  const actor=await ports.resolveActor(context);
  const now=clock();
  if(!actor||actor.authenticated!==true||actor.mode!=='yellow'||actor.role!=='member'||
     !key(actor.accountId)||!key(actor.tenantId)||!key(actor.clubId)||!key(actor.rehearsalId)||!key(actor.season)||
     !presentMark(actor.mark)||!Number.isSafeInteger(now))throw noAccess();
  const scope={tenantId:actor.tenantId,clubId:actor.clubId,rehearsalId:actor.rehearsalId,season:actor.season};
  const link=await ports.readClubAccess(scope,actor.accountId);
  const access=one(link?.rows);
  // Canonical direct ClubUserAccess.person_id link; no fallback to user-input,
  // email, player alias, other club or an administrator's selected profile.
  if(!scoped(access,scope)||access.user_id!==actor.accountId||access.status!=='active'||
     access.relationship_type!=='member'||access.permission_bundle!=='member'||!key(access.person_id)||
     !key(access.id)||!presentMark(link.mark)||!timeValid(access.starts_at,t=>t<=now)||!timeValid(access.ends_at,t=>now<t))
   throw noAccess();
  const master=await ports.readMasterMember(scope,access.person_id);
  const person=one(master?.people), member=one(master?.memberships);
  if(!person||person.tenant_id!==scope.tenantId||person.id!==access.person_id||
     (person.linked_user_id!=null&&person.linked_user_id!==actor.accountId)||
     !scoped(member,scope)||member.person_id!==access.person_id||member.membership_season!==scope.season||
     member.membership_status!=='paid_active'||member.relationship_type!=='member'||member.include_in_rallyhub===false||
     !key(member.id)||!presentMark(master.mark))throw noAccess();
  return {scope,personId:person.id,accountId:actor.accountId,accessMark:link.mark,masterMark:master.mark,actorMark:actor.mark,now};
 }
 async function view(identity,sessionId){
  const snapshot=await ports.readSessionBundle(identity.scope,{sessionId});
  if(snapshot?.complete!==true||!presentMark(snapshot.mark)||!Array.isArray(snapshot.sessions)||
     !Array.isArray(snapshot.groups)||snapshot.sessions.some(s=>!withinScope(s,identity.scope))||
     snapshot.groups.some(g=>!withinScope(g,identity.scope))||
     new Set(snapshot.sessions.map(s=>s.id)).size!==snapshot.sessions.length)throw unavailable();
  return snapshot;
 }
 const current=(row)=>key(row?.id)&&row.cancelled!==true&&row.status!=='cancelled'&&row.active===true;
 return {
  async calendar(context){
   const identity=await readIdentity(context);
   const snapshot=await view(identity);
   return memberSessionCards(snapshot.sessions.filter(current).map(row=>projectSessionAudience(row,snapshot.groups)),
    {...identity.scope,personId:identity.personId},identity.now);
  },
  async checkout(context,body){
   if(typeof startCheckout!=='function')throw deny(503,'Payments are not enabled.');
   if(!key(body?.id)||!Number.isSafeInteger(body.revision))throw unavailable();
   const identity=await readIdentity(context);
   const snapshot=await view(identity,body.id);
   const row=snapshot.sessions.find(s=>s.id===body.id&&current(s));
   if(!row)throw unavailable();
   const session=projectSessionAudience(row,snapshot.groups);
   if(!session.eligiblePersonIds.includes(identity.personId))throw unavailable();
   if(session.revision!==body.revision)throw conflict();
   return startCheckout({identity:{...identity,scope:{...identity.scope,mode:'yellow'}},session,snapshotMark:snapshot.mark});
  },
  async respond(context,body){
   if(!key(body?.id)||!key(body?.operationId)||!allowedCommand.has(body.type)||!Number.isSafeInteger(body.revision))
    throw unavailable();
   const identity=await readIdentity(context);
   const snapshot=await view(identity,body.id);
   const session=snapshot.sessions.find(row=>row.id===body.id&&current(row));
   if(!session)throw unavailable();
   const authorised=projectSessionAudience(session,snapshot.groups);
   if(!authorised.eligiblePersonIds.includes(identity.personId)&&
      !(body.type==='cancel'&&hasExistingBooking(authorised,identity.personId)))throw unavailable();
   const operationId=JSON.stringify(['verified-member',identity.accountId,body.operationId,body.type]);
   if(authorised.processed.includes(operationId))return {sessionId:session.id,revision:session.revision};
   if(session.revision!==body.revision)throw conflict();
   let next;
   try {
    next=changeSession(authorised,{...identity.scope,sessionId:session.id,now:identity.now,
     expectedRevision:session.revision,operationId,type:body.type,personId:identity.personId,actor:{type:'member',personId:identity.personId}});
   } catch(error) {
    if(['Session already started','Invitation not found','Response cannot be changed','Invitation cannot be declined','Booking not found'].includes(error?.message))
     throw conflict();
    throw error;
   }
   if(next!==authorised){
    const changed=await ports.compareAndSwap(identity.scope,{
     sessionId:session.id,sessionRevision:session.revision,accountId:identity.accountId,personId:identity.personId,
     actorMark:identity.actorMark,accessMark:identity.accessMark,masterMark:identity.masterMark,bundleMark:snapshot.mark,
    },next); // No separate notices write; reducer intents persist with booking state.
    if(changed!==true)throw conflict();
   }
   return {sessionId:session.id,revision:next.revision};
  },
 };
}
