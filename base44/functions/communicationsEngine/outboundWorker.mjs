export const APPROVED='outbound_approved_v1';
export function signedSnapshot(attempt,d,approval){
 return [attempt.id,attempt.tenant_id,attempt.campaign_id,attempt.message_id,attempt.recipient_id,approval.actor,approval.club,approval.at,d.campaign.purpose,d.recipient.email,d.message.subject,d.message.plain_text_body,d.message.html_body,d.transport.provider,d.transport.sender_email,d.transport.reply_to,d.transport.gateway_url];
}
export async function approvalProof(secret,snapshot){
 const enc=new TextEncoder();
 const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(JSON.stringify(snapshot)))),b=>b.toString(16).padStart(2,'0')).join('');
}
export async function deliverOne({correlationId,claim,send,finalize}){
 if(!await claim())return 'already_claimed';
 let receipt;
 try{receipt=await send();}
 catch(e){
  if(e?.message==='Service invoked too many times for one day: email.'){
   await finalize({status:'failed',error_code:'email_daily_quota_exceeded'});
   return 'quota_rejected';
  }
  return 'unverified_provider_outcome';
 }
 const payload=receipt?.payload;
 if(!(receipt?.provider==='google_apps_script'&&payload?.ok===true&&payload.state==='accepted'&&payload.correlationId===correlationId&&!!correlationId)&&
    !(receipt?.provider==='gmail_connector'&&typeof payload?.id==='string'&&payload.id))return 'unverified_provider_outcome';
 const fields={status:'sent',provider:receipt.provider,sent_at:new Date().toISOString(),error_code:'',error_message:''};
 fields.provider_message_id=payload.id||payload.correlationId;
 try{await finalize(fields);}catch{return 'provider_accepted_ledger_unverified';}
 return 'sent';
}
