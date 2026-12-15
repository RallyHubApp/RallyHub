import {approveOutbound,approveOutboundBatch,runApprovedOutbound} from '../base44/functions/communicationsEngine/tournivalOutbound.ts';
const equal=(a:unknown,b:unknown)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error('assertion failed: '+JSON.stringify([a,b]));};
Deno.test('synthetic scheduled function: bounded, scoped, one provider submission even when response is lost', async()=>{
 const key='synthetic-key-123456789012345678901234567890';
 Deno.env.set('TOURNIVAL_OUTBOUND_WORKER_KEY',key);
 Deno.env.set('FIXTURE_GATEWAY_KEY','fixture-transport-key');
 const at='2026-01-01T00:00:00Z', tenant_id='tenant-a', club_id='club-a', source_module='Tournival', purpose='tournival_results';
 const campaign={id:'campaign-a',tenant_id,club_id,source_module,purpose,source_record_id:'event'};
 const row=(id:string)=>({id,tenant_id,campaign_id:campaign.id,message_id:'message-'+id,recipient_id:'recipient-'+id,channel:'email',status:'queued',updated_date:at,metadata:{}});
 const internal:any={
   Club:[{id:club_id,tenant_id},{id:'club-b',tenant_id}],
   CommunicationCampaign:[campaign,{...campaign,id:'other-campaign',club_id:'club-b'}],
   CommunicationDeliveryAttempt:[row('timeout'),row('sent'),row('next'),row('historical'),{...row('other'),campaign_id:'other-campaign'}],
   CommunicationRecipient:['timeout','sent','next'].map(id=>({id:'recipient-'+id,tenant_id,email:id+'@example.invalid',person_id:'person-'+id,source_record_id:'results:reg-'+id,eligibility_status:'eligible'})),
   CommunicationMessage:['timeout','sent','next'].map(id=>({id:'message-'+id,tenant_id,subject:'Synthetic results',plain_text_body:'Fixture body',html_body:'<b>Fixture body</b>'})),
   Tournament:[{id:'event',tenant_id,host_club_id:club_id,format:'Tournival'}],
   TournivalRegistration:['timeout','sent','next'].map(id=>({id:'reg-'+id,tenant_id,tournament_id:'event',registration_status:'confirmed',payment_status:'paid',checked_in_at:at})),
   CommunicationPreference:[],CommunicationSuppression:[],CommunicationEvent:[],
   EmailTransportConfig:[{id:'transport',scope_type:'tenant',tenant_id,club_id,purpose,provider:'google_apps_script',sender_email:'fixture@example.invalid',status:'configured',gateway_url:'https://mail.example.invalid',secret_env_var:'FIXTURE_GATEWAY_KEY'}]
 };
 const match=(r:any,f:any)=>Object.entries(f).every(([k,v]:[string,any])=>v?.$in?v.$in.includes(r[k]):v?.$nin?!v.$nin.includes(r[k]):v?.$ne?r[k]!==v.$ne:r[k]===v);
 const counters:Record<string,number>={};
 const db=Object.fromEntries(Object.entries(internal).map(([name,value])=>{
   const all=value as any[];
   return [name,{
     filter:async(f:any,_order:string,limit:number)=>{counters[name]=(counters[name]||0)+1;return all.filter(r=>match(r,f)).slice(0,limit).map(r=>structuredClone(r));},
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
   if(b.correlationId==='timeout')throw Error('synthetic lost gateway outcome');
   return Response.json({ok:true,state:'accepted',correlationId:b.correlationId});
 };
 const tick=(auth:string,club=club_id)=>runApprovedOutbound(base,new Request('https://rallyhub.example.invalid',{headers:{'x-tournival-worker-key':auth}}),{tenantId:tenant_id,clubId:club});
 try{
   for(const id of ['timeout','sent','next']){
     const response=await approveOutbound(base,user,tenant_id,club_id,id,purpose);
     equal(response.status,202);
     equal((await response.json()).status,'approved_for_delivery');
   }
   const foreign=(await (await approveOutboundBatch(base,user,tenant_id,club_id,[{id:'other',purpose}])).json()).outcomes;
   equal(foreign,[{id:'other',status:'not_approved'}]);
   equal((await approveOutboundBatch(base,user,tenant_id,club_id,Array.from({length:9},(_,i)=>({id:String(i),purpose})))).status,400);
   equal((await approveOutboundBatch(base,user,tenant_id,club_id,[{id:'sent',purpose},{id:'sent',purpose}])).status,400);
   equal((await (await approveOutboundBatch(base,user,tenant_id,club_id,[{id:'sent',purpose}])).json()).outcomes,[{id:'sent',status:'approved_for_delivery'}]);
   equal((await (await approveOutboundBatch(base,user,tenant_id,club_id,[{id:'sent',purpose:'tournival_payment_required'}])).json()).outcomes,[{id:'sent',status:'not_approved'}]);
   equal(sent,[]);
   equal((await tick('wrong')).status,403);
   equal((await (await tick(key,'club-b')).json()).outcomes,[]);
   for(const k of Object.keys(counters))delete counters[k];
   equal((await (await tick(key)).json()).outcomes,[{id:'timeout',status:'unverified_provider_outcome'},{id:'sent',status:'sent'}]);
   equal(counters.Tournament,1);
   equal(counters.TournivalRegistration,3); // one check-in query, one registration per attempt
   equal(counters.CommunicationSuppression,1);
   equal(counters.CommunicationCampaign,1);
   equal((await (await tick(key)).json()).outcomes,[{id:'next',status:'sent'}]);
   equal((await (await tick(key)).json()).outcomes,[]);
   equal(sent,['timeout','sent','next']);
   equal(internal.CommunicationDeliveryAttempt.map((r:any)=>r.status),['sending','sent','sent','queued','queued']);
   equal(internal.CommunicationDeliveryAttempt[1].provider_message_id,'sent');
 }finally{
   globalThis.fetch=previous;
   Deno.env.delete('TOURNIVAL_OUTBOUND_WORKER_KEY');
   Deno.env.delete('FIXTURE_GATEWAY_KEY');
 }
});
