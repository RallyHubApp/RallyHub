/** Facts inventory, not runtime delivery approval. */
export const clubCommsWorkflowStages=Object.freeze({
 guest_request_received:['guestAccessJourney','GuestBookingRequest','participant','automatic_candidate','missing_template'],
 guest_pending_admin:['guestAccessJourney','GuestBookingRequest','booking_approver','automatic_candidate','legacy_badge_only'],
 guest_request_approved:['guestAccessJourney','GuestBookingRequest','participant','automatic_candidate','draft_venue_variants'],
 guest_payment_required:['guestSessionBooking','GuestSessionBooking','participant','automatic_candidate','no_dedicated_template_verified'],
 session_private_invite:['guestSessionBooking','AccessInviteToken','invited_participant','manual_review','legacy_badge_only'],
 session_booking_guest:['guestSessionBooking/paymentGatewayWebhook','GuestSessionBooking','guest_or_member','automatic_candidate','legacy_badge_only'],
 session_booking_host:['guestSessionBooking/paymentGatewayWebhook','GuestSessionBooking','assigned_host','automatic_candidate','legacy_badge_only'],
 session_booking_organiser:['guestSessionBooking/paymentGatewayWebhook','GuestSessionBooking','configured_organiser','automatic_candidate','legacy_badge_only'],
 guest_booking_change_offer:['guestSessionBooking','GuestBookingChangeOffer','participant','manual_review','draft_template'],
 guest_booking_change_reminder:['guestSessionBooking','GuestBookingChangeOffer','participant','manual_review','local_copy_only'],
 guest_booking_change_accepted:['guestSessionBooking','GuestSessionBooking','participant','automatic_candidate','uses_confirmation_path'],
 guest_booking_cancelled:['guestAccessJourney/guestSessionBooking','GuestSessionBooking','participant','no_new_notification','no_approved_template_verified'],
 guest_waitlist:['guestAccessJourney/Spond','GuestBookingRequest','participant','no_new_notification','external_waitlist_not_approved_booking'],
 session_refund:['guestSessionBooking','PaymentRefund','participant','separate_policy_review','legacy_badge_only'],
 guest_session_followup:['guestSessionBooking','GuestSessionAttendance','selected_attended_guest','manual_review','approved_duplicate_requires_pin'],
 membership_admin_received:['membershipApplication','MembershipApplication|ClubAccessRequest','configured_club_admin','automatic_candidate','stored_approved'],
 membership_received:['membershipApplication','MembershipApplication','applicant','automatic_candidate','stored_approved'],
 membership_invitation:['membershipApplication','AccessInviteToken|ClubAccessRequest','invited_applicant','manual_or_approval_transition','stored_approved'],
 membership_payment_reminder:['membershipApplication','MembershipApplication','pending_or_failed_applicant','manual_review','stored_approved'],
 membership_payment_failed:['paymentGatewayWebhook','PaymentRecord','failed_applicant','automatic_candidate','local_copy_only'],
 membership_paid_welcome:['membershipApplication/paymentGatewayWebhook','MembershipApplication','paid_member','automatic_candidate','stored_approved'],
 membership_venue_host_activated:['membershipApplication/paymentGatewayWebhook','MembershipApplication','configured_joining_venue_host','automatic_candidate','stored_approved']
});
const deepSort=value=>{
 if(Array.isArray(value))return value.map(deepSort);
 if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,deepSort(value[key])]));
 return value;
};
export function guestFollowupContentIdentity(row){
 // CTA targets/text are inside the two bodies; footer is in the Brand Kit.
 return JSON.stringify(deepSort({subject:row.subject_template||'',text:row.plain_text_template||'',
  html:row.html_template||'',channels:row.channel_templates??null,brandKit:row.brand_kit_id||''}));
}
export async function guestFollowupFingerprint(row){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(guestFollowupContentIdentity(row)));
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function resolvePinnedGuestFollowupTemplate(rows,scope,pin){
 if(!Array.isArray(rows)||!scope?.tenantId||!scope.clubId||!pin?.approvedId||!pin.duplicateId||
    pin.approvedId===pin.duplicateId||pin.tenantId!==scope.tenantId||!/^[a-f0-9]{64}$/.test(pin.approvedFingerprint||''))
   throw Error('Explicit tenant follow-up template pin required');
 const owned=rows.filter(t=>t.tenant_id===scope.tenantId&&t.owner_scope==='tenant'&&
  (!t.club_id||t.club_id===scope.clubId)&&t.purpose==='guest_session_followup'&&t.status==='approved');
 if(owned.length!==2)throw Error('Follow-up approval inventory changed; review templates');
 const canonical=owned.find(t=>t.id===pin.approvedId),twin=owned.find(t=>t.id===pin.duplicateId);
 if(!canonical||!twin||!Number.isFinite(Date.parse(canonical.approved_at))||
    (canonical.club_id||'')!==(twin.club_id||'')||
    !canonical.brand_kit_id||!canonical.subject_template||!canonical.plain_text_template||!canonical.html_template||
    await guestFollowupFingerprint(canonical)!==pin.approvedFingerprint||await guestFollowupFingerprint(twin)!==pin.approvedFingerprint)
   throw Error('Follow-up approved copy or scope changed; review templates');
 return {id:canonical.id,version:canonical.version,brandKitId:canonical.brand_kit_id};
}
/** Read-only follow-up profile, never accepts caller CC or historical send instruction. */
export async function resolveAttendedGuestFollowupFacts(db,intent){
 const {source,scope,channel,mode}=intent||{};
 if(source?.module!=='Session Bookings'||source.purpose!=='guest_session_followup'||typeof source.recordId!=='string'||
   !source.recordId.trim()||source.recordId.length>120||!scope?.tenantId||!scope.clubId||channel!=='email'||mode!=='manual_review')
   throw Error('Manual guest follow-up with an exact session booking required');
 const within={tenant_id:scope.tenantId,club_id:scope.clubId};
 const one=async(entity,filter,label)=>{
  const rows=await entity.filter(filter,'-created_date',2);
  if(!Array.isArray(rows)||rows.length!==1)throw Error(label+' absent or ambiguous');
  return rows[0];
 };
 const booking=await one(db.GuestSessionBooking,{...within,id:source.recordId},'Guest booking');
 const email=String(booking.email||'').trim().toLowerCase();
 if(booking.rehearsal||booking.participant_type!=='guest'||!['confirmed','cash_due'].includes(booking.booking_status)||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error('Eligible confirmed guest required');
 const [session,attendance]=await Promise.all([
  one(db.GuestSessionLink,{...within,id:booking.session_link_id},'Session'),
  one(db.GuestSessionAttendance,{...within,session_link_id:booking.session_link_id,booking_id:booking.id},'Attendance')
 ]);
 if(attendance.status!=='attended')throw Error('Only attended guests qualify');
 return {source,scope,channel,eventId:session.id,approvedTemplatePurpose:'guest_session_followup',
  recipient:{recordId:booking.id,personId:booking.person_id||null,email,displayName:booking.full_name||''},
  businessVersion:'guest_session_followup:'+scope.tenantId+':'+session.id+':'+booking.id,
  mergeFields:{'recipient.first_name':String(booking.full_name||'').trim().split(/\s+/)[0]||'Guest'},
  requireManualApproval:true};
}
