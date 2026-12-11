import {test} from 'node:test';
import assert from 'node:assert/strict';
import {initialiseTournivalResultsTrigger,hasFreshTournivalResultsTrigger,runTournivalResultsNotice} from '../base44/functions/legacyTournamentManager/tournivalResultsBulk.ts';
import {makeTournivalDeliveryKey} from '../base44/functions/legacyTournamentManager/tournivalDelivery.ts';
import {safelyQueueTournivalNotice} from '../base44/functions/legacyTournamentManager/tournivalNoticeBridge.ts';

const tenantId='tenant-test',clubId='club-test',eventId='event-test',origin='https://gateway.invalid';
const t={id:eventId,tenant_id:tenantId,host_club_id:clubId,status:'Completed',format:'Tournival',name:'Synthetic Tournival',tournival_communication_keys:[]};
const same=(row,q)=>Object.entries(q).every(([k,v])=>{
 const rv=row[k];
 if(v&&typeof v==='object'){
  if('$in' in v)return v.$in.includes(rv);
  if('$ne' in v)return Array.isArray(rv)?!rv.includes(v.$ne):rv!==v.$ne;
  throw Error('Unsupported mock query');
 }
 return rv===v;
});
const email=i=>'player'+i+'@tests.invalid';
const key=(i,purpose='tournival_results',recipientId='results:r'+i)=>makeTournivalDeliveryKey({tenantId,eventId,purpose,recipientId,channel:'email'});
const registration=i=>({id:'r'+i,tenant_id:tenantId,club_id:clubId,tournament_id:eventId,full_name:'Player '+i,email:email(i),registration_status:'confirmed',payment_status:'paid',checked_in_at:'present'});
const scope={owner_scope:'tenant',tenant_id:tenantId,club_id:clubId};
const makeTemplate=(purpose,id)=>({id,purpose,status:'approved',...scope,brand_kit_id:'brand',name:'Approved test',
 subject_template:'Results for {{EVENT_NAME}}',html_template:'<h2>Hello {{FIRST_NAME}}</h2><p><a href="{{RESULTS_LINK}}">Results</a></p>',
 plain_text_template:'Hello {{FIRST_NAME}} {{RESULTS_LINK}}'});
const transport={id:'sender',scope_type:'tenant',tenant_id:tenantId,club_id:clubId,status:'configured',purpose:'tournival_results',
 provider:'google_apps_script',gateway_url:origin,secret_env_var:'MOCK_GATEWAY_TOKEN',sender_name:'Approved sender'};
const options={wait:async()=>{}};

function fixture(n,configure=()=>{}){
 let serial=0;
 const completed={status:'Completed',revision:19};
 initialiseTournivalResultsTrigger({status:'Group Complete'},completed,new Date().toISOString());
 const db={
  Tournament:[structuredClone(t)],
  TournivalSession:[{id:'session',tenant_id:tenantId,club_id:clubId,tournament_id:eventId,rehearsal:false,state_json:JSON.stringify(completed)}],
  TournivalRegistration:Array.from({length:n},(_,i)=>registration(i)),
  CommunicationBrandKit:[{id:'brand',status:'active',name:'Approved',...scope}],
  CommunicationTemplate:[makeTemplate('tournival_results','approved-results'),makeTemplate('tournival_registration_received','approved-reg')],
  Club:[{id:clubId,tenant_id:tenantId,name:'Test Club'}],
  CommunicationDeliveryAttempt:[],CommunicationCampaign:[],CommunicationMessage:[],CommunicationRecipient:[],CommunicationEvent:[],
  EmailTransportConfig:[transport],
  CommunicationPreference:[],CommunicationSuppression:[],
  Person:Array.from({length:n},(_,i)=>({id:'person'+i,tenant_id:tenantId,primary_email:email(i)}))
 };
 const reads=[],writes=[],sends=[],warnings=[],hooks={};
 configure(db,hooks);
 const entities=Object.fromEntries(Object.keys(db).map(name=>[name,{
  async filter(q,sort,limit){
   reads.push({name,q});
   await hooks.read?.(name,q);
   if(reads.length>140)throw Object.assign(Error('Rate limit exceeded; Retry after 24s'),{status:429});
   return structuredClone(db[name].filter(row=>same(row,q)).slice(0,limit));
  },
  async create(row){writes.push({name,kind:'create'});const newRow={id:'id'+(++serial),...row};db[name].push(newRow);await hooks.write?.(name,'create',row);return structuredClone(newRow);},
  async update(id,patch){writes.push({name,kind:'update'});const row=db[name].find(r=>r.id===id);if(!row)throw Error('Missing mock row');Object.assign(row,patch);await hooks.write?.(name,'update',patch);return structuredClone(row);},
  async updateMany(q,mutation){
   writes.push({name,kind:'updateMany'});
   const rows=db[name].filter(r=>same(r,q));
   for(const row of rows){
    if(mutation.$set)Object.assign(row,mutation.$set);
    if(mutation.$addToSet)for(const[k,v]of Object.entries(mutation.$addToSet))row[k]=[...new Set([...(row[k]||[]),v])];
   }
   await hooks.write?.(name,'updateMany',q);
   return {updated:rows.length};
  }
 }]));
 return {completed,db,reads,writes,sends,warnings,base:{asServiceRole:{entities}},async run(fn){
  const originalFetch=globalThis.fetch, originalDeno=globalThis.Deno;
  globalThis.Deno={env:{get:n=>{assert.equal(n,'MOCK_GATEWAY_TOKEN');return 'fake test only';}}};
  globalThis.fetch=async (url,init)=>{
   assert.equal(url,origin);
   const payload=JSON.parse(init.body);
   sends.push(payload);
   assert.equal(payload.secret,'fake test only');
   assert.equal(payload.senderName,'Approved sender');
   assert.match(payload.htmlBody,/Results/);
   if(hooks.provider)return hooks.provider(payload);
   return new Response(JSON.stringify({ok:true}),{status:200});
  };
  try{return await fn();}finally{globalThis.fetch=originalFetch;globalThis.Deno=originalDeno;}
 }};
}
const run=m=>runTournivalResultsNotice(m.base,t,19,options);

for(const n of [20,32])test('results for '+n+' guests are scoped, branded and individually accepted under the list budget',async()=>{
 const x=fixture(n); await x.run(async()=>{
  const summary=await run(x);
  assert.equal(summary.status,200);
  assert.equal(summary.body.partial,false);
  assert.equal(summary.body.counts.accepted,n);
  assert.equal(x.sends.length,n);
  assert.equal(new Set(x.sends.map(r=>r.to)).size,n);
  assert.match(x.sends[0].htmlBody,/https:\/\/rallyhub\.ie\/tournival\/live\/event-test/);
  assert.equal(x.db.CommunicationMessage.every(r=>r.template_id==='approved-results'),true);
  assert.equal(x.db.CommunicationCampaign.every(r=>r.brand_kit_id==='brand'),true);
  assert.equal(x.db.CommunicationDeliveryAttempt.every(r=>r.status==='sent'&&r.provider==='google_apps_script'),true);
  const hits=name=>x.reads.filter(r=>r.name===name).length;
  assert.equal(hits('CommunicationTemplate'),1);
  assert.equal(hits('CommunicationBrandKit'),1);
  assert.equal(hits('Club'),1);
  assert.equal(hits('TournivalRegistration'),Math.ceil(n/4)+1);
  assert.equal(hits('CommunicationDeliveryAttempt'),1);
  assert.equal(hits('EmailTransportConfig'),Math.ceil(n/4));
  assert.equal(hits('Person'),Math.ceil(n/4));
  assert.ok(x.reads.length<=100,'list filter calls='+x.reads.length);
  console.log('mock list reads for '+n+': '+x.reads.length);
  x.reads.length=0; const retry=await run(x);
  assert.equal(retry.body.counts.alreadyAccepted,n);
  assert.equal(x.sends.length,n);
 });
});

test('partial prior ledger, missing address, payment/check-in and consent remain separate; bounded 429 read retries',async()=>{
 let readBounced=false;
 const x=fixture(20,(db,h)=>{
  db.CommunicationDeliveryAttempt.push(
   {id:'old-sent',tenant_id:tenantId,channel:'email',idempotency_key:key(0),status:'sent',provider:'google_apps_script'},
   {id:'old-unknown',tenant_id:tenantId,channel:'email',idempotency_key:key(1),status:'sending',provider:'none'},
   {id:'old-queued',tenant_id:tenantId,channel:'email',idempotency_key:key(2),status:'queued',provider:'none',campaign_id:'c',message_id:'m',recipient_id:'r'},
   {id:'old-partial',tenant_id:tenantId,channel:'email',idempotency_key:key(3),status:'queued',provider:'none',campaign_id:'pending'});
  db.Tournament[0].tournival_communication_keys.push(...[0,1,2,3,4].map(i=>key(i)));
  db.TournivalRegistration[5].email='';
  db.TournivalRegistration[6].payment_status='pending';
  db.TournivalRegistration[7].checked_in_at=null;
  db.TournivalRegistration.push({...registration(50),club_id:'different-club'});
  db.CommunicationPreference.push({...scope,person_id:'person8',purpose:'tournival_results',channel:'email',status:'withdrawn'});
  db.CommunicationSuppression.push({...scope,person_id:'person9',channel:'email',active:true});
  h.read=(name,q)=>{if(!readBounced&&name==='CommunicationPreference'&&q.person_id==='person10'){
   readBounced=true;throw Object.assign(Error('Rate limit exceeded; Retry after 1s'),{status:429});
  }};
 });
 await x.run(async()=>{
  const s=await run(x);
  assert.equal(s.status,200);assert.equal(s.body.partial,true);
  assert.deepEqual(s.body.counts,{accepted:10,alreadyAccepted:1,queued:1,review:3,missingEmail:1,ineligible:2,suppressed:2,failed:0,notQueued:0});
  assert.equal(readBounced,true);
  assert.deepEqual(x.sends.map(r=>r.to),Array.from({length:10},(_,i)=>email(i+10)));
 });
});

test('short read retry is bounded and remaining attempts before provider stay safely queued',async()=>{
 let bounced=0;
 const x=fixture(8,(db,h)=>{h.read=(name,q)=>{
  if(name==='CommunicationPreference'&&q.person_id==='person1'){
   bounced++;throw Object.assign(Error('Rate limit; Retry after 1s'),{status:429});
  }
 };});
 await x.run(async()=>{
  const s=await run(x);
  assert.equal(bounced,2);
  assert.equal(s.body.counts.queued,1);assert.equal(s.body.counts.accepted,7);
  assert.equal(x.db.CommunicationDeliveryAttempt.find(a=>a.idempotency_key===key(1)).status,'queued');
  assert.ok(!x.sends.some(m=>m.to===email(1)));
 });
});

test('per-recipient uncertain gateway outcomes and partial writes are never replayed',async()=>{
 const x=fixture(8,(db,h)=>{
  h.provider=p=>p.to===email(0)?new Response('{}',{status:200}):
   p.to===email(1)?Promise.reject(Error('synthetic transport timed out after submit')):
   new Response('{"ok":true}',{status:200});
  h.write=(name,kind,q)=>{if(name==='Tournament'&&kind==='updateMany'&&q.tournival_communication_keys?.$ne===key(2))
   throw Object.assign(Error('Response lost after reservation'),{status:429});
  };
 });
 await x.run(async()=>{
  const first=await run(x);
  assert.equal(first.body.counts.review,3);assert.equal(first.body.counts.accepted,5);
  assert.equal(x.db.CommunicationDeliveryAttempt.filter(a=>a.status==='sending').length,2);
  assert.equal(x.db.CommunicationDeliveryAttempt.some(a=>a.idempotency_key===key(2)),false);
  assert.equal(x.sends.length,7);
  x.reads.length=0;const second=await run(x);
  assert.equal(second.body.counts.review,3);assert.equal(second.body.counts.alreadyAccepted,5);assert.equal(x.sends.length,7);
 });
});

test('confirmed Apps Script daily quota rejection stops dispatch, queues remaining and never retries the provider',async()=>{
 const x=fixture(8,(db,h)=>{h.provider=p=>p.to===email(2)?
  new Response('{"ok":false,"error":"Service invoked too many times for one day: email."}',{status:200}):
  new Response('{"ok":true}',{status:200});
 });
 await x.run(async()=>{
  const s=await run(x);
  assert.equal(s.body.quotaStopped,true);assert.equal(s.body.counts.accepted,2);
  assert.equal(s.body.counts.failed,1);assert.equal(s.body.counts.queued,5);assert.equal(x.sends.length,3);
  assert.equal(x.db.CommunicationDeliveryAttempt.find(a=>a.idempotency_key===key(2)).error_code,'email_daily_quota_exceeded');
  x.reads.length=0;const repeat=await run(x);assert.equal(repeat.body.counts.alreadyAccepted,2);assert.equal(repeat.body.counts.queued,5);assert.equal(x.sends.length,3);
 });
});

test('old, unscoped, rehearsal or forged finalisation cannot send and missing brand is visibly not queued',async()=>{
 const x=fixture(8,(db)=>{db.CommunicationBrandKit[0].status='inactive';});
 await x.run(async()=>{
  const bad=await runTournivalResultsNotice(x.base,t,18,options);assert.equal(bad.status,409);
  const old=await runTournivalResultsNotice(x.base,t,19,{...options,clock:()=>Date.now()+60*60*1000});assert.equal(old.status,409);
  const notClub=await runTournivalResultsNotice(x.base,{...t,host_club_id:'not-club'},19,options);assert.equal(notClub.status,409);
  const s=await run(x);assert.equal(s.body.counts.notQueued,8);assert.equal(s.body.partial,true);
  const forged={status:'In Progress',revision:19,resultsNoticeTrigger:{at:new Date().toISOString(),revision:19}};
  initialiseTournivalResultsTrigger({},forged,new Date().toISOString());
  assert.equal(hasFreshTournivalResultsTrigger({...forged,status:'Completed'},19,Date.now()),false);
  assert.deepEqual(x.sends,[]);assert.deepEqual(x.writes,[{name:'CommunicationEvent',kind:'create'}]);
 });
});

test('single registration still uses the Centre, approved brand and email consent',async()=>{
 const x=fixture(2,(db)=>{db.CommunicationPreference.push({...scope,person_id:'person1',channel:'email',status:'withdrawn',purpose:'tournival_registration_received'});});
 await x.run(async()=>{
  const initial=i=>({tenantId,clubId,eventId,purpose:'tournival_registration_received',sourceRecordId:'r'+i,
   fields:{FIRST_NAME:'Player',EVENT_NAME:'Single registration',RESULTS_LINK:'https://example.invalid/fixture'},recipient:{...registration(i),name:'Player'}});
  const first=await safelyQueueTournivalNotice(x.base,initial(0));assert.equal(first.automaticallySent,true);
  const second=await safelyQueueTournivalNotice(x.base,initial(1));assert.equal(second.automaticallySent,false);
  assert.equal(x.db.CommunicationDeliveryAttempt.find(a=>a.idempotency_key===key(1,'tournival_registration_received','r1')).status,'suppressed');
  assert.equal(x.db.CommunicationMessage.every(r=>r.template_id==='approved-reg'),true);
  assert.equal(x.sends.length,1);
 });
});


test('simultaneous finalisation retries send each recipient at most once',async()=>{
 const x=fixture(20);await x.run(async()=>{
  const results=await Promise.all([run(x),run(x)]);
  assert.ok(results.every(s=>s.status===200));
  assert.equal(results.reduce((n,r)=>n+r.body.counts.accepted,0),20);
  assert.equal(x.sends.length,20);
  assert.equal(new Set(x.sends.map(r=>r.to)).size,20);
  assert.equal(x.db.CommunicationDeliveryAttempt.length,20);
 });
});

test('unexpected duplicate identity is safely queued rather than bypassing consent',async()=>{
 const x=fixture(4,(db)=>db.Person.push({id:'person-other',tenant_id:tenantId,primary_email:email(0)}));
 await x.run(async()=>{
  const s=await run(x);
  assert.equal(s.body.counts.queued,1);assert.equal(s.body.counts.accepted,3);
  assert.ok(!x.sends.some(m=>m.to===email(0)));
 });
});
test('slow bulk work hands unclaimed recipients back with clear durable counts',async()=>{
 let virtual=Date.now()+5;
 const x=fixture(8,(db,h)=>{h.provider=()=>{virtual+=21001;return new Response('{"ok":true}',{status:200});};});
 await x.run(async()=>{
  const s=await runTournivalResultsNotice(x.base,t,19,{...options,clock:()=>virtual});
  assert.equal(s.body.counts.accepted,2);
  assert.equal(s.body.counts.notQueued,6);
  assert.equal(x.sends.length,2);
  assert.equal(x.db.CommunicationDeliveryAttempt.length,2);
  const audit=x.db.CommunicationEvent.find(e=>e.event_type==='tournival_queue_blocked');
  assert.equal(audit.metadata.counts.notQueued,6);
  assert.equal(audit.metadata.eventId,eventId);
 });
});