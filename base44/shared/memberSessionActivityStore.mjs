import {capacityView} from '../../src/lib/ccc/memberSessionJourney.mjs';

const FIELD='journey4_member_booking';
const STATUSES=new Set(['scheduled','registration_open','registration_closed','in_progress']);
const RESPONSE_STATES=new Set(['invited','declined','cancelled','expired','payment_due','confirmed','offered','payment_review','waiting']);
const token=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(x);
const number=x=>Number.isSafeInteger(x)&&x>=0;
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const invalid=()=>new Error('Saved session booking is unavailable or needs review.');
const scoped=(a,s)=>a?.tenant_id===s.tenantId&&a?.club_id===s.clubId;
function ledger(saved){
 if(!record(saved)||saved.version!==1||!number(saved.revision)||!number(saved.queueSequence)||!number(saved.updatedAt)||
    !record(saved.rows)||!Array.isArray(saved.outbox)||!Array.isArray(saved.processed)||!token(saved.invitationGroupId)||
    !number(saved.feeMinor)||!number(saved.holdMs)||saved.holdMs===0||!['EUR','GBP'].includes(saved.currency))throw invalid();
 if(Object.entries(saved.rows).some(([id,row])=>!token(id)||id!==row?.personId||!RESPONSE_STATES.has(row?.status)))throw invalid();
 if(saved.processed.some(x=>typeof x!=='string')||saved.outbox.some(x=>!token(x?.personId)||typeof x.key!=='string'))throw invalid();
 return saved;
}
export function activityMemberSession(activity,scope){
 if(!scoped(activity,scope)||!token(activity.id)||activity.type!=='session'||!STATUSES.has(activity.status)||
    !number(activity.revision)||!number(activity.capacity)||activity.capacity===0)throw invalid();
 const startsAt=Date.parse(activity.starts_at);
 if(!number(startsAt))throw invalid();
 const saved=ledger(activity.configuration?.[FIELD]);
 if(saved.outbox.some(n=>n.sessionId!==activity.id))throw invalid();
 return {...structuredClone(saved),id:activity.id,tenantId:scope.tenantId,clubId:scope.clubId,
   active:true,status:activity.status,capacity:activity.capacity,startsAt,
   title:activity.title,venue:activity.venue_id,activityRevision:activity.revision};
}

/**
 * Canonical ClubActivity persistence, not a deployment or public handler.
 * Only one existing scoped row is changed. The booking state and unsent notice
 * intents travel in the same revision-controlled update. This is not a
 * multi-entity access transaction; callers must separately enforce the
 * verified member adapter's auth/allocation contract before mounting writes.
 */
export function createMemberSessionActivityStore(entity){
 return {
  async read(scope,id){
   if(!token(id)||!token(scope?.tenantId)||!token(scope?.clubId))throw invalid();
   const rows=await entity.filter({id,tenant_id:scope.tenantId,club_id:scope.clubId,type:'session'},'-created_date',2);
   if(!Array.isArray(rows)||rows.length!==1||rows[0].id!==id)throw invalid();
   return {activity:rows[0],session:activityMemberSession(rows[0],scope)};
  },
  async commit(scope,activity,next){
   const current=activityMemberSession(activity,scope);
   if(next?.id!==current.id||next.tenantId!==scope.tenantId||next.clubId!==scope.clubId||
     next.revision!==current.revision+1||next.activityRevision!==current.activityRevision||
     next.invitationGroupId!==current.invitationGroupId||next.feeMinor!==current.feeMinor||
     next.holdMs!==current.holdMs||next.currency!==current.currency||next.updatedAt<current.updatedAt)throw invalid();
   const {revision,queueSequence,updatedAt,rows,outbox,processed,invitationGroupId,feeMinor,currency,holdMs}=next;
   const state=ledger({version:1,revision,queueSequence,updatedAt,rows,outbox,processed,invitationGroupId,feeMinor,currency,holdMs});
   if(state.outbox.some(n=>n.sessionId!==current.id))throw invalid();
   const result=await entity.updateMany({id:current.id,tenant_id:scope.tenantId,club_id:scope.clubId,
      type:'session',status:activity.status,revision:current.activityRevision},
    {$set:{configuration:{...activity.configuration,[FIELD]:state},revision:current.activityRevision+1}});
   // Follow existing CCC SDK response contract; never retry an uncertain write.
   return (result?.modified_count??result?.nModified??0)===1;
  },
 };
}

// Requires the authenticated CCC access decision; member-facing code must never call this projection.
export function memberSessionHostRoster(activity,session,actor,names,now){
 if(!scoped(activity,actor)||activity.id!==session.id||!actor?.userId||
    (actor.admin!==true&&(actor.member!==true||actor.userId!==activity.host_user_id)))throw invalid();
 const sessionFromRecord=activityMemberSession(activity,actor);
 if(sessionFromRecord.revision!==session.revision)throw invalid();
 const rows=Object.values(sessionFromRecord.rows).map(row=>({personId:row.personId,
  displayName:names.get(row.personId)||'Name unavailable',status:row.status}));
 rows.sort((a,b)=>a.displayName.localeCompare(b.displayName,'en-IE',{sensitivity:'base'})||a.personId.localeCompare(b.personId));
 return {id:sessionFromRecord.id,revision:sessionFromRecord.revision,...capacityView(sessionFromRecord,now),rows};
}
