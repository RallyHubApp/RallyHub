import {createClientFromRequest} from 'npm:@base44/sdk@0.8.48';
import {dispatchNewTournivalNotice} from './tournivalAutoDispatch.ts';
import {validateTournivalDeliveryEligibility} from './tournivalEligibility.ts';
Deno.serve(async(req)=>{
 const b=createClientFromRequest(req);
 const user=await b.auth.me().catch(()=>null);
 if(!user||user.role!=='admin'||user.active_tenant_id!=='6a9b7790bc4a8d299938bda9')return Response.json({error:'Forbidden'},{status:403});
 const db=b.asServiceRole.entities;
 const tenantId='6a9b7790bc4a8d299938bda9',clubId='6a9b779684daba85b3ffdeb5';
 // Only recover explicitly rejected sends, never ambiguous outcomes.
 const rows=await db.CommunicationDeliveryAttempt.filter({tenant_id:tenantId,status:'failed',error_code:'email_daily_quota_exceeded',channel:'email'},'queued_at',20);
 let sent=0,cancelled=0;
 for(const a of rows){
  if(a.sent_at||a.error_message!=='Service invoked too many times for one day: email.'||Date.now()-Date.parse(a.updated_date||a.queued_at)<86400000)continue;
  const [c]=await db.CommunicationCampaign.filter({id:a.campaign_id,tenant_id:tenantId,club_id:clubId,source_module:'Tournival'},'-created_date',1);
  const [r]=await db.CommunicationRecipient.filter({id:a.recipient_id,tenant_id:tenantId},'-created_date',1);
  if(!c||!r||c.brand_kit_id!=='6ac5241a1b355131c5c8752c')continue;
  const eligible=await validateTournivalDeliveryEligibility(b,{tenantId,clubId,campaign:c,recipient:r});
  if(!eligible.eligible){await db.CommunicationDeliveryAttempt.updateMany({id:a.id,status:'failed',error_code:'email_daily_quota_exceeded'},{$set:{status:'cancelled',error_code:'no_longer_eligible'}});cancelled++;continue;}
  const claim=await db.CommunicationDeliveryAttempt.updateMany({id:a.id,status:'failed',error_code:'email_daily_quota_exceeded'},{$set:{status:'queued'}});
  if(claim.updated!==1)continue;
  const result=await dispatchNewTournivalNotice(b,{tenantId,clubId,purpose:c.purpose,recipient:r},{queued:true,attemptId:a.id});
  if(result.sent)sent++;
  else if(result.retryable)break;
 }
 return Response.json({success:true,sent,cancelled});
});
