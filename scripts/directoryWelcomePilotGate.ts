import {directoryWelcomeCutover,directoryWelcomeDryRun} from '../base44/functions/communicationsEngine/directoryWelcomePilot.ts';
import type {Snapshot} from '../base44/functions/communicationsEngine/communicationsContract.ts';
const equal=(a:unknown,b:unknown)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error('assertion failed '+JSON.stringify([a,b]));};
const assert=(flag:unknown)=>{if(!flag)throw Error('assertion failed');};
const id='qa_directory_listing',occurrence='qa_directory_approved_01';
const approveDate='2026-12-15T12:00:00Z';
const manageUrl='https://rallyhub.ie/directory/qa_directory_listing';
const mailbox='rallyhub@example.invalid';
const draft={owner_scope:'platform',channel:'email',purpose:'directory_welcome'};
function fixture(){
 const legacy:any='clear_new';
 const data={
  source:{...draft,module:'directory',source_id:id,occurrence_id:occurrence,state:'access_approved',verifiedAccessTransition:true},
  audience:{...draft,source_id:id,occurrence_id:occurrence,recipient_id:'qa_directory_recipient',email:'qa_dir@example.invalid',eligible:true,expected_cta_url:manageUrl},
  template:{...draft,id:'qa_directory_copy',version:'9',status:'approved',brand_kit_id:'qa_rallyhub_brand',approved_by_user_id:'qa_owner',approved_at:approveDate,
    subject_template:'Welcome to {{listing.name}}',plain_text_template:'Hi {{recipient.first_name}}. Manage {{listing.name}}: {{links.manage_listing}}'},
  brand:{owner_scope:'platform',id:'qa_rallyhub_brand',status:'active',version:'1.0'},
  transport:{owner_scope:'platform',id:'qa_platform_transport',version:'7',account_id:'qa_sender_account',purpose:'directory',
   provider:'gmail_connector',status:'configured',sender_email:mailbox,verified_account:mailbox},
  cta:{resolved:true,url:manageUrl},
  identity:{scope:{kind:'platform'},status:'verified',credentialMode:'platform_shared_gmail',routeId:'qa_platform_transport',
    routeVersion:'7',actualAccountId:'qa_sender_account',actualSenderEmail:mailbox},
  expectedPlatformMailbox:mailbox,organizationName:'QA listing',recipientFirstName:'Sam <script>',legacyState:legacy
 };
 const shared=new Map<string,{snapshot:Snapshot;binding:any;actorId:string}>();
 const p=directoryWelcomeDryRun({readSyntheticAccessApproval:async()=>structuredClone(data),
  reserveSyntheticSnapshot:async(snapshot,binding,actorId)=>{
   if(shared.has(snapshot.idempotencyKey))return {state:'duplicate'};
   shared.set(snapshot.idempotencyKey,{snapshot,binding,actorId});
   return {state:'queued',attemptId:'qa_directory_held_attempt'};
  }
 });
 return {p,data,shared,preview:()=>p.preview(id,occurrence),enqueue:(token:string,yes=true)=>p.enqueue(id,occurrence,token,yes)};
}
async function deny(f:()=>Promise<any>,expected:string){
 let rejected=false;try{await f()}catch(e){rejected=String(e).toLowerCase().includes(expected.toLowerCase());}
 assert(rejected);
}
Deno.test('Directory welcome approved platform copy and sender project one scoped recipient without delivery',async()=>{
 equal(directoryWelcomeCutover,{liveRoute:'legacy_only',parkInCentre:false,shadowWrite:false,transportEnabled:false});
 const f=fixture();
 const p=await f.preview();equal(p.deliveryPerformed,false);equal(f.shared.size,0);
 assert(p.rendered.html.includes('Sam &lt;script&gt;'));
 assert(p.rendered.html.includes(manageUrl)&&p.rendered.html.includes('RallyHub Directory'));
 assert(!p.reviewDigest.includes(mailbox)&&!p.reviewDigest.includes('qa_sender_account'));
 await deny(()=>f.enqueue(p.reviewDigest,false),'Review current');
 const result=await f.enqueue(p.reviewDigest);
 equal(result.delivered,false);equal(result.liveRoute,'legacy_only');equal(f.shared.size,1);
 const [queued]=f.shared.values();
 equal(queued.snapshot.scope,{kind:'platform'});
 equal(queued.snapshot.destination,'qa_dir@example.invalid');
 equal(queued.binding,{routeId:'qa_platform_transport',routeVersion:'7',accountId:'qa_sender_account'});
 equal((await f.enqueue(p.reviewDigest)).state,'duplicate');
});
Deno.test('Directory rejects drafts, placeholders, substituted CTA, unverified or club identity',async()=>{
 for(const [mutate,msg] of [
  [(f:any)=>f.data.template.status='draft','approved platform template'],
  [(f:any)=>f.data.template.approved_by_user_id='','approved Directory copy'],
  [(f:any)=>f.data.template.club_id='','synthetic platform access approval'],
  [(f:any)=>f.data.cta.url='https://rallyhub.ie/directory/different','trusted source-bound'],
  [(f:any)=>f.data.transport.verified_account='club@example.invalid','verified RallyHub platform Gmail'],
  [(f:any)=>f.data.identity.actualSenderEmail='club@example.invalid','verified exact platform sender'],
  [(f:any)=>f.data.identity.scope={kind:'tenant',tenantId:'qa_tenant',clubId:'qa_club'},'verified exact platform sender'],
  [(f:any)=>f.data.source.verifiedAccessTransition=false,'synthetic platform access approval']
 ] as const){
  const f=fixture();mutate(f);await deny(f.preview,msg);equal(f.shared.size,0);
 }
});
Deno.test('Directory blocks historical replay and stale sender approval and reserves one occurrence under concurrency',async()=>{
 const f=fixture();
 const review=await f.preview();
 f.data.legacyState='uncertain';
 equal((await f.enqueue(review.reviewDigest)).state,'held');
 f.data.legacyState='already_accounted_for';
 equal((await f.enqueue(review.reviewDigest)).state,'duplicate');
 equal(f.shared.size,0);
 f.data.legacyState='clear_new';
 f.data.transport.version='8';f.data.identity.routeVersion='8';
 await deny(()=>f.enqueue(review.reviewDigest),'Review current');
 const current=await f.preview();
 const settled=await Promise.all([f.enqueue(current.reviewDigest),f.enqueue(current.reviewDigest)]);
 equal(settled.filter(x=>x.state==='queued').length,1);equal(f.shared.size,1);
});
