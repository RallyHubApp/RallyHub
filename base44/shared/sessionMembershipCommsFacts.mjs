const emailOf=v=>String(v||'').trim().toLowerCase();
const validEmail=v=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
function validate(intent,module,purpose){
 const {source,scope,channel}=intent||{};
 if(source?.module!==module||source.purpose!==purpose||channel!=='email'||
    [scope?.tenantId,scope?.clubId,source.recordId].some(v=>typeof v!=='string'||!v.trim()||v!==v.trim()||v.length>120))
  throw Error('Unsupported or incomplete communication source');
 return {source,scope,channel,filter:{tenant_id:scope.tenantId,club_id:scope.clubId}};
}
async function only(entity,filter,label){
 const rows=await entity.filter(filter,'-created_date',2);
 if(!Array.isArray(rows)||rows.length!==1)throw Error(label+' absent or ambiguous');
 return rows[0];
}
function recipient(row){
 const email=emailOf(row.email);
 if(row.rehearsal||!validEmail(email))throw Error('Verified current recipient required');
 return {recordId:row.id,personId:row.person_id||null,email,displayName:row.full_name||''};
}
function paymentBelongs(p,recordAmount,currency){
 return p.provider==='sumup'&&p.payment_status==='paid'&&!!p.provider_transaction_id&&
    p.currency===currency&&Number.isFinite(Number(p.amount))&&Number(p.amount)>0&&
    Number(p.amount)===Number(recordAmount)&&Number(p.amount_refunded||0)===0;
}
const money=(n,currency)=>new Intl.NumberFormat('en-IE',{style:'currency',currency}).format(n);
const firstName=(name,fallback)=>String(name||'').trim().split(/\s+/)[0]||fallback;

/** Phase-two paid welcome context only. No invitations or renewal links. */
export async function resolveMembershipPaidCommsFacts(db,intent){
 const {source,scope,channel,filter}=validate(intent,'Membership','membership_paid_welcome');
 const row=await only(db.MembershipApplication,{...filter,id:source.recordId},'Membership application');
 const target=recipient(row);
 if(row.status!=='approved'||row.payment_status!=='paid'||!row.club_membership_id||!row.payment_record_id||
   !row.config_id||!row.membership_season||!row.confirmation_code||!Number.isFinite(Date.parse(row.paid_at)))
  throw Error('Paid membership approval and original payment required');
 const [club,configuration,membership,payment]=await Promise.all([
  only(db.Club,{tenant_id:scope.tenantId,id:scope.clubId},'Club'),
  only(db.MembershipApplicationConfig,{...filter,id:row.config_id},'Membership settings'),
  only(db.ClubMembership,{...filter,id:row.club_membership_id},'Club membership'),
  only(db.PaymentRecord,{...filter,id:row.payment_record_id,purpose_type:'membership',purpose_id:row.club_membership_id,
   club_membership_id:row.club_membership_id,payment_type:'membership'},'Membership payment')
 ]);
 const currency=row.currency||configuration.currency||'EUR';
 if(configuration.season_label!==row.membership_season||membership.person_id!==row.person_id||membership.membership_status!=='paid_active'||
    payment.person_id!==row.person_id||!paymentBelongs(payment,row.membership_fee,currency))
  throw Error('Paid membership scope, season, person or payment does not match');
 return {source,scope,channel,approvedTemplatePurpose:'membership_paid_welcome',recipient:target,
  businessVersion:'payment:'+payment.id,paymentFacts:{status:'paid',amount:Number(payment.amount),currency},
  mergeFields:{FIRST_NAME:firstName(target.displayName,'Member'),FULL_NAME:target.displayName,CLUB_NAME:club.name||'',
   MEMBERSHIP_SEASON:row.membership_season,MEMBERSHIP_REFERENCE:row.confirmation_code,
   MEMBERSHIP_FEE:money(payment.amount,currency),PAYMENT_DATE:row.paid_at.slice(0,10),PAYMENT_STATUS:'Paid',MEMBERSHIP_STATUS:'Confirmed',
   HALL_CONTRIBUTION:String(configuration.hall_contribution||configuration.spond_hall_contribution||'€5.50'),
   APPROVED_SIGNATURE:[configuration.signatory_name,configuration.signatory_title].filter(Boolean).join(' · ')||club.name||'Club team'}};
}

/** Guest (not member) booking confirmation facts. No reminders, host mail or refunds. */
export async function resolveGuestSessionCommsFacts(db,intent){
 const {source,scope,channel,filter}=validate(intent,'Session Bookings','session_booking_guest');
 const row=await only(db.GuestSessionBooking,{...filter,id:source.recordId},'Guest booking');
 const target=recipient(row);
 if(row.participant_type!=='guest'||row.booking_status==='cancelled'||!row.confirmation_code||
    !Number.isFinite(Number(row.amount))||Number(row.amount)<0)
  throw Error('Current guest booking required');
 const session=await only(db.GuestSessionLink,{...filter,id:row.session_link_id},'Guest session');
 const currency=row.currency||'EUR',amount=Number(row.amount);
 let payment=null,label='';
 if(row.payment_method==='sumup'&&row.booking_status==='confirmed'&&row.payment_status==='paid'){
   payment=await only(db.PaymentRecord,{...filter,purpose_type:'booking',purpose_id:row.id,
     provider:'sumup',payment_status:'paid'},'Verified guest payment');
   if(!paymentBelongs(payment,amount,currency))throw Error('Guest payment not verified');
   label=money(amount,currency)+' paid';
 }else if(row.payment_method==='cash'&&amount>0&&
   ((row.booking_status==='cash_due'&&row.payment_status==='cash_due')||(row.booking_status==='confirmed'&&row.payment_status==='paid'))){
   label=money(amount,currency)+(row.payment_status==='paid'?' paid in cash':' payable in cash to the host');
 }else if(row.payment_method==='none'&&row.booking_status==='confirmed'&&row.payment_status==='not_required'&&amount===0){
   label='No payment required';
 }else throw Error('Guest payment/attendance state requires a separate notice');
 return {source,scope,channel,approvedTemplatePurpose:'session_booking_guest',recipient:target,
  eventId:session.id,businessVersion:(payment?'payment:'+payment.id:'booking:'+row.id)+':session:'+session.id,
  paymentFacts:{status:row.payment_status,amount,currency,method:row.payment_method},
  mergeFields:{FIRST_NAME:firstName(target.displayName,'Guest'),FULL_NAME:target.displayName,
    SESSION_DATE:String(session.session_date||''),SESSION_START_TIME:String(session.start_time||''),SESSION_END_TIME:String(session.end_time||''),
    VENUE_NAME:String(session.venue_name||''),VENUE_ADDRESS:String(session.venue_address||''),VENUE_EIRCODE:String(session.venue_eircode||''),
    BOOKING_REFERENCE:row.confirmation_code,PAYMENT_STATUS:row.payment_status,PAYMENT_LABEL:label}};
}

/** Approved membership notices before payment; link materialization remains a separate trusted operation. */
export async function resolveMembershipApplicationCommsFacts(db,intent){
 const purpose=intent?.source?.purpose;
 if(!['membership_received','membership_admin_received','membership_payment_reminder'].includes(purpose))
   throw Error('This membership notice needs a separate purpose-specific adapter');
 const {source,scope,channel,filter}=validate(intent,'Membership',purpose);
 const row=await only(db.MembershipApplication,{...filter,id:source.recordId},'Membership application');
 const applicant=recipient(row);
 if(!['submitted','pending_payment','payment_failed','approved'].includes(row.status)||
    !Number.isFinite(Date.parse(row.submitted_at))||!row.config_id||!row.confirmation_code||!row.membership_season||
    !Number.isFinite(Number(row.membership_fee))||Number(row.membership_fee)<0)
   throw Error('Submitted application and approved scope required');
 const config=await only(db.MembershipApplicationConfig,{...filter,id:row.config_id},'Membership settings');
 if(config.season_label!==row.membership_season)throw Error('Application season differs from settings');
 const currency=row.currency||config.currency||'EUR';
 const isAdmin=purpose==='membership_admin_received';
 const isReminder=purpose==='membership_payment_reminder';
 const payable=['pending','failed'].includes(row.payment_status)&&Number(row.membership_fee)>0;
 if(isReminder&&(!payable||intent.mode!=='manual_review'))throw Error('Review an unpaid membership application before reminding');
 const email=emailOf(config.notification_email);
 if(isAdmin&&!validEmail(email))throw Error('Configured club administrator email unavailable');
 const mergeFields={FIRST_NAME:firstName(applicant.displayName,'Member'),FULL_NAME:applicant.displayName,
  APPLICATION_TYPE:row.application_type==='renewal'?'renewal':'application',MEMBERSHIP_SEASON:row.membership_season,
  MEMBERSHIP_FEE:money(row.membership_fee,currency),APPLICATION_REFERENCE:row.confirmation_code,PAYMENT_STATUS:row.payment_status};
 if(isAdmin)Object.assign(mergeFields,{APPLICATION_TYPE:row.application_type==='renewal'?'renewal':'new application',
    APPLICANT_EMAIL:applicant.email,APPLICANT_MOBILE:String(row.mobile||'')});
 // A reference is not a link or authority. Future Centre renderer must invoke
 // the trusted source's exact current checkout generator/check before preview.
 const ctaFacts=!isAdmin&&payable?{required:true,kind:'membership_checkout',applicationId:row.id,
   originalPaymentRecordId:row.payment_record_id||null,materialized:false}:null;
 return {source,scope,channel,approvedTemplatePurpose:purpose,
   recipient:isAdmin?{email,displayName:'Club administrator',recordId:row.id}:applicant,
   mergeFields,ctaFacts,businessVersion:'application:'+row.id,requireManualApproval:isReminder};
}

export async function resolveGuestApprovalCommsFacts(db,intent){
 const {source,scope,channel,filter}=validate(intent,'Guest Bookings','guest_request_approved');
 const row=await only(db.GuestBookingRequest,{...filter,id:source.recordId},'Guest request');
 const target=recipient(row);
 if(row.status!=='approved'||!row.approved_session_link_id||!Number.isFinite(Date.parse(row.approved_at)))
   throw Error('Approved guest request and exact offered session required');
 const session=await only(db.GuestSessionLink,{...filter,id:row.approved_session_link_id},'Approved session');
 if(!session.active||session.archived_at||!session.session_date||!session.venue_name)throw Error('Approved session is inactive');
 return {source,scope,channel,eventId:session.id,recipient:target,
  // This is a set of candidate purposes, not approval of any draft.
  templateCandidates:[...(session.venue_key&&/^[a-z0-9_]+$/.test(session.venue_key)?
    ['guest_request_approved_'+session.venue_key]:[]),'guest_request_approved'],
  businessVersion:'guest-request:'+row.id+':approved:'+row.approved_at,
  mergeFields:{guest_name:firstName(target.displayName,'Guest'),guest_full_name:target.displayName,
    session_date:session.session_date,session_time:session.start_time||'',venue_name:session.venue_name,
    venue_address:session.venue_address||''},
  ctaFacts:{required:true,kind:'approved_guest_booking',requestId:row.id,sessionId:session.id,materialized:false}};
}
