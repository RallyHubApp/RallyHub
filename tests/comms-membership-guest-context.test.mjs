import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveGuestSessionCommsFacts,resolveMembershipPaidCommsFacts} from '../base44/shared/sessionMembershipCommsFacts.mjs';
const scope={tenantId:'tenant',clubId:'club'},base={tenant_id:'tenant',club_id:'club'};
const selector=(...rows)=>({filter:async q=>rows.filter(r=>Object.entries(q).every(([k,v])=>r[k]===v))});
function membership(){
 const intent={scope,channel:'email',source:{module:'Membership',purpose:'membership_paid_welcome',recordId:'app'}};
 const app={...base,id:'app',status:'approved',payment_status:'paid',club_membership_id:'member',email:'member@example.invalid',
  person_id:'person',payment_record_id:'p',full_name:'Fiona Member',config_id:'cfg',membership_fee:50,currency:'EUR',
  confirmation_code:'M123',membership_season:'2026',paid_at:'2026-12-15T12:00:00Z'};
 const p={...base,id:'p',provider:'sumup',person_id:'person',payment_status:'paid',provider_transaction_id:'synthetic-ref',currency:'EUR',amount:50,
  purpose_type:'membership',purpose_id:'member',club_membership_id:'member',payment_type:'membership'};
 const db={MembershipApplication:selector(app),Club:selector({id:'club',tenant_id:'tenant',name:'Club'}),
  ClubMembership:selector({...base,id:'member',person_id:'person',membership_status:'paid_active'}),
  MembershipApplicationConfig:selector({...base,id:'cfg',season_label:'2026',currency:'EUR'}),PaymentRecord:selector(p)};
 return {intent,app,p,db};
}
function guest(){
 const intent={scope,channel:'email',source:{module:'Session Bookings',purpose:'session_booking_guest',recordId:'guest'}};
 const row={...base,id:'guest',participant_type:'guest',session_link_id:'session',booking_status:'confirmed',payment_method:'sumup',payment_status:'paid',
  amount:21,currency:'EUR',email:'guest@example.invalid',full_name:'Other Guest',confirmation_code:'G123',medical_note:'never a merge field'};
 const p={...base,id:'p',provider:'sumup',payment_status:'paid',provider_transaction_id:'synthetic-ref',currency:'EUR',amount:21,
  purpose_type:'booking',purpose_id:'guest'};
 const db={GuestSessionBooking:selector(row),GuestSessionLink:selector({...base,id:'session',session_date:'2026-12-15',venue_name:'Hall'}),PaymentRecord:selector(p)};
 return {intent,row,p,db};
}
test('membership paid facts retain exact approved welcome template merge fields and stable payment identity',async()=>{
 const f=membership();
 const result=await resolveMembershipPaidCommsFacts(f.db,{...f.intent,email:'injected@example.invalid',sender:'injected'});
 assert.equal(result.recipient.email,'member@example.invalid');assert.equal(result.mergeFields.MEMBERSHIP_REFERENCE,'M123');
 assert.equal(result.approvedTemplatePurpose,'membership_paid_welcome');assert.equal(result.businessVersion,'payment:p');
 assert.equal(result.sender,undefined);f.p.person_id='other';
 await assert.rejects(resolveMembershipPaidCommsFacts(f.db,f.intent));
});
test('guest notices distinguish cash due, paid and free, excluding refunds and sensitive facts',async()=>{
 const f=guest(), r=()=>resolveGuestSessionCommsFacts(f.db,f.intent);
 const paid=await r();
 assert.equal(paid.paymentFacts.status,'paid');assert.equal(JSON.stringify(paid).includes('medical_note'),false);
 f.row.payment_status='partially_refunded';await assert.rejects(r());
 Object.assign(f.row,{booking_status:'cash_due',payment_method:'cash',payment_status:'cash_due'});
 assert.match((await r()).mergeFields.PAYMENT_LABEL,/payable in cash/);
 Object.assign(f.row,{booking_status:'confirmed',payment_method:'none',payment_status:'not_required',amount:0});
 assert.equal((await r()).mergeFields.PAYMENT_LABEL,'No payment required');
 f.row.participant_type='member';await assert.rejects(r());
});
