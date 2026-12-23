import {paidCancellationDisposition} from './memberSessionCancellationPolicy.mjs';
import {hasExistingBooking} from './memberSessionAudience.mjs';

// Journey 4 domain rules. Pure reducer: no provider calls, timers, storage or outbound sends.
const consumes = new Set(['payment_due', 'confirmed', 'offered', 'payment_review']);
const canRespond = new Set(['invited', 'declined', 'cancelled', 'expired']);
const active = (row, now) => consumes.has(row.status) &&
  (row.status !== 'offered' || row.expiresAt > now);
const rank = (a,b) => a.queueOrder-b.queueOrder;
const scoped = (s, a) => a.tenantId === s.tenantId && a.clubId === s.clubId && a.sessionId === s.id;
export function capacityView(s, now) {
  const rows = Object.values(s.rows);
  const booked = rows.filter(r=>r.status==='confirmed').length;
  const held = rows.filter(r=>r.status!=='confirmed' && active(r,now)).length;
  return {booked, held, capacity:s.capacity, available:Math.max(0,s.capacity-booked-held),
    waiting:rows.filter(r=>r.status==='waiting').length};
}
export function changeSession(s, a) {
  if (!scoped(s,a)) throw Error('Session is not available');
  if (!Number.isSafeInteger(a.now) || a.now < (s.updatedAt ?? 0)) throw Error('Invalid event time');
  if (!a.operationId || !Number.isSafeInteger(s.capacity) || s.capacity < 1 ||
      !Number.isSafeInteger(s.feeMinor) || s.feeMinor < 0 ||
      !Number.isSafeInteger(s.holdMs) || s.holdMs < 1 || !Number.isSafeInteger(s.startsAt)) throw Error('Invalid session command');
  const service = ['open_invitations','remind_unanswered','expire','verified_payment','reconcile_unpaid'].includes(a.type);
  const hostCancel=a.type==='cancel'&&a.actor?.type==='authorised_host'&&typeof a.actor.accountId==='string'&&
    typeof a.actor.reason==='string'&&a.actor.reason.trim().length>=5&&hasExistingBooking(s,a.personId);
  const override=a.type==='operator_override'&&a.actor?.type==='authorised_operator'&&typeof a.actor.accountId==='string'&&
    typeof a.actor.reason==='string'&&a.actor.reason.trim().length>=5&&s.eligiblePersonIds.includes(a.personId);
  const resize=a.type==='change_capacity'&&a.actor?.type==='authorised_host'&&typeof a.actor.accountId==='string'&&
    typeof a.actor.reason==='string'&&a.actor.reason.trim().length>=5;
  if(a.type==='change_capacity'&&!resize)throw Error('Session is not available');
  if (!hostCancel && !override && !resize && (service ? a.actor?.type!=='service' : a.actor?.type!=='member' || a.actor.personId!==a.personId ||
      (!s.eligiblePersonIds.includes(a.personId) && !(a.type==='cancel' && hasExistingBooking(s,a.personId)))))
    throw Error('Session is not available');
  if (s.processed.includes(a.operationId)) return s;
  if (a.expectedRevision!==s.revision) throw Error('Session changed; read and retry');
  if (a.now>=s.startsAt && !['verified_payment','reconcile_unpaid','expire','cancel','change_capacity'].includes(a.type)) throw Error('Session already started');
  const next=structuredClone(s), rows=next.rows;
  const row=Object.hasOwn(rows,a.personId)?rows[a.personId]:null;
  const notice=(personId,kind,instance,details={})=>{const key=JSON.stringify([s.id,personId,kind,instance]);
    if(!next.outbox.some(n=>n.key===key))next.outbox.push({key,personId,kind,sessionId:s.id,...details});};
  // A checkout already in flight must be reconciled before reselling its seat.
  const expire=()=>{for(const r of Object.values(rows)) if(['offered','payment_due'].includes(r.status)&&r.expiresAt<=a.now)
    r.status=r.status==='payment_due'?'payment_review':'expired';};
  const promote=()=>{if(a.now>=s.startsAt)return 0;
    const queue=Object.values(rows).filter(r=>r.status==='waiting'&&next.eligiblePersonIds.includes(r.personId)).sort(rank);
    let available=capacityView(next,a.now).available;
    const offered=queue.slice(0,available);
    for(const r of offered){r.status='offered';r.expiresAt=Math.min(a.now+s.holdMs,s.startsAt);
      notice(r.personId,'waitlist_place_available',r.queueOrder);}
    return offered.length;};
  const complete=(r,instance)=>{r.status='confirmed';r.expiresAt=null;notice(r.personId,'booking_confirmation',instance);};
  const accept=r=>{r.acceptOperationId=a.operationId;
    if(s.feeMinor>0){r.status='payment_due';r.expiresAt=Math.min(a.now+s.holdMs,s.startsAt);}
    else complete(r,a.operationId);};
  let paidCancelled=null;
  expire();if(!override&&!resize)promote();
  switch(a.type){
    case 'change_capacity': {
      if(!Number.isSafeInteger(a.capacity)||a.capacity<1||a.capacity>500)throw Error('Invalid capacity');
      const committed=capacityView(next,a.now);
      if(a.capacity<committed.booked+committed.held)throw Error('Capacity below commitments');
      if(a.capacity===s.capacity)return s;
      next.capacity=a.capacity;
      next.hostOverrides??=[];
      next.hostOverrides.push({type:'change_capacity',by:a.actor.accountId,reason:a.actor.reason,
        previousCapacity:s.capacity,capacity:a.capacity,at:a.now,operationId:a.operationId});
      break;
    }
    case 'open_invitations':
      for(const id of next.eligiblePersonIds){if(!Object.hasOwn(rows,id)){
        Object.defineProperty(rows,id,{value:{personId:id,status:'invited'},enumerable:true,writable:true,configurable:true});
        notice(id,'weekly_invitation','initial');}}
      break;
    case 'remind_unanswered':
      for(const id of next.eligiblePersonIds){
        if(Object.hasOwn(rows,id)&&rows[id].status==='invited')notice(id,'unanswered_reminder','once');
      }
      break;
    case 'accept':
      if(!row)throw Error('Invitation not found');
      if(row.status==='offered') accept(row);
      else if(canRespond.has(row.status)&&row.paymentReference==null){
        if(capacityView(next,a.now).available>0)accept(row);
        else {row.status='waiting';row.queueOrder=++next.queueSequence;}
      }else throw Error('Response cannot be changed');
      break;
    case 'operator_override': {
      if(!['book_without_payment','decline','add_to_waitlist','remove_from_waitlist'].includes(a.decision))throw Error('Choose a roster action');
      if(row?.paymentReference||['payment_due','payment_review'].includes(row?.status))throw Error('Resolve payment first');
      const target=row??{personId:a.personId,status:'invited'};
      if(a.decision==='book_without_payment'){
        if(target.status==='confirmed'||(target.status!=='offered'&&capacityView(next,a.now).available<1))throw Error('No place available');
        target.acceptOperationId=a.operationId;target.paymentWaived=s.feeMinor>0;
        complete(target,a.operationId);
      }else{
        if(a.decision==='remove_from_waitlist'&&!['waiting','offered'].includes(target.status))throw Error('Not on waiting list');
        if(a.decision==='add_to_waitlist'&&['waiting','offered'].includes(target.status))throw Error('Already on waiting list');
        target.status=a.decision==='add_to_waitlist'?'waiting':'declined';
        if(target.status==='waiting')target.queueOrder=++next.queueSequence;
        delete target.paymentWaived;target.expiresAt=null;
      }
      Object.defineProperty(rows,a.personId,{value:target,enumerable:true,writable:true,configurable:true});
      next.hostOverrides??=[];
      next.hostOverrides.push({type:a.decision,personId:a.personId,by:a.actor.accountId,reason:a.actor.reason,at:a.now,operationId:a.operationId});
      break;
    }
    case 'decline':
      if(!row||!['invited','waiting','offered'].includes(row.status))throw Error('Invitation cannot be declined');
      row.status='declined';row.expiresAt=null;break;
    case 'cancel':
      if(!row||!['confirmed','waiting','offered','payment_due','payment_review'].includes(row.status))throw Error('Booking not found');
      if(['payment_due','payment_review'].includes(row.status)){row.status='payment_review';row.cancelRequested=true;row.cancelledAt??=a.now;}
      else {
        const paid=row.status==='confirmed'&&s.feeMinor>0&&typeof row.paymentReference==='string'&&row.paymentReference.length>0;
        row.status='cancelled';row.expiresAt=null;
        if(paid){
          row.cancelledAt=a.now;
          row.refundDisposition=paidCancellationDisposition(s.startsAt,a.now);
          if(row.refundDisposition==='host_review')notice(row.personId,'paid_cancellation_review',row.paymentReference);
          paidCancelled=row;
        }
      }
      break;
    case 'verified_payment':
      if(!row||!['payment_due','payment_review'].includes(row.status)||!a.reference||
        a.paymentOperationId!==row.acceptOperationId||a.amountMinor!==s.feeMinor||a.currency!==s.currency||
        Object.values(rows).some(r=>r.paymentReference===a.reference))throw Error('Payment requires reconciliation');
      if(row.cancelRequested&&Number.isSafeInteger(row.cancelledAt)){
        row.paymentReference=a.reference;row.status='cancelled';row.expiresAt=null;
        row.cancelRequested=false;
        row.refundDisposition=paidCancellationDisposition(s.startsAt,row.cancelledAt);
        if(row.refundDisposition==='host_review')notice(row.personId,'paid_cancellation_review',a.reference);
        paidCancelled=row;
      }else if(row.status!=='payment_due'||row.cancelRequested||a.now>=s.startsAt){
        row.paymentReference=a.reference; row.status='payment_review';notice(row.personId,'payment_review',a.reference);
      }else {
        row.paymentReference=a.reference;
        row.paymentReceipt={provider:'sumup',amountMinor:a.amountMinor,currency:a.currency,recordedAt:a.now};
        complete(row,a.reference);
      }
      break;
    case 'reconcile_unpaid':
      if(!row||row.status!=='payment_review'||row.paymentReference||a.paymentOperationId!==row.acceptOperationId)throw Error('Payment requires reconciliation');
      row.status=row.cancelRequested?'cancelled':'expired';row.cancelRequested=false; row.expiresAt=null;break;
    case 'expire': break;
    default: throw Error('Unsupported session action');
  }
  if(hostCancel){
    next.hostOverrides??=[];
    next.hostOverrides.push({type:'cancel_at_member_request',personId:a.personId,by:a.actor.accountId,
     reason:a.actor.reason,at:a.now,operationId:a.operationId});
    notice(a.personId,'booking_cancelled_by_host',a.operationId,{pendingPaymentReview:rows[a.personId].status==='payment_review'});
  }
  const placesOffered=override&&a.decision==='add_to_waitlist'&&row?.status!=='confirmed'?0:promote();
  if(resize&&next.capacity>s.capacity&&placesOffered>0&&typeof s.hostUserId==='string')notice(s.hostUserId,'host_capacity_waitlist_offer',a.operationId,{
    placesOffered,previousCapacity:s.capacity,capacity:next.capacity,sessionRevision:s.revision+1,
  });
  if(paidCancelled)notice(paidCancelled.personId,'host_paid_cancellation',a.operationId,{
    placesOffered,sessionRevision:s.revision+1,refundDisposition:paidCancelled.refundDisposition,
  });
  next.processed.push(a.operationId);next.revision++;next.updatedAt=a.now;return next;
}

export function changeDraftAudience(group, command, activeMemberPersonIds) {
  if(group.active!==false||command.tenantId!==group.tenantId||command.clubId!==group.clubId||
     command.groupId!==group.id||command.expectedRevision!==group.revision)throw Error('Draft subgroup has changed or is not available');
  const add=new Set(command.add??[]), remove=new Set(command.remove??[]), master=new Set(activeMemberPersonIds);
  if([...add].some(id=>!master.has(id)||remove.has(id)))throw Error('Review subgroup additions');
  return {...group, personIds:[...new Set([...group.personIds.filter(id=>!remove.has(id)),...add])],revision:group.revision+1};
}
