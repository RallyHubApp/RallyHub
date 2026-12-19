import {capacityView} from '../../src/lib/ccc/memberSessionJourney.mjs';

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
export function activityMemberSession(activity,scope,privateRow){
 if(!scoped(activity,scope)||!token(activity.id)||activity.type!=='session'||!STATUSES.has(activity.status)||
    !number(activity.revision)||!number(activity.capacity)||activity.capacity===0)throw invalid();
 const startsAt=Date.parse(activity.starts_at);
 if(!number(startsAt))throw invalid();
 if(!scoped(privateRow,scope)||privateRow.activity_id!==activity.id||!token(privateRow.id)||
    privateRow.activity_revision!==activity.revision)throw invalid();
 const saved=ledger(privateRow.booking_state);
 if(privateRow.revision!==saved.revision)throw invalid();
 if(saved.outbox.some(n=>n.sessionId!==activity.id))throw invalid();
 return {...structuredClone(saved),id:activity.id,tenantId:scope.tenantId,clubId:scope.clubId,
   active:true,status:activity.status,capacity:activity.capacity,startsAt,
   title:activity.title,venue:activity.venue_id,hostUserId:activity.host_user_id,activityRevision:activity.revision};
}

/**
 * Canonical ClubActivity scheduling with companion service-only booking state.
 * Only one private scoped row is changed. The booking state and unsent notice
 * intents travel in the same revision-controlled update. This is not a
 * multi-entity access transaction; callers must separately enforce the
 * verified member adapter's auth/allocation contract before mounting writes.
 */
export function createMemberSessionActivityStore({activities,bookings}){
 return {
  async read(scope,id){
   if(!token(id)||!token(scope?.tenantId)||!token(scope?.clubId))throw invalid();
   const selector={tenant_id:scope.tenantId,club_id:scope.clubId};
   const [rows,privateRows]=await Promise.all([
    activities.filter({...selector,id,type:'session'},'-created_date',2),
    bookings.filter({...selector,activity_id:id},'-created_date',2),
   ]);
   if(!Array.isArray(rows)||rows.length!==1||rows[0].id!==id)throw invalid();
   if(!Array.isArray(privateRows)||privateRows.length!==1)throw invalid();
   const [privateRow]=privateRows;
   return {activity:rows[0],privateRow,session:activityMemberSession(rows[0],scope,privateRow)};
  },
  async commit(scope,{activity,privateRow},next){
   const current=activityMemberSession(activity,scope,privateRow);
   if(next?.id!==current.id||next.tenantId!==scope.tenantId||next.clubId!==scope.clubId||
     next.revision!==current.revision+1||next.activityRevision!==current.activityRevision||
     next.invitationGroupId!==current.invitationGroupId||next.feeMinor!==current.feeMinor||
     next.holdMs!==current.holdMs||next.currency!==current.currency||next.updatedAt<current.updatedAt)throw invalid();
   const {revision,queueSequence,updatedAt,rows,outbox,processed,invitationGroupId,feeMinor,currency,holdMs}=next;
   const state=ledger({version:1,revision,queueSequence,updatedAt,rows,outbox,processed,invitationGroupId,feeMinor,currency,holdMs});
   if(state.outbox.some(n=>n.sessionId!==current.id))throw invalid();
   const result=await bookings.updateMany({id:privateRow.id,tenant_id:scope.tenantId,club_id:scope.clubId,
      activity_id:current.id,activity_revision:current.activityRevision,revision:current.revision},
    {$set:{booking_state:state,revision:next.revision}});
   // Follow existing CCC SDK response contract; never retry an uncertain write.
   return result?.updated===1;
  },
 };
}

// Requires the authenticated CCC access decision; member-facing code must never call this projection.
export function memberSessionHostRoster({activity,privateRow,session},actor,names,now){
 if(!scoped(activity,actor)||activity.id!==session.id||!actor?.userId||
    (actor.admin!==true&&(actor.member!==true||actor.userId!==activity.host_user_id)))throw invalid();
 const sessionFromRecord=activityMemberSession(activity,actor,privateRow);
 if(sessionFromRecord.revision!==session.revision)throw invalid();
 const rows=Object.values(sessionFromRecord.rows).map(row=>({personId:row.personId,
  displayName:names.get(row.personId)||'Name unavailable',status:row.status,
  paid:row.status==='confirmed'&&sessionFromRecord.feeMinor>0&&typeof row.paymentReference==='string'&&row.paymentReference.length>0}));
 rows.sort((a,b)=>a.displayName.localeCompare(b.displayName,'en-IE',{sensitivity:'base'})||a.personId.localeCompare(b.personId));
 return {id:sessionFromRecord.id,revision:sessionFromRecord.revision,...capacityView(sessionFromRecord,now),rows};
}
