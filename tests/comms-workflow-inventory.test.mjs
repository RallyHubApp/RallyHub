import test from 'node:test';
import assert from 'node:assert/strict';
import {clubCommsWorkflowStages,guestFollowupFingerprint,resolvePinnedGuestFollowupTemplate,resolveAttendedGuestFollowupFacts} from '../base44/shared/clubCommsWorkflowInventory.mjs';
const a={id:'pin',tenant_id:'tenant',owner_scope:'tenant',purpose:'guest_session_followup',status:'approved',
 approved_at:'2026-10-15T18:51:03Z',subject_template:'Hello',plain_text_template:'Play again',html_template:'<a href="https://example.invalid">Play again</a>',brand_kit_id:'kit'};
const b={...a,id:'duplicate',approved_at:null};
const scope={tenantId:'tenant',clubId:'club'},pin={tenantId:'tenant',approvedId:'pin',duplicateId:'duplicate',approvedFingerprint:await guestFollowupFingerprint(a)};
test('follow-up pin checks previous approval content, both records, CTA, brand and scope',async()=>{
 assert.equal((await resolvePinnedGuestFollowupTemplate([b,a],scope,pin)).id,a.id);
 for(const rows of [[a],[a,b,{...b,id:'third'}],[a,{...b,html_template:'changed'}],[a,{...b,brand_kit_id:'other'}],
 [a,{...b,club_id:'club'}],[a,{...b,status:'draft'}],[{...a,approved_at:null},b],[a,{...b,tenant_id:'another'}],
 [{...a,html_template:'same edit'}, {...b,html_template:'same edit'}]]){
  await assert.rejects(resolvePinnedGuestFollowupTemplate(rows,scope,pin));
 }
 await assert.rejects(resolvePinnedGuestFollowupTemplate([a,b],scope,{...pin,tenantId:'other'}));
});
test('after-session facts require manually selected attended guests and never accept caller CC',async()=>{
 const base={tenant_id:'tenant',club_id:'club'};
 const selector=(...rows)=>({filter:async q=>rows.filter(r=>Object.entries(q).every(([k,v])=>r[k]===v))});
 const booking={...base,id:'g',session_link_id:'s',booking_status:'cash_due',participant_type:'guest',full_name:'Fiona Guest',email:'guest@example.invalid'};
 const attendance={...base,session_link_id:'s',booking_id:'g',status:'attended'};
 const db={GuestSessionBooking:selector(booking),GuestSessionLink:selector({...base,id:'s'}),GuestSessionAttendance:selector(attendance)};
 const intent={scope,source:{module:'Session Bookings',purpose:'guest_session_followup',recordId:'g'},channel:'email',mode:'manual_review',cc:['injected@example.invalid']};
 const facts=await resolveAttendedGuestFollowupFacts(db,intent);
 assert.equal(facts.requireManualApproval,true);assert.equal(facts.mergeFields['recipient.first_name'],'Fiona');
 assert.equal(facts.cc,undefined);
 await assert.rejects(resolveAttendedGuestFollowupFacts(db,{...intent,mode:'automatic'}));
 attendance.status='absent';await assert.rejects(resolveAttendedGuestFollowupFacts(db,intent));
});
test('stage inventory never approves draft or link policy',()=>{
 assert.equal(clubCommsWorkflowStages.guest_booking_change_offer[4],'draft_template');
 assert.equal(clubCommsWorkflowStages.guest_waitlist[3],'no_new_notification');
 assert.equal(clubCommsWorkflowStages.membership_payment_failed[4],'local_copy_only');
 assert.equal(clubCommsWorkflowStages.session_booking_host[2],'assigned_host');
});
