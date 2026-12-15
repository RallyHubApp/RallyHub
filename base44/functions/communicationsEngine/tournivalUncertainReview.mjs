const evidenceOptions = new Set([
  'provider_execution_uncorrelated',
  'sent_search_no_match',
  'provider_or_mailbox_incomplete'
]);
export async function recordTournivalUncertainReview(db,scope,request,{now=new Date()}={}){
  const {tenantId,clubId,eventId,actorId}=scope;
  const {attemptId,evidence,reviewId,confirmKeepHeld}=request;
  if(confirmKeepHeld!==true || !/^[a-f0-9-]{36}$/i.test(reviewId||'') ||
    !Array.isArray(evidence)||!evidence.length||evidence.length>3||
    evidence.some(v=>!evidenceOptions.has(v)))throw Error('Explicit confirmation and investigation evidence are required');
  const [event]=await db.Tournament.filter({id:eventId,tenant_id:tenantId,host_club_id:clubId},'-created_date',1);
  const [attempt]=await db.CommunicationDeliveryAttempt.filter({id:attemptId,tenant_id:tenantId,channel:'email'},'-created_date',1);
  if(!event||String(event.format).toLowerCase()!=='tournival'||!attempt||
     attempt.status!=='sending'||attempt.error_code!=='unverified_provider_outcome'||
     !event.tournival_communication_keys?.includes(attempt.idempotency_key)||
     !attempt.idempotency_key.startsWith('tournival|'+tenantId+'|'+eventId+'|'))
    throw Error('This event has no matching held email attempt');
  const [campaign]=await db.CommunicationCampaign.filter({id:attempt.campaign_id,tenant_id:tenantId,club_id:clubId,
    source_module:'Tournival',source_record_id:eventId},'-created_date',1);
  if(!campaign)throw Error('Delivery campaign is outside this event');
  const [message]=await db.CommunicationMessage.filter({id:attempt.message_id,tenant_id:tenantId,campaign_id:campaign.id},'-created_date',1);
  const [recipient]=await db.CommunicationRecipient.filter({id:attempt.recipient_id,tenant_id:tenantId,campaign_id:campaign.id},'-created_date',1);
  if(!message||!recipient||message.channel!=='email'||!recipient.source_record_id||
    attempt.idempotency_key!==['tournival',tenantId,eventId,campaign.purpose,recipient.source_record_id,'email',String(attempt.attempt_number||1)].join('|'))
    throw Error('Delivery evidence is outside this registered recipient and email');
  // Manual observations are evidence for continuing a hold, never affirmative
  // provider nonacceptance. Preserve the exact old attempt and dedupe key.
  const [earlier]=await db.CommunicationEvent.filter({tenant_id:tenantId,delivery_attempt_id:attempt.id,
    event_type:'uncertain_delivery_reviewed_hold',provider_event_id:'review:'+reviewId},'-occurred_at',1);
  if(earlier?.id)return {auditId:earlier.id,alreadyRecorded:true,retryEligible:false};
  const audit=await db.CommunicationEvent.create({tenant_id:tenantId,campaign_id:campaign.id,
    message_id:message.id,recipient_id:recipient.id,delivery_attempt_id:attempt.id,
    event_type:'uncertain_delivery_reviewed_hold',occurred_at:now.toISOString(),provider_event_id:'review:'+reviewId,
    actor_user_id:actorId,metadata:{clubId,eventId,evidence:[...new Set(evidence)],outcome:'preserve_hold',retryEligible:false}});
  if(!audit?.id)throw Error('Investigation note was not confirmed');
  return {auditId:audit.id,alreadyRecorded:false,retryEligible:false};
}
