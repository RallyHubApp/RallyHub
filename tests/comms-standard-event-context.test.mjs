import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveStandardEventCommsFacts} from '../base44/shared/standardEventCommsFacts.mjs';

const scope={tenantId:'tenant',clubId:'club'};
const intent={scope,source:{module:'Events',purpose:'event_booking_confirmed',recordId:'booking'},channel:'email',mode:'automatic_transactional'};
function fixture({isFree=false,isTaster=false}={}){
 const common={tenant_id:'tenant',club_id:'club'};
 const reg={...common,id:'booking',event_id:'event',email:' PLAYER@example.invalid ',full_name:'Fiona Player',
   registration_status:'confirmed',payment_status:isFree?'not_required':'paid',payment_record_id:isFree?null:'payment'};
 const event={id:'event',tenant_id:'tenant',host_club_id:'club',format:'Event',event_registration_mode:'rallyhub',
   name:isTaster?'Taster Session':'Social Event',event_fee_amount:isFree?0:21,event_currency:'EUR',location:'Example Hall',
   start_date:'2026-12-15',event_start_time:'20:00',event_end_time:'21:30',
   event_booking_policy:{confirmation_cc:'host@example.invalid; player@example.invalid; host@example.invalid'}};
 const p={...common,id:'payment',provider:'sumup',provider_transaction_id:'synthetic-sumup-id',
   purpose_type:'event',purpose_id:'booking',payment_type:'event_registration',payment_status:'paid',currency:'EUR',amount:21};
 const optional=(...rows)=>({filter:async q=>rows.filter(r=>Object.entries(q).every(([k,v])=>r[k]===v))});
 const db={EventRegistration:optional(reg),Tournament:optional(event),PaymentRecord:optional(p)};
 return {db,reg,event,p};
}
test('paid event confirmation derives recipient, payment facts, approved template alias and CTA facts from records only',async()=>{
 const f=fixture({isTaster:true});
 const result=await resolveStandardEventCommsFacts(f.db,{...intent,recipient:'injected@example.invalid',sender:'injected',html:'injected'});
 assert.equal(result.recipient.email,'player@example.invalid');assert.equal(result.approvedTemplatePurpose,'event_booking_confirmed_taster_draft');
 assert.deepEqual(result.paymentFacts,{status:'paid',amount:21,currency:'EUR'});
 assert.equal(result.intendedOrganiserNoticeCount,1);assert.equal(result.mergeFields.FIRST_NAME,'Fiona');
 assert.match(result.mergeFields.VENUE_MAP_URL,/^https:\/\//);assert.equal(result.mergeFields.PAYMENT_LINK,'');
 assert.equal(result.format,undefined);assert.equal(result.html,undefined);assert.equal(result.sender,undefined);
 assert.equal(JSON.stringify(result).includes('host@example.invalid'),false);
});
test('free confirmed booking works without payment ledger; unverified, cross-scope or withdrawn records fail closed',async()=>{
 const f=fixture({isFree:true});assert.equal((await resolveStandardEventCommsFacts(f.db,intent)).paymentFacts.status,'not_required');
 for(const change of [
   f=>f.reg.registration_status='withdrawn',f=>f.reg.rehearsal=true,f=>f.reg.club_id='other',f=>f.event.host_club_id='other',
   f=>f.event.format='Tournival',f=>f.p.purpose_id='other',f=>f.p.amount=20,f=>f.p.amount_refunded=1,f=>f.p.payment_status='refund_pending'
 ]){
  const bad=fixture();change(bad);
  await assert.rejects(resolveStandardEventCommsFacts(bad.db,intent));
 }
});
test('refund purpose cannot reuse the booking-confirmed adapter or replay legacy notices',async()=>{
 const f=fixture();
 await assert.rejects(resolveStandardEventCommsFacts(f.db,{...intent,source:{...intent.source,purpose:'event_refund_confirmed'}}));
});
