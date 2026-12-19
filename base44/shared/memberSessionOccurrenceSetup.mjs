import {reviewDublinWallTime} from '../functions/cccActivity/localTimeReview.mjs';

const ready=new Set(['scheduled','registration_open','registration_closed']);
const key=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(x);
const whole=(x,min=0)=>Number.isSafeInteger(x)&&x>=min;
const match=(row,scope)=>row?.tenant_id===scope.tenantId&&row?.club_id===scope.clubId;
const iso=x=>typeof x==='string'&&/T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(x)?reviewDublinWallTime(x):{valid:false};
const conflict=(reason)=>({kind:'needs_review',reason});

export function planMemberSessionOccurrence({scope,activity,group,policy,existing,now}){
 if(!key(scope?.tenantId)||!key(scope?.clubId)||!whole(now)||!match(activity,scope)||activity.type!=='session'||
    !key(activity.id)||!whole(activity.revision,1))return conflict('invalid_activity');
 if(existing&&(!match(existing,scope)||existing.activity_id!==activity.id))return conflict('ledger_scope_mismatch');
 if(['cancelled','archived'].includes(activity.status)){
  return existing?conflict('cancelled_with_existing_ledger'):{kind:'skip',reason:'inactive_occurrence'};
 }
 if(!ready.has(activity.status))return {kind:'skip',reason:'not_scheduled'};
 if(!match(policy,scope)||policy.activity_id!==activity.id||policy.activity_revision!==activity.revision||policy.approved!==true||
    !whole(activity.capacity,1)||!whole(policy.fee_minor)||!whole(policy.hold_ms,1)||
    !['EUR','GBP'].includes(policy.currency)||policy.timezone!=='Europe/Dublin')
  return conflict('unapproved_or_stale_session_policy');
 if(!match(group,scope)||group.id!==policy.invitation_group_id||!key(group.id)||group.active!==true||
    group.master_person_ids_verified!==true||!Array.isArray(group.member_person_ids)||
    !group.member_person_ids.length||group.member_person_ids.some(id=>!key(id))||
    new Set(group.member_person_ids).size!==group.member_person_ids.length)
  return conflict('unverified_subgroup');
 const start=iso(activity.starts_at),end=iso(activity.ends_at);
 if(!start.valid||!end.valid)return conflict('invalid_schedule');
 const startsAt=Date.parse(start.possibleInstants[0]),endsAt=Date.parse(end.possibleInstants[0]);
 if(endsAt<=startsAt)return conflict('invalid_schedule');
 if(startsAt<=now)return {kind:'skip',reason:'already_started'};
 const signature=JSON.stringify([activity.revision,group.id,startsAt,endsAt,activity.capacity,policy.fee_minor,policy.currency,policy.hold_ms]);
 if(existing){
  if(existing.setup_signature===signature&&existing.activity_revision===activity.revision)return {kind:'unchanged'};
  // Edits can affect the price or a promised place; never reset a ledger.
  return conflict('existing_ledger_requires_reconciliation');
 }
 return {kind:'create',record:{
  tenant_id:scope.tenantId,club_id:scope.clubId,activity_id:activity.id,activity_revision:activity.revision,revision:0,
  setup_signature:signature,booking_state:{version:1,revision:0,queueSequence:0,updatedAt:now,rows:{},outbox:[],
   processed:[],invitationGroupId:group.id,feeMinor:policy.fee_minor,currency:policy.currency,holdMs:policy.hold_ms},
 }};
}

/** Server-only initialization port. Deliberately never uses filter then create:
 * initializeOnce must enforce unique scoped identity, and atomically recheck
 * current approved activity, policy and verified group versions. */
export async function initializeMemberSessionOccurrence(input,repository){
 if(repository?.supportsAtomicScopedInitialization!==true) return conflict('atomic_initialization_unavailable');
 if(!whole(input?.group?.revision,1)||!whole(input?.policy?.revision,1))return conflict('unversioned_source');
 const plan=planMemberSessionOccurrence(input);
 if(plan.kind!=='create')return plan;
 const outcome=await repository.initializeOnce({
  ...input.scope,activityId:input.activity.id,activityRevision:input.activity.revision,
  groupId:input.group.id,groupRevision:input.group.revision,policyRevision:input.policy.revision,
 },plan.record);
 if(outcome==='created')return {kind:'created'};
 if(outcome==='identical')return {kind:'unchanged'};
 return conflict('occurrence_or_policy_changed');
}
