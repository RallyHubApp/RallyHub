import { resolveEmailTransport, sendWithConfiguredEmailTransport } from './emailRouter.ts';
import {validateTournivalDeliveryEligibility} from './tournivalEligibility.ts';
import {assessTournivalConsent} from './tournivalConsent.ts';
import {APPROVED, approvalProof, signedSnapshot, deliverOne, traceOutbound, transportFailure} from './outboundWorker.mjs';

export const workerKey=()=>Deno.env.get('TOURNIVAL_OUTBOUND_WORKER_KEY')||'';
const lookup=(db:any,id:string,tenantId:string)=>db.CommunicationDeliveryAttempt.filter({id,tenant_id:tenantId},'-created_date',1);
const json=(error:string,status:number)=>Response.json({error},{status});

type SharedRead=(id:string,load:()=>Promise<any>)=>Promise<any>;
const PRIORITY='outbound_approved_priority_v1';
const approvalLane=(purpose:string)=>['tournival_refund_confirmed','tournival_payment_required','tournival_payment_confirmed'].includes(purpose)?PRIORITY:APPROVED;
const approvedCode=(code:string)=>code===APPROVED||code===PRIORITY;
const makeSharedRead=():SharedRead=>{
  const reads=new Map<string,Promise<any>>();
  return (key,load)=>{
    if(!reads.has(key))reads.set(key,load().catch((e:any)=>{reads.delete(key);throw e;}));
    return reads.get(key)!;
  };
};
type Prefetched={message:any, recipient:any};
async function prepare(base44:any,attempt:any,tenantId:string,clubId:string,worker:boolean,knownCampaign?:any,readShared?:SharedRead,prefetched?:Prefetched){
    const shared=(kind:string,load:()=>Promise<any>)=>readShared?readShared(JSON.stringify([kind,tenantId,clubId]),load):load();
    const [messages,recipients,campaigns]=await Promise.all([
      prefetched?Promise.resolve([prefetched.message]):base44.asServiceRole.entities.CommunicationMessage.filter({
        id:attempt.message_id,tenant_id:tenantId
      },'-created_date',1),
      prefetched?Promise.resolve([prefetched.recipient]):base44.asServiceRole.entities.CommunicationRecipient.filter({
        id:attempt.recipient_id,tenant_id:tenantId
      },'-created_date',1),
      knownCampaign?Promise.resolve([knownCampaign]):base44.asServiceRole.entities.CommunicationCampaign.filter({
        id:attempt.campaign_id,tenant_id:tenantId,club_id:clubId
      },'-created_date',1)
    ]);
    const [message,recipient,campaign]=[messages?.[0],recipients?.[0],campaigns?.[0]];
    if(!message||!recipient||!campaign||campaign.source_module!=='Tournival'||
       recipient.eligibility_status!=='eligible'||!recipient.email)
      return Response.json({error:'Recipient or campaign is not authorised for delivery'},{status:409});
    const currentState=await validateTournivalDeliveryEligibility(base44,{
      tenantId,clubId,campaign,recipient,readShared
    });
    if(!currentState.eligible)return Response.json({
      error:'Tournival delivery is no longer eligible: '+currentState.reason
    },{status:409});
    let transport:any;
    try{
      transport=await shared('transport:'+campaign.purpose,()=>resolveEmailTransport(base44,{
        scopeType:'tenant',tenantId,clubId,purpose:campaign.purpose
      }));
    }catch(e:any){
      if(e?.message!=='No authorised tenant sender is configured for this purpose.')throw e;
      return Response.json({error:'No tenant sender configured for this communication purpose; message remains queued'},{status:409});
    }
    if(transport.status!=='configured')
      return Response.json({error:'Tenant sender is not configured; message remains queued'},{status:409});
    if(transport.provider!=='google_apps_script')
      return Response.json({error:'A dedicated, approved tenant HTML sender is required; message remains queued'},{status:409});
    // Honour tenant channel suppressions and explicit withdrawn preferences
    // immediately before any provider call, including operator resends.
    const people=recipient.person_id?[]:await base44.asServiceRole.entities.Person.filter({
      tenant_id:tenantId,primary_email:recipient.email
    },'-updated_date',2);
    const personId=recipient.person_id||people?.[0]?.id||'';
    const digest=await crypto.subtle.digest('SHA-256',
      new TextEncoder().encode(recipient.email.trim().toLowerCase()));
    const endpointHash=Array.from(new Uint8Array(digest),
      b=>b.toString(16).padStart(2,'0')).join('');
    const [suppressions,preferences]=await Promise.all([
      shared('suppressions',()=>base44.asServiceRole.entities.CommunicationSuppression.filter({
        owner_scope:'tenant',tenant_id:tenantId,channel:'email',active:true
      },'-created_date',500)),
      personId?base44.asServiceRole.entities.CommunicationPreference.filter({
        owner_scope:'tenant',tenant_id:tenantId,person_id:personId,channel:'email'
      },'-updated_date',100):Promise.resolve([])
    ]);
    const consent=assessTournivalConsent({channel:'email',purpose:campaign.purpose,
      personId,endpointHash,suppressions:suppressions||[],preferences:preferences||[]});
    if(!consent.allowed){
      if(!worker)return Response.json({error:'Recipient suppressed by tenant communications preferences; no message sent'},{status:409});
      await base44.asServiceRole.entities.CommunicationDeliveryAttempt.updateMany({
        id:attempt.id,tenant_id:tenantId,status:'queued',error_code:attempt.error_code
      },{$set:{status:'suppressed',error_code:'recipient_suppressed'}});
      await base44.asServiceRole.entities.CommunicationEvent.create({
        campaign_id:campaign.id,message_id:message.id,recipient_id:recipient.id,
        delivery_attempt_id:attempt.id,tenant_id:tenantId,
        event_type:'suppressed',occurred_at:new Date().toISOString(),
        actor_user_id:attempt.metadata?.outbound_approval?.actor,metadata:{reason:'centre_channel_suppression'}
      });
      return Response.json({error:'Recipient suppressed by tenant communications preferences; no message sent'},{status:409});
    }

  return {campaign,recipient,message,transport};
}
export async function approveOutbound(base44:any,user:any,tenantId:string,clubId:string,attemptId:string,purpose:string){
  const key=workerKey();
  if(key.length<32)return json('Scheduled sending is not configured; no email was approved or sent',503);
  const [attempt]=await lookup(base44.asServiceRole.entities,attemptId,tenantId);
  return await approveLoaded(base44,user,tenantId,clubId,attempt,purpose,key);
}

async function approveLoaded(base44:any,user:any,tenantId:string,clubId:string,attempt:any,purpose:string,key:string,campaign?:any,readShared?:SharedRead,prefetched?:Prefetched){
  const startedAt=Date.now();
  const db=base44.asServiceRole.entities;
  if(!attempt||attempt.channel!=='email'||attempt.status!=='queued')return json('Email not queued or already claimed',409);
  const prepared=await prepare(base44,attempt,tenantId,clubId,false,campaign,readShared,prefetched);
  if(prepared instanceof Response)return prepared;
  if(prepared.campaign.purpose!==purpose)return json('Approval purpose does not match the queued message',409);
  if(approvedCode(attempt.error_code)){
    if(attempt.metadata?.outbound_approval?.club!==clubId)return json('Approval does not match this club',409);
    return Response.json({success:true,status:'approved_for_delivery',deliveryAttemptId:attempt.id}, {status:202});
  }
  if(attempt.error_code)return json('Attempt requires review before approval',409);
  const approval={actor:user.id,club:clubId,at:new Date().toISOString()};
  const proof=await approvalProof(key,signedSnapshot(attempt,prepared,approval));
  const saved=await db.CommunicationDeliveryAttempt.updateMany({id:attempt.id,tenant_id:tenantId,campaign_id:attempt.campaign_id,status:'queued',updated_date:attempt.updated_date,error_code:{$nin:[APPROVED,PRIORITY]}},
    {$set:{error_code:approvalLane(purpose),metadata:{...attempt.metadata,outbound_approval:{...approval,proof}}}});
  if(saved.updated!==1)return json('Approval changed elsewhere; refresh before retrying',409);
  traceOutbound(attempt.id,'approved_queued',startedAt);
  return Response.json({success:true,status:'approved_for_delivery',deliveryAttemptId:attempt.id},{status:202});
}

// Review and approve at most eight explicit existing rows under one confirmation.
// Nothing is sent by this operation. Background preflight is independently rerun.
export async function approveOutboundBatch(base44:any,user:any,tenantId:string,clubId:string,items:any){
  const key=workerKey();
  if(key.length<32)return json('Scheduled sending is not configured; no email was approved or sent',503);
  if(!Array.isArray(items)||items.length<1||items.length>8||items.some(x=>!x||typeof x.id!=='string'||!/^[a-zA-Z0-9_-]{1,120}$/.test(x.id)||typeof x.purpose!=='string'||x.purpose.length<1||x.purpose.length>120)||new Set(items.map(x=>x.id)).size!==items.length)
    return json('Select 1–8 distinct reviewed email attempts with their purpose',400);
  const db=base44.asServiceRole.entities;
  const rows=await db.CommunicationDeliveryAttempt.filter({id:{$in:items.map(x=>x.id)},tenant_id:tenantId,channel:'email'},'-created_date',8);
  const ids=(field:string)=>[...new Set(rows.map((r:any)=>r[field]).filter(Boolean))];
  const [messages,recipients,campaigns]=await Promise.all([
    db.CommunicationMessage.filter({id:{$in:ids('message_id')},tenant_id:tenantId},'-created_date',8),
    db.CommunicationRecipient.filter({id:{$in:ids('recipient_id')},tenant_id:tenantId},'-created_date',8),
    db.CommunicationCampaign.filter({id:{$in:ids('campaign_id')},tenant_id:tenantId,club_id:clubId,source_module:'Tournival'},'-created_date',8),
  ]);
  const indexed=(data:any[])=>new Map(data.map(r=>[r.id,r]));
  const attempts=indexed(rows), m=indexed(messages), r=indexed(recipients), c=indexed(campaigns);
  const shared=makeSharedRead();
  const outcomes=[];
  let rateLimited=false;
  for(const item of items){
    if(rateLimited){outcomes.push({id:item.id,status:'not_processed'});continue;}
    const attempt=attempts.get(item.id);
    const campaign=c.get(attempt?.campaign_id);
    if(!campaign||!attempt){outcomes.push({id:item.id,status:'not_approved'});continue;}
    try{
      const answer=await approveLoaded(base44,user,tenantId,clubId,attempt,item.purpose,key,campaign,shared,{message:m.get(attempt.message_id),recipient:r.get(attempt.recipient_id)});
      outcomes.push({id:item.id,status:answer.status===202?'approved_for_delivery':'not_approved'});
    }catch(error:any){
      rateLimited=transportFailure(error)==='rate_limited_429';
      outcomes.push({id:item.id,status:'check_approval'});
    }
  }
  return Response.json({success:true,outcomes,rateLimited},{status:202});
}

export async function runApprovedOutbound(base44:any,req:Request,body:any){
  const key=workerKey();
  const supplied=req.headers.get('x-tournival-worker-key')||'';
  if(key.length<32||supplied.length!==key.length||!await sameKey(key,supplied))return json('Worker access denied',403);
  const tenantId=String(body.tenantId||'').trim(),clubId=String(body.clubId||'').trim();
  if(!tenantId||!clubId)return json('Explicit tenant and club scope required',400);
  const db=base44.asServiceRole.entities;
  const [club]=await db.Club.filter({id:clubId,tenant_id:tenantId},'-created_date',1);
  if(!club)return json('Club unavailable',404);
  const scoped=await db.CommunicationCampaign.filter({tenant_id:tenantId,club_id:clubId,source_module:'Tournival'},'-created_date',500);
  const known=new Map(scoped.map((c:any)=>[c.id,c]));
  const campaigns=Array.from(known.keys());
  const readShared=makeSharedRead();
  if(!campaigns.length)return Response.json({success:true,outcomes:[]});
  const filter={tenant_id:tenantId,campaign_id:{$in:campaigns},channel:'email',status:'queued'};
  const [priority,bulk]=await Promise.all([
    db.CommunicationDeliveryAttempt.filter({...filter,error_code:PRIORITY},'updated_date',2),
    db.CommunicationDeliveryAttempt.filter({...filter,error_code:APPROVED},'updated_date',2)
  ]);
  // Each tick can start one urgent email first and still reserve one slot
  // for bulk whenever both lanes have work; unused capacity is borrowed.
  const candidates=[priority?.[0],bulk?.[0],priority?.[1],bulk?.[1]].filter(Boolean).slice(0,2);
  const outcomes=[];
  for(const attempt of candidates||[]){
    const startedAt=Date.now();
    const trace=(phase:string,reason?:string)=>traceOutbound(attempt.id,phase,startedAt,reason);
    trace('worker_selected');
    const a=attempt.metadata?.outbound_approval;
    if(!a||a.club!==clubId||!a.actor||!a.proof){
      await db.CommunicationDeliveryAttempt.updateMany({id:attempt.id,tenant_id:tenantId,campaign_id:attempt.campaign_id,status:'queued',error_code:attempt.error_code},{$set:{status:'failed',error_code:'outbound_approval_missing'}});
      continue;
    }
    const where={id:attempt.id,tenant_id:tenantId,campaign_id:attempt.campaign_id,channel:'email'};
    try{
      const data=await prepare(base44,attempt,tenantId,clubId,true,known.get(attempt.campaign_id),readShared);
      if(data instanceof Response){
        // No provider contact. Stop poison rows from starving the queue.
        await db.CommunicationDeliveryAttempt.updateMany({...where,status:'queued',error_code:attempt.error_code},
          {$set:{status:'failed',error_code:'outbound_preflight_rejected'}});
        outcomes.push({id:attempt.id,status:'preflight_rejected'});
        continue;
      }
      const proof=await approvalProof(key,signedSnapshot(attempt,data,a));
      if(a.proof!==proof||(attempt.error_code===PRIORITY&&approvalLane(data.campaign.purpose)!==PRIORITY)){
        await db.CommunicationDeliveryAttempt.updateMany({...where,status:'queued',error_code:attempt.error_code},
          {$set:{status:'failed',error_code:'outbound_approval_changed'}});
        outcomes.push({id:attempt.id,status:'approval_changed'});
        continue;
      }
      const scope={scopeType:'tenant' as const,tenantId,clubId,purpose:data.campaign.purpose};
      const status=await deliverOne({
        correlationId:attempt.id,trace,
        claim:async()=> (await db.CommunicationDeliveryAttempt.updateMany({...where,status:'queued',error_code:attempt.error_code,updated_date:attempt.updated_date},
          {$set:{status:'sending',error_code:'unverified_provider_outcome'}})).updated===1,
        send:async()=>sendWithConfiguredEmailTransport(base44,scope,{
          to:data.recipient.email,subject:data.message.subject,textBody:data.message.plain_text_body,htmlBody:data.message.html_body
        },{signal:AbortSignal.timeout(9000),expectedProvider:data.transport.provider,expectedSender:data.transport.sender_email,expectedGateway:data.transport.gateway_url,expectedReplyTo:data.transport.reply_to,correlationId:attempt.id,onRequest:()=>trace('gateway_request_started')}),
        finalize:async(fields:any)=>{
          const changed=await db.CommunicationDeliveryAttempt.updateMany({...where,status:'sending',error_code:'unverified_provider_outcome'},{$set:fields});
          if(changed.updated!==1)throw Error('Ledger requires reconciliation');
        }
      });
      if(status==='sent'){
        try{await db.CommunicationEvent.create({campaign_id:attempt.campaign_id,message_id:attempt.message_id,recipient_id:attempt.recipient_id,delivery_attempt_id:attempt.id,tenant_id:tenantId,event_type:'sent',occurred_at:new Date().toISOString(),actor_user_id:a.actor,metadata:{approval_at:a.at}});}catch{/* authoritative receipt already recorded; never resend */}
      }
      outcomes.push({id:attempt.id,status});
    }catch(e:any){const reason=transportFailure(e);trace('base44_work_unverified',reason);outcomes.push({id:attempt.id,status:'check_ledger'});if(reason==='rate_limited_429')break;}
  }
  return Response.json({success:true,outcomes});
}
async function sameKey(a:string,b:string){
 const buf=await Promise.all([a,b].map(x=>crypto.subtle.digest('SHA-256',new TextEncoder().encode(x))));
 return new Uint8Array(buf[0]).reduce((acc,v,i)=>acc|(v^new Uint8Array(buf[1])[i]),0)===0;
}
