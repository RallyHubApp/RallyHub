import {communicationsCentreContract,isStrictCommsScope,type Snapshot,type Intent,type Facts,type ApprovedTemplate} from '../base44/functions/communicationsEngine/communicationsContract.ts';
import {verifyCentreSender} from '../base44/functions/communicationsEngine/centreSenderPolicy.ts';
import {dispatchCentreAttempt} from '../base44/functions/communicationsEngine/centreDispatcher.ts';
const assert=(flag:unknown,msg='assertion failed')=>{if(!flag)throw Error(msg);};
const platform={kind:'platform'} as const;
const tenant={kind:'tenant',tenantId:'tenant',clubId:'club'} as const;
const intent:Intent={scope:platform,source:{module:'directory',purpose:'directory_listing_confirmed',recordId:'qa_listing',occurrenceId:'qa_occurrence'},channel:'email'};
const principal={kind:'operator',actorId:'staff',scope:platform} as const;
const facts:Facts={scope:platform,canonicalOccurrenceId:'qa_occurrence',subjectId:'qa_listing',recipient:{id:'qa_contact',channelAddress:'recipient@example.invalid'},
 merge:{FIRST_NAME:'Test'},cta:{LISTING:'https://directory.example.invalid/listing'},eligible:true,rehearsal:false};
const template:ApprovedTemplate={id:'platform-directory-template',version:'1',brandKitId:'rallyhub-platform',brandKitVersion:'1',scope:platform,
 purpose:intent.source.purpose,channel:'email',allowedMergeFields:['FIRST_NAME'],requiredMergeFields:['FIRST_NAME'],
 allowedCtas:{LISTING:['https://directory.example.invalid']},requiredCtas:['LISTING']};
Deno.test('RallyHub platform Directory requires exact verified route, sender identity and a placeholder-free scope',async()=>{
 assert(!isStrictCommsScope({kind:'platform',clubId:''}));
 assert(!isStrictCommsScope(Object.create({kind:'platform'})));
 let saved:Snapshot|undefined;
 const central=communicationsCentreContract({
  adapters:{directory:async()=>facts},
  assertOperatorCanUseScope:async(_actor,i)=>i.scope.kind==='platform',
  assertStandingWorkflowApproval:async()=>false,
  findApprovedTemplate:async()=>template,
  renderApproved:async()=>({subject:'QA listing',text:'Approved test listing',html:'<strong>RallyHub QA listing</strong>'}),
  legacyDisposition:async()=> 'clear_new',
  enqueueCentreSnapshot:async snapshot=>{saved=snapshot;return {state:'queued'};}
 });
 const reviewed=await central.preview(intent,principal);
 let rejected=false;try{await central.preview(intent,{...principal,scope:{...platform,clubId:'placeholder'}} as any)}catch{rejected=true;}
 assert(rejected);
 await central.enqueue(intent,principal,{mode:'reviewed',explicitApproval:true,reviewDigest:reviewed.reviewDigest});
 assert(!!saved);
 const attempt={id:'dir-attempt',scope:platform,status:'approved' as const,snapshot:saved!,senderRouteId:'hub-route',senderRouteVersion:'hub-v1',senderAccountId:'hub-account'};
 const route={id:'hub-route',version:'hub-v1',accountId:'hub-account',purpose:intent.source.purpose,scope:platform,state:'configured',
  channel:'email',senderEmail:'rallyhub@example.invalid',senderClass:'rallyhub_platform',credentialMode:'platform_shared_gmail'};
 const proof={scope:platform,status:'verified',routeId:'hub-route',routeVersion:'hub-v1',actualAccountId:'hub-account',
  actualSenderEmail:'rallyhub@example.invalid',credentialMode:'platform_shared_gmail'};
 let resolution={route:route as any,identity:proof as any}, claims=0,sends=0;
 const deps={
  loadApprovedAttempt:async()=>attempt,verifyCurrentApprovalAndEligibility:async()=>true,resolveVerifiedSender:async()=>resolution,
  claimApprovedAttempt:async()=>{claims++;return true;},recordConfirmedAcceptance:async()=>true,
  sendWithExactCentreTransport:async(_a:any,r:any)=>{assert(r.senderEmail==='rallyhub@example.invalid');sends++;return {state:'accepted' as const,correlationId:'dir-attempt',providerReceiptId:'qa-provider'};}
 };
 const request={attemptId:'dir-attempt',scope:platform};
 for(const [r,p] of [
   [{...route,scope:tenant},proof],
   [{...route,scope:{...platform,tenantId:''}},proof],
   [{...route,clubId:''},proof],
   [{...route,senderClass:'tenant_dedicated',credentialMode:'tenant_byo_gmail'},proof],
   [{...route,id:'different-route'},{...proof,routeId:'different-route'}],
   [{...route,accountId:'wrong-account'},{...proof,actualAccountId:'wrong-account'}],
   [route,{...proof,actualSenderEmail:'club@example.invalid'}],
   [route,{...proof,status:'unverified'}],
 ]){resolution={route:r,identity:p};assert(await dispatchCentreAttempt(deps,request)==='held');}
 assert(claims===0&&sends===0);
 resolution={route,identity:proof};
 assert(await dispatchCentreAttempt(deps,request)==='accepted');
 assert(claims===1&&sends===1);
 assert(verifyCentreSender({scope:tenant,purpose:intent.source.purpose,expectedRouteId:'hub-route',expectedVersion:'hub-v1',
   expectedAccountId:'hub-account',route:{...route,scope:tenant},identity:{...proof,scope:tenant}})===null);
});
