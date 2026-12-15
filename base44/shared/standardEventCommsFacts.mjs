import {eventTemplateValues} from '../functions/eventRegistration/templateResolver.js';
import {eventNoticeRecipients} from '../functions/eventRegistration/notificationPolicy.js';

const lowerEmail=value=>String(value||'').trim().toLowerCase();
const validEmail=value=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const requiredId=value=>typeof value==='string'&&value.length<=120&&value.trim()===value&&!!value;

/** First migration slice. Reads authoritative records; never renders or sends.
 * Auth, fresh-transition proof, template authority, approval and dispatch are
 * Centre responsibilities. A successful lookup is never permission to enqueue.
 */
export async function resolveStandardEventCommsFacts(db,intent){
  const {source,scope,channel}=intent||{};
  if(source?.module!=='Events'||source.purpose!=='event_booking_confirmed'||channel!=='email'||
    !requiredId(source.recordId)||!requiredId(scope?.tenantId)||!requiredId(scope?.clubId))
    throw Error('Unsupported or incomplete standard event communication context');
  const scopeFilter={tenant_id:scope.tenantId,club_id:scope.clubId};
  const unique=async(entity,filter,label)=>{
    const rows=await entity.filter(filter,'-created_date',2);
    if(!Array.isArray(rows)||rows.length!==1)throw Error(label+' is absent or ambiguous');
    return rows[0];
  };
  const registration=await unique(db.EventRegistration,{...scopeFilter,id:source.recordId},'Active registration');
  const to=lowerEmail(registration.email);
  if(registration.rehearsal||registration.registration_status!=='confirmed'||!validEmail(to))
    throw Error('Confirmed standard event recipient required');
  const event=await unique(db.Tournament,{tenant_id:scope.tenantId,host_club_id:scope.clubId,id:registration.event_id},'Standard event');
  if(String(event.format||'').toLowerCase()!=='event'||event.event_registration_mode!=='rallyhub'||
    !Number.isFinite(Number(event.event_fee_amount))||event.event_fee_amount==null||Number(event.event_fee_amount)<0)
    throw Error('Standard RallyHub event with a configured fee required');
  const amount=Number(event.event_fee_amount);
  let payment=null;
  if(amount===0){
    if(registration.payment_status!=='not_required'||registration.payment_record_id)
      throw Error('Free booking must not carry a payment');
  }else{
    if(registration.payment_status!=='paid'||!requiredId(registration.payment_record_id))
      throw Error('Paid booking requires the original verified payment');
    payment=await unique(db.PaymentRecord,{...scopeFilter,id:registration.payment_record_id,purpose_type:'event',
      purpose_id:registration.id,payment_type:'event_registration'},'Original event payment');
    if(payment.provider!=='sumup'||payment.payment_status!=='paid'||!payment.provider_transaction_id||
      payment.currency!==(event.event_currency||'EUR')||Number(payment.amount)!==amount||Number(payment.amount_refunded||0)>0)
      throw Error('Booking payment cannot be verified or was refunded');
  }
  const fields={...eventTemplateValues(event,registration),PAYMENT_STATUS:payment?'Paid':'Not required'};
  const notices=eventNoticeRecipients('booking_confirmed',to,event.event_booking_policy||{});
  return {
    source:{module:'Events',purpose:'event_booking_confirmed',recordId:registration.id},
    scope:{tenantId:scope.tenantId,clubId:scope.clubId},
    eventId:event.id,channel:'email',
    approvedTemplatePurpose:/\btaster\b/i.test(String(event.name||''))?'event_booking_confirmed_taster_draft':'event_booking_confirmed',
    recipient:{recordId:registration.id,personId:registration.person_id||null,email:to,displayName:registration.full_name||''},
    mergeFields:fields,
    // These are a distinct operational notice, not CC on the participant email.
    // The local delivery and webhook copies vary; Centre migration must select
    // and test that policy explicitly, never fan these out from this adapter.
    intendedOrganiserNoticeCount:notices.cc.length,
    confirmedAt:registration.confirmed_at||null,
    businessVersion:payment?'payment:'+payment.id:'free-confirmation:'+registration.id,
    paymentFacts:{status:payment?'paid':'not_required',amount,currency:event.event_currency||'EUR'}
  };
}
