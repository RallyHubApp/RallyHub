import { communicationsCentreContract, type ApprovedTemplate, type Facts, type Intent, type Principal, type Snapshot } from '../base44/functions/communicationsEngine/communicationsContract.ts';
import {dispatchCentreAttempt} from '../base44/functions/communicationsEngine/centreDispatcher.ts';

const assert=(condition:unknown,message='assertion failed')=>{if(!condition)throw Error(message);};
async function denied(action:()=>Promise<any>,message:string){
 let denied=false;
 try{await action();}catch(e){denied=String(e).includes(message);}
 assert(denied,message);
}
const scope={kind:'tenant',tenantId:'tenant-a',clubId:'club-a'} as const;
const principal={kind:'operator',actorId:'staff',scope} as const;
const intent:Intent={scope,source:{module:'tournival',purpose:'tournival_results',recordId:'event',occurrenceId:'round-1'},channel:'email'};
const facts:Facts={scope,subjectId:'event',canonicalOccurrenceId:'round-1',recipient:{id:'member',channelAddress:'fixture@example.invalid'},
 merge:{FIRST_NAME:'<safe through canonical renderer>'},cta:{RESULTS:'https://tenant.example.invalid/results'},eligible:true,rehearsal:false};
const template:ApprovedTemplate={id:'approved-template',version:'1',brandKitId:'club-kit',brandKitVersion:'1',scope,purpose:intent.source.purpose,channel:'email',
 allowedMergeFields:['FIRST_NAME'],requiredMergeFields:['FIRST_NAME'],allowedCtas:{RESULTS:['https://tenant.example.invalid']},requiredCtas:['RESULTS']};
const render=(t:ApprovedTemplate,f:Facts)=>Promise.resolve({subject:'Results '+t.version,text:String(f.merge.FIRST_NAME),html:'<strong>Canonical branded result</strong>'});
function fixture(){
 let currentFacts=structuredClone(facts),currentTemplate=structuredClone(template),legacy:'clear_new'|'unreviewed'|'uncertain'|'already_accounted_for'='clear_new',source=true;
 const queued=new Map<string,Snapshot>();
 const service=communicationsCentreContract({
  adapters:{tournival:async()=>source?currentFacts:null},
  assertOperatorCanUseScope:async actor=>actor==='staff',
  assertStandingWorkflowApproval:async workflow=>workflow.workflowId==='approved-workflow'&&workflow.verifiedEventId==='verified-event',
  findApprovedTemplate:async i=>({...currentTemplate,purpose:i.source.purpose}),
  renderApproved:render,
  legacyDisposition:async()=>legacy,
  enqueueCentreSnapshot:async snapshot=>{
   if(queued.has(snapshot.idempotencyKey))return {state:'duplicate'};
   queued.set(snapshot.idempotencyKey,snapshot);
   return {state:'queued',attemptId:'test-attempt'};
  }
 });
 return {service,queued,facts:currentFacts,template:currentTemplate,legacy:(x:typeof legacy)=>legacy=x,source:(s:boolean)=>source=s};
}

Deno.test('scoped reviewed snapshot, no raw body or recipient injection, no replay',async()=>{
 const x=fixture();
 const preview=await x.service.preview(intent,principal);
 assert(preview.deliveryPerformed===false&&x.queued.size===0);
 const proof={mode:'reviewed',explicitApproval:true,reviewDigest:preview.reviewDigest} as const;
 await denied(()=>x.service.enqueue({...intent,recipient:'different@example.invalid'} as any,principal,proof),'Invalid communications intent');
 await denied(()=>x.service.enqueue(intent,{...principal,scope:{...scope,clubId:'club-b'}},proof),'scope does not match');
 await denied(()=>x.service.enqueue(intent,{...principal,actorId:'other'},proof),'operator access required');
 await denied(()=>x.service.enqueue(intent,principal,{mode:'standing'}),'Review the current');
 x.template.brandKitVersion='2';
 await denied(()=>x.service.enqueue(intent,principal,proof),'Review the current');
 x.template.brandKitVersion='1';
 x.facts.cta={RESULTS:'https://lookalike.example.invalid/results'};
 await denied(()=>x.service.enqueue(intent,principal,proof),'approved template policy');
 x.facts.cta=structuredClone(facts.cta);
 x.facts.rehearsal=true;
 await denied(()=>x.service.enqueue(intent,principal,proof),'eligibility could not be verified');
 x.facts.rehearsal=false;
 x.legacy('uncertain');
 assert((await x.service.enqueue(intent,principal,proof)).state==='held'&&x.queued.size===0);
 x.legacy('already_accounted_for');
 assert((await x.service.enqueue(intent,principal,proof)).state==='duplicate'&&x.queued.size===0);
 x.legacy('clear_new');
 assert((await x.service.enqueue(intent,principal,proof)).state==='queued'&&x.queued.size===1);
 assert((await x.service.enqueue(intent,principal,proof)).state==='duplicate'&&x.queued.size===1);
});

Deno.test('only pre-authorized verified operational event can queue without a manual review',async()=>{
 const x=fixture();
 const workflow={kind:'workflow',workflowId:'approved-workflow',verifiedEventId:'verified-event',scope} as const satisfies Principal;
 await denied(()=>x.service.enqueue(intent,workflow,{mode:'standing'}),'No approved automatic communication');
 const payment={...intent,source:{...intent.source,purpose:'tournival_payment_confirmed'}};
 await denied(()=>x.service.enqueue(payment,{...workflow,verifiedEventId:'unverified'},{mode:'standing'}),'No approved automatic communication');
 assert((await x.service.enqueue(payment,workflow,{mode:'standing'})).state==='queued');
 await denied(()=>x.service.enqueue({...payment,channel:'whatsapp'},workflow,{mode:'standing'}),'No approved automatic communication');
 await denied(()=>x.service.preview({...intent,source:{...intent.source,module:'interclub'}},principal),'held pending');
});

Deno.test('dispatcher claims once under exact scope; ambiguity never replays',async()=>{
 const x=fixture();const p=await x.service.preview(intent,principal);
 await x.service.enqueue(intent,principal,{mode:'reviewed',explicitApproval:true,reviewDigest:p.reviewDigest});
 const snapshot=[...x.queued.values()][0];
 let claimed=false,calls=0;
 const attempt={id:'attempt',scope,status:'approved' as const,snapshot,senderRouteId:'route',senderRouteVersion:'route-1',senderAccountId:'club-mailbox'};
 const deps={
  loadApprovedAttempt:async()=>attempt,verifyCurrentApprovalAndEligibility:async()=>true,
  resolveVerifiedSender:async()=>({
   route:{id:'route',version:'route-1',accountId:'club-mailbox',purpose:intent.source.purpose,scope,state:'configured',channel:'email',senderEmail:'club@example.invalid',senderClass:'tenant_dedicated',credentialMode:'tenant_gateway'},
   identity:{scope,status:'verified',routeId:'route',routeVersion:'route-1',actualAccountId:'club-mailbox',actualSenderEmail:'club@example.invalid',credentialMode:'tenant_gateway'}
  }),
  claimApprovedAttempt:async()=>{if(claimed)return false;claimed=true;return true;},
  sendWithExactCentreTransport:async()=>{calls++;throw Error('timeout');},
  recordConfirmedAcceptance:async()=>false
 };
 assert(await dispatchCentreAttempt(deps,{attemptId:'attempt',scope:{...scope,clubId:'other'}})==='held');
 assert(await dispatchCentreAttempt(deps,{attemptId:'attempt',scope})==='provider_unverified');
 assert(await dispatchCentreAttempt(deps,{attemptId:'attempt',scope})==='already_claimed');
 assert(calls===1);
});
