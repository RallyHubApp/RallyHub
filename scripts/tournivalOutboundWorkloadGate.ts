import {approveOutbound,approveOutboundBatch,runApprovedOutbound} from '../base44/functions/communicationsEngine/tournivalOutbound.ts';
const equal=(a:unknown,b:unknown)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error('assertion failed: '+JSON.stringify([a,b]));};
for(const count of [16,200])Deno.test(`${count}-recipient workload resumes safely and measures urgent queue delay`, async()=>{
 const key='synthetic-key-123456789012345678901234567890';
 Deno.env.set('TOURNIVAL_OUTBOUND_WORKER_KEY',key);
 Deno.env.set('FIXTURE_GATEWAY_KEY','fixture-transport-key');
 const at='2026-01-01T00:00:00Z', tenant_id='tenant-a', club_id='club-a', source_module='Tournival', purpose='tournival_results';
 const campaign={id:'campaign-a',tenant_id,club_id,source_module,purpose,source_record_id:'event'};
 const row=(id:string)=>({id,tenant_id,campaign_id:campaign.id,message_id:'message-'+id,recipient_id:'recipient-'+id,channel:'email',status:'queued',updated_date:at,metadata:{}});
 const ids=Array.from({length:count},(_,i)=>'bulk-'+String(i).padStart(3,'0'));
 const purposes={refund:'tournival_refund_confirmed',payment:'tournival_payment_required'};
 const recipient=(id:string,source='results:')=>({id:'recipient-'+id,tenant_id,email:id+'@example.invalid',person_id:'person-'+id,source_record_id:source+'reg-'+id,eligibility_status:'eligible'});
 const message=(id:string)=>({id:'message-'+id,tenant_id,subject:'Synthetic',plain_text_body:'Fixture body',html_body:'<b>Fixture body</b>'});
 const registration=(id:string)=>({id:'reg-'+id,tenant_id,tournament_id:'event',registration_status:'confirmed',payment_status:'paid',checked_in_at:at});
 const internal:any={
   Club:[{id:club_id,tenant_id},{id:'club-b',tenant_id}],
   CommunicationCampaign:[campaign,{...campaign,id:'other-campaign',club_id:'club-b'},
      ...Object.entries(purposes).map(([id,purpose])=>({...campaign,id:'campaign-'+id,purpose}))],
   CommunicationDeliveryAttempt:[...ids.map(row),row('historical'),{...row('other'),campaign_id:'other-campaign'}],
   CommunicationRecipient:ids.map(id=>recipient(id)),
   CommunicationMessage:ids.map(id=>message(id)),
   Tournament:[{id:'event',tenant_id,host_club_id:club_id,format:'Tournival'}],
   TournivalRegistration:ids.map(id=>registration(id)),PaymentRefund:[],PaymentRecord:[],
   CommunicationPreference:[],CommunicationSuppression:[],CommunicationEvent:[],
   EmailTransportConfig:[purpose,...Object.values(purposes)].map(purpose=>({id:'transport-'+purpose,scope_type:'tenant',tenant_id,club_id,purpose,provider:'google_apps_script',sender_email:'fixture@example.invalid',status:'configured',gateway_url:'https://mail.example.invalid',secret_env_var:'FIXTURE_GATEWAY_KEY'}))
 };
 const match=(r:any,f:any)=>Object.entries(f).every(([k,v]:[string,any])=>v?.$in?v.$in.includes(r[k]):v?.$nin?!v.$nin.includes(r[k]):v?.$ne?r[k]!==v.$ne:r[k]===v);
 const counters:Record<string,number>={};
 let cutAtRead=false;
 const db=Object.fromEntries(Object.entries(internal).map(([name,value])=>{
   const all=value as any[];
   return [name,{
     filter:async(f:any,_order:string,limit:number)=>{counters[name]=(counters[name]||0)+1;if(cutAtRead&&name==='CommunicationMessage'){cutAtRead=false;throw Object.assign(Error('limited'),{status:429});}return all.filter(r=>match(r,f)).slice(0,limit).map(r=>structuredClone(r));},
     updateMany:(f:any,data:any)=>{const rows=all.filter(r=>match(r,f));for(const r of rows)Object.assign(r,data.$set);return {updated:rows.length};},
     create:(r:any)=>all.push(r)
   }];
 }));
 const base={asServiceRole:{entities:db}};
 const user={id:'operator'};
 const sent:string[]=[];
 const previous=globalThis.fetch;
 globalThis.fetch=async (url,init)=>{
   equal(String(url),'https://mail.example.invalid');
   const b=JSON.parse(String(init?.body));
   equal(b.secret,'fixture-transport-key');
   sent.push(b.correlationId);
   if(b.correlationId===ids[3])throw Object.assign(Error('synthetic lost gateway outcome'),{status:524});
   if(b.correlationId===ids[9])return Response.json({ok:false,error:'Service invoked too many times for one day: email.',statusCode:500});
   if(b.correlationId===ids[10])return Response.json({ok:false},{status:429});
   return Response.json({ok:true,state:'accepted',correlationId:b.correlationId});
 };
 const tick=(auth:string,club=club_id)=>runApprovedOutbound(base,new Request('https://rallyhub.example.invalid',{headers:{'x-tournival-worker-key':auth}}),{tenantId:tenant_id,clubId:club});
 const savedInfo=console.info;
 console.info=()=>{};
 const reset=()=>{for(const k of Object.keys(counters))delete counters[k];};
 const reads=()=>Object.values(counters).reduce((a,b)=>a+b,0);
 const start=performance.now();
 let overallApprovalReads=0;
 try{
   let maxApprovalReads=0;
   for(let i=0;i<ids.length;i+=8){
     reset();
     const page=ids.slice(i,i+8);
     const response=await approveOutboundBatch(base,user,tenant_id,club_id,page.map(id=>({id,purpose})));
     equal(response.status,202);
     equal((await response.json()).outcomes.map((x:any)=>x.status),page.map(()=> 'approved_for_delivery'));
     maxApprovalReads=Math.max(maxApprovalReads,reads());
     overallApprovalReads+=reads();
   }
   const approvalReads=overallApprovalReads;
   equal(sent,[]);
   reset();
   equal((await (await tick(key,'club-b')).json()).outcomes,[]);
   equal(sent,[]);
   const seen:Record<string,number>={};
   const byTick:number[]=[];
   let attemptsWithOutcomes=0,rejected429=0,restartProbe=0;
   for(let minute=1;minute<=count+4;minute++){
     // Newly approved transactional mail joins behind result emails in current FIFO.
     if(minute===2){
       for(const [id,p] of Object.entries(purposes)){
         const confirmedRefund=id==='refund';
         const prefix=confirmedRefund?'refund:':'payment-required:';
         const checkout='https://checkout.example.invalid/fixture';
         internal.CommunicationDeliveryAttempt.push({...row(id),campaign_id:'campaign-'+id});
         internal.CommunicationMessage.push(message(id));
         internal.CommunicationRecipient.push({...recipient(id,prefix),personalisation:{PAYMENT_LINK:checkout}});
         internal.TournivalRegistration.push({...registration(id),payment_record_id:'payment-'+id,registration_status:confirmedRefund?'confirmed':'pending_payment',payment_status:confirmedRefund?'refunded':'pending'});
         internal.PaymentRefund.push({payment_record_id:'payment-'+id,tenant_id,purpose_id:'reg-'+id,status:'succeeded'});
         internal.PaymentRecord.push({id:'payment-'+id,tenant_id,purpose_id:'reg-'+id,payment_status:'pending',provider_checkout_url:checkout});
         equal((await approveOutbound(base,user,tenant_id,club_id,id,p)).status,202);
       }
       internal.CommunicationPreference.push({owner_scope:'tenant',tenant_id,person_id:'person-'+ids[14],channel:'email',status:'withdrawn'});
     }
     reset();
     if(minute===3)cutAtRead=true;
     const before=sent.length;
     const outcomes=(await (await tick(key)).json()).outcomes;
     byTick.push(reads());
     if(minute===3){equal(outcomes.length,1);equal(outcomes[0].status,'check_ledger');equal(sent.length,before);rejected429++;}
     for(const id of sent.slice(before))seen[id]=minute;
     attemptsWithOutcomes+=outcomes.length;
     if(!outcomes.length){restartProbe=minute;break;}
   }
   equal(rejected429,1);
   equal(new Set(sent).size,sent.length);
   equal(internal.CommunicationDeliveryAttempt.find((r:any)=>r.id===ids[3]).status,'sending');
   equal(internal.CommunicationDeliveryAttempt.find((r:any)=>r.id===ids[9]).error_code,'email_daily_quota_exceeded');
   equal(internal.CommunicationDeliveryAttempt.find((r:any)=>r.id===ids[10]).status,'sending');
   equal(internal.CommunicationDeliveryAttempt.find((r:any)=>r.id==='historical').status,'queued');
   equal(internal.CommunicationDeliveryAttempt.find((r:any)=>r.id==='other').status,'queued');
   equal(internal.CommunicationDeliveryAttempt.find((r:any)=>r.id===ids[14]).status,'suppressed');
   equal(Boolean(seen[ids[14]]),false);
   equal(seen.refund,2);
   equal(seen.payment,4);
   equal(sent.length,count+1);
   equal(internal.CommunicationDeliveryAttempt.filter((r:any)=>r.status==='sent').length,count-2);
   equal(attemptsWithOutcomes,count+3);
   equal(restartProbe,count/2+3); // added urgent pair and one pre-claim 429, then empty tick
   const maxPerTick=Math.max(...byTick);
   console.log(JSON.stringify({fixture:count,approvalReads,maxApprovalReads,providerAttempts:sent.length,confirmed:count-2,uncertain:2,quotaRejected:1,suppressed:1,workerReads:byTick.reduce((a,b)=>a+b,0),maxPerTick,refundTick:seen.refund,paymentTick:seen.payment,emptyTick:restartProbe,elapsedMs:Math.round(performance.now()-start)}));
 }finally{
   console.info=savedInfo;
   globalThis.fetch=previous;
   Deno.env.delete('TOURNIVAL_OUTBOUND_WORKER_KEY');
   Deno.env.delete('FIXTURE_GATEWAY_KEY');
 }
});
