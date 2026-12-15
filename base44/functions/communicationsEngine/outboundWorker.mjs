export const APPROVED='outbound_approved_v1';
export function signedSnapshot(attempt,d,approval){
 return [attempt.id,attempt.tenant_id,attempt.campaign_id,attempt.message_id,attempt.recipient_id,approval.actor,approval.club,approval.at,d.campaign.purpose,d.recipient.email,d.message.subject,d.message.plain_text_body,d.message.html_body,d.transport.provider,d.transport.sender_email,d.transport.reply_to,d.transport.gateway_url];
}
export async function approvalProof(secret,snapshot){
 const enc=new TextEncoder();
 const key=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(JSON.stringify(snapshot)))),b=>b.toString(16).padStart(2,'0')).join('');
}
export function traceOutbound(correlationId,phase,startedAt,reason){
 if(!/^[a-zA-Z0-9_-]{1,120}$/.test(correlationId||''))return;
 console.info(JSON.stringify({event:'tournival_outbound',correlationId,phase,elapsedMs:Math.max(0,Date.now()-startedAt),...(reason?{reason}:{})}));
}
export function transportFailure(error){
 const status=Number(error?.status||error?.response?.status);
 if(status===429)return 'rate_limited_429';
 if([408,504,524].includes(status)||['AbortError','TimeoutError'].includes(error?.name))return 'timeout';
 if(error?.message==='Service invoked too many times for one day: email.')return 'daily_quota_rejected';
 return 'unknown';
}
export async function deliverOne({correlationId,claim,send,finalize,trace=(_phase,_reason)=>{}}){
 if(!await claim()){trace('claim_skipped');return 'already_claimed';}
 trace('claimed');
 let receipt;
 try{receipt=await send();}
 catch(e){
  const reason=transportFailure(e);
  trace('gateway_response_unverified',reason);
  if(reason==='daily_quota_rejected'){
   await finalize({status:'failed',error_code:'email_daily_quota_exceeded'});
   return 'quota_rejected';
  }
  return 'unverified_provider_outcome';
 }
 const payload=receipt?.payload;
 if(!(receipt?.provider==='google_apps_script'&&payload?.ok===true&&payload.state==='accepted'&&payload.correlationId===correlationId&&!!correlationId)&&
    !(receipt?.provider==='gmail_connector'&&typeof payload?.id==='string'&&payload.id)){trace('receipt_invalid');return 'unverified_provider_outcome';}
 trace('gateway_acceptance_confirmed');
 const fields={status:'sent',provider:receipt.provider,sent_at:new Date().toISOString(),error_code:'',error_message:''};
 fields.provider_message_id=payload.id||payload.correlationId;
 try{await finalize(fields);}catch{trace('base44_receipt_unverified');return 'provider_accepted_ledger_unverified';}
 trace('base44_receipt_committed');
 return 'sent';
}
