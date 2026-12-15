import {dryRunStandardEventConfirmation,standardEventConfirmationRoute} from '../base44/functions/communicationsEngine/standardEventConfirmationPilot.ts';
const equal=(a:unknown,b:unknown)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error('assertion failed '+JSON.stringify([a,b]));};
const assert=(flag:unknown)=>{if(!flag)throw Error('assertion failed');};
const scope={kind:'tenant',tenantId:'qa_tenant',clubId:'qa_club'} as const;
const when='2026-12-15T13:00:00Z';
const purpose='event_booking_confirmed';
const amount=21;
function synthetic({free=false,taster=false}={}){
 const tenant_id=scope.tenantId,club_id=scope.clubId;
 const draft={owner_scope:'tenant',tenant_id,club_id,purpose};
 const t:any={id:'qa_transition',tenantId:tenant_id,clubId:club_id,registrationId:'qa_booking',kind:free?'free_confirmation':'verified_sumup_payment',
    from:free?'approval_processing':'approved_payment_hold',to:'confirmed',occurredAt:when,businessVersion:free?'free-confirmation:qa_booking':'payment:qa_payment'};
 const rows:any={
  EventRegistration:[{tenant_id,club_id,id:'qa_booking',event_id:'qa_event',full_name:'Fiona <Player>',email:'FIONA@example.invalid',
    registration_status:'confirmed',payment_status:free?'not_required':'paid',payment_record_id:free?null:'qa_payment',confirmed_at:when}],
  Tournament:[{tenant_id,host_club_id:club_id,id:'qa_event',name:taster?'Taster Session':'Community Night',format:'event',event_registration_mode:'rallyhub',
    start_date:'2026-12-15',event_start_time:'20:00',event_end_time:'21:30',event_fee_amount:free?0:amount,event_currency:'EUR',
    event_map_url:'https://venue.example.invalid/hall',location:'Village Hall',event_booking_policy:{confirmation_cc:'host@example.invalid'}}],
  PaymentRecord:free?[]:[{tenant_id,club_id,id:'qa_payment',provider:'sumup',provider_transaction_id:'qa_transaction',
    purpose_type:'event',payment_type:'event_registration',purpose_id:'qa_booking',payment_status:'paid',currency:'EUR',amount}],
  Club:[{tenant_id,id:club_id,name:'QA Club'}],
  CommunicationBrandKit:[{...draft,id:'qa_kit',version:'1.0',name:'QA brand',status:'active',colours:{primary:'#123abc'}}],
  CommunicationTemplate:[{...draft,id:'qa_template',name:'Event confirmation',status:'approved',version:'7',brand_kit_id:'qa_kit',
    approved_by_user_id:'qa_approver',approved_at:when,subject_template:'Confirmed for {{EVENT_NAME}}',plain_text_template:'Hello {{FIRST_NAME}} {{VENUE_MAP_URL}}',
    html_template:'<p>Hello {{FIRST_NAME}}. Welcome to {{EVENT_NAME}}.</p><a href="{{VENUE_MAP_URL}}">Directions</a>'}],
  CommunicationDeliveryAttempt:[],CommunicationCampaign:[],CommunicationMessage:[],CommunicationRecipient:[],CommunicationEvent:[]
 };
 let failCreate:string|null=null,legacy:'clear_new'|'unreviewed'|'uncertain'|'already_accounted_for'='clear_new';
 const matches=(row:any,pred:any)=>Object.entries(pred).every(([k,v]:[string,any])=>v?.$ne!==undefined?!row[k]?.includes(v.$ne):row[k]===v);
 const db=Object.fromEntries(Object.entries(rows).map(([name,value])=>{
  const list=value as any[];
  return [name,{
   filter:async(q:any,_sort:string,limit:number)=>list.filter(r=>matches(r,q)).slice(0,limit).map(r=>structuredClone(r)),
   updateMany:async(q:any,mutation:any)=>{
    assert(name==='Tournament');
    const matched=list.filter(r=>matches(r,q));
    for(const row of matched)for(const [field,v] of Object.entries(mutation.$addToSet)){
     row[field]=[...new Set([...(row[field]||[]),v])];
    }
    return {updated:matched.length};
   },
   create:async(value:any)=>{
    if(name===failCreate)throw Error('synthetic partial failure');
    const record={id:'qa_'+name+'-'+list.length,...structuredClone(value)};list.push(record);return record;
   }
  }];
 }));
 const deps={db,readSyntheticTransition:async(id:string)=>id===t.id?structuredClone(t):null,
   lookupLegacyDisposition:async()=>legacy,venueOrigins:['https://venue.example.invalid']};
 return {t,rows,run:()=>dryRunStandardEventConfirmation(deps,scope,t.id),legacy:(l:typeof legacy)=>legacy=l,fail:(p:string)=>failCreate=p};
}
async function deny(f:()=>Promise<any>,expected:string){
 let rejected=false;try{await f()}catch(e){rejected=String(e).toLowerCase().includes(expected.toLowerCase());}
 assert(rejected);
}
Deno.test('live route remains exclusively legacy; paid and free project one branded participant each',async()=>{
 equal(standardEventConfirmationRoute(),{liveRoute:'legacy_only',parkInCentre:false,shadowWrite:false,transportEnabled:false});
 const previous=globalThis.fetch;
 globalThis.fetch=async()=>{throw Error('dry run attempted network')};
 try{
  for(const free of [false,true]){
   const f=synthetic({free});
   const projected=await f.run();
   equal(projected.state,'queued');equal(projected.delivered,false);equal(projected.dryRun,true);
   const attempts=f.rows.CommunicationDeliveryAttempt;
   equal(attempts.length,1);equal(attempts[0].error_code,'standard_event_synthetic_hold');
   equal(f.rows.CommunicationCampaign.length,1);equal(f.rows.CommunicationEvent.length,1);
   equal(f.rows.CommunicationRecipient.map((r:any)=>r.email),['fiona@example.invalid']);
   assert(!JSON.stringify(f.rows.CommunicationRecipient).includes('host@example.invalid'));
   const m=f.rows.CommunicationMessage[0];
   assert(m.html_body.includes('QA Club')&&m.html_body.includes('#123abc')&&m.html_body.includes('https://venue.example.invalid/hall'));
   equal(m.metadata.template_version,'7');equal(m.metadata.brand_kit_version,'1.0');
   equal((await f.run()).state,'duplicate');
  }
 }finally{globalThis.fetch=previous;}
});
Deno.test('confirmation proof, trusted payment, scope, CTA and approvals cannot be substituted',async()=>{
 for(const [mutate,msg] of [
  [(f:any)=>f.t.from='approval_processing','eligibility'],
  [(f:any)=>f.t.occurredAt='2026-12-15T13:00:03Z','eligibility'],
  [(f:any)=>f.t.clubId='qa_other','Verified confirmation transition'],
  [(f:any)=>f.rows.PaymentRecord[0].payment_status='pending','Booking payment cannot be verified'],
  [(f:any)=>f.rows.CommunicationTemplate[0].status='draft','approved scoped template'],
  [(f:any)=>f.rows.CommunicationBrandKit[0].club_id='qa_other','approved scoped template'],
  [(f:any)=>f.rows.Tournament[0].event_map_url='https://lookalike.example.invalid','approved template policy']
 ] as const){
  const f=synthetic();mutate(f);await deny(f.run,msg);
  equal(f.rows.CommunicationDeliveryAttempt.length,0);
 }
 const t=synthetic({taster:true});await deny(t.run,'eligibility');
});
Deno.test('legacy uncertainty, concurrent replay and lost ledger write never reserve another outbox',async()=>{
 const x=synthetic();x.legacy('uncertain');equal((await x.run()).state,'held');equal(x.rows.CommunicationCampaign.length,0);
 x.legacy('already_accounted_for');equal((await x.run()).state,'duplicate');equal(x.rows.CommunicationCampaign.length,0);
 x.legacy('clear_new');
 const concurrent=await Promise.all([x.run(),x.run()]);
 equal(concurrent.filter(x=>x.state==='queued').length,1);equal(x.rows.CommunicationDeliveryAttempt.length,1);
 const y=synthetic();y.fail('CommunicationDeliveryAttempt');
 equal((await y.run()).state,'held');equal((await y.run()).state,'held');
 equal(y.rows.Tournament[0].tournival_communication_keys.length,1);
 equal(y.rows.CommunicationCampaign.length,1);equal(y.rows.CommunicationDeliveryAttempt.length,0);
});
