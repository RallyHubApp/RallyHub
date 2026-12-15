/** Server-only contracts for module handoffs to Communications Centre.
 * Adapters expose facts from authoritative records. They never render or send.
 * Canonical persistence still uses CommunicationCampaign/Message/Recipient/
 * DeliveryAttempt/Event. A module remains held until its adapter is installed.
 */
export const modules=['tournival','king_of_the_court','interclub','events','member','booking','waiting_list','payments','directory','trial','club_challenge','guest'] as const;
export type Module=typeof modules[number];
export type Scope={kind:'tenant';tenantId:string;clubId:string}|{kind:'platform'};
export type Channel='email'|'whatsapp';
export type Source={module:Module;purpose:string;recordId:string;occurrenceId:string};
export type Intent={scope:Scope;source:Source;channel:Channel};
export type Principal=
 | {kind:'operator';actorId:string;scope:Scope}
 | {kind:'workflow';workflowId:string;verifiedEventId:string;scope:Scope};
type Value=string|number|boolean|null;
export type Facts={scope:Scope;subjectId:string;canonicalOccurrenceId:string;recipient:{id:string;channelAddress:string};
 merge:Readonly<Record<string,Value>>;cta:Readonly<Record<string,string>>;eligible:boolean;rehearsal:boolean};
export type FactsAdapter=(intent:Intent,principal:Principal)=>Promise<Facts|null>;
export type ApprovedTemplate={id:string;version:string;brandKitId:string;brandKitVersion:string;scope:Scope;purpose:string;channel:Channel;
 allowedMergeFields:readonly string[];requiredMergeFields:readonly string[];allowedCtas:Readonly<Record<string,readonly string[]>>;requiredCtas:readonly string[]};
export type Snapshot={scope:Scope;source:Source;channel:Channel;recipientId:string;destination:string;facts:Facts;template:ApprovedTemplate;
 rendered:{subject:string;text:string;html:string};idempotencyKey:string};
export type Proof={mode:'reviewed';explicitApproval:true;reviewDigest:string}|{mode:'standing'};
export type QueueResult={state:'queued'|'duplicate'|'held';attemptId?:string};
type LegacyDisposition='clear_new'|'already_accounted_for'|'uncertain'|'unreviewed';
type Dependencies={
 adapters:Readonly<Partial<Record<Module,FactsAdapter>>>;
 findApprovedTemplate:(intent:Intent)=>Promise<ApprovedTemplate|null>;
 renderApproved:(template:ApprovedTemplate,facts:Facts)=>Promise<Snapshot['rendered']>;
 assertOperatorCanUseScope:(actorId:string,intent:Intent)=>Promise<boolean>;
 assertStandingWorkflowApproval:(principal:Extract<Principal,{kind:'workflow'}>,intent:Intent)=>Promise<boolean>;
 legacyDisposition:(snapshot:Snapshot)=>Promise<LegacyDisposition>;
 enqueueCentreSnapshot:(snapshot:Snapshot,approval:{mode:'reviewed'|'standing';actorId:string})=>Promise<QueueResult>;
};
const trustedAuto:Readonly<Partial<Record<Module,readonly string[]>>> = {
 tournival:['tournival_registration_received','tournival_waitlist_added','tournival_waitlist_promoted','tournival_payment_required','tournival_payment_confirmed','tournival_refund_confirmed'],
 // These are candidate bindings, not activated workflows. The verified event
 // gate and a deployed source facts adapter are also mandatory.
 events:['event_booking_confirmed'], member:['membership_paid_welcome'], payments:['payment_confirmed','refund_confirmed'], booking:['booking_confirmed','booking_cancelled'],
};
const canonical=(s:Scope)=>s.kind==='platform'?['platform']:['tenant',s.tenantId,s.clubId];
const validId=(x:unknown):x is string=>typeof x==='string'&&/^[a-zA-Z0-9._:-]{1,160}$/.test(x);
const noExtra=(value:any,allowed:string[])=>!!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(k=>allowed.includes(k));
export const isStrictCommsScope=(s:any):s is Scope=>!!s&&Object.hasOwn(s,'kind')&&(
 (s.kind==='platform'&&noExtra(s,['kind']))||
 (s.kind==='tenant'&&noExtra(s,['kind','tenantId','clubId'])&&Object.hasOwn(s,'tenantId')&&Object.hasOwn(s,'clubId')&&validId(s.tenantId)&&validId(s.clubId))
);
export const sameCommsScope=(a:unknown,b:unknown)=>isStrictCommsScope(a)&&isStrictCommsScope(b)&&JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const sameScope=sameCommsScope;
function assertIntent(value:Intent){
 if(!noExtra(value,['scope','source','channel'])||
    !noExtra(value.source,['module','purpose','recordId','occurrenceId'])||
    !modules.includes(value.source.module)||!validId(value.source.purpose)||!validId(value.source.recordId)||!validId(value.source.occurrenceId)||
    !['email','whatsapp'].includes(value.channel))throw Error('Invalid communications intent: source, scope and channel only');
 if(!isStrictCommsScope(value.scope))throw Error('Explicit communications scope required');
}
function assertApprovedFacts(f:Facts,t:ApprovedTemplate,channel:Channel){
 if(!validId(f.subjectId)||!validId(f.recipient.id)||typeof f.recipient.channelAddress!=='string')throw Error('Authoritative recipient required');
 if(channel==='email'&&!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(f.recipient.channelAddress))throw Error('Invalid approved email destination');
 if(channel==='whatsapp'&&!/^\+[1-9][0-9]{6,14}$/.test(f.recipient.channelAddress))throw Error('Invalid manual handoff destination');
 if(Object.keys(f.merge).some(k=>!t.allowedMergeFields.includes(k))||t.requiredMergeFields.some(k=>!Object.hasOwn(f.merge,k)||f.merge[k]==null||f.merge[k]===''))
   throw Error('Unapproved or missing merge fields');
 if(Object.values(f.merge).some(v=>v!=null&&!['string','number','boolean'].includes(typeof v)))throw Error('Merge facts must be plain values');
 if(t.requiredCtas.some(k=>!Object.hasOwn(f.cta,k)))throw Error('Required call to action unavailable');
 for(const [k,v] of Object.entries(f.cta)){
  const url=new URL(v);
  if(!Object.hasOwn(t.allowedCtas,k)||url.protocol!=='https:'||url.username||url.password||!t.allowedCtas[k]?.includes(url.origin))
    throw Error('Call to action does not match the approved template policy');
 }
}
const digest=async(value:unknown)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)))),b=>b.toString(16).padStart(2,'0')).join('');
const reviewDigest=(snapshot:Snapshot,actorId:string)=>digest([snapshot.idempotencyKey,actorId,snapshot.destination,snapshot.template.id,snapshot.template.version,snapshot.template.brandKitId,snapshot.template.brandKitVersion,snapshot.rendered.subject,snapshot.rendered.text,snapshot.rendered.html]);

export function communicationsCentreContract(deps:Dependencies){
 async function snapshot(intent:Intent,principal:Principal){
  assertIntent(intent);
  if(!sameScope(intent.scope,principal.scope))throw Error('Communications scope does not match the authorized caller');
  if(principal.kind==='operator'){
    if(!validId(principal.actorId)||!await deps.assertOperatorCanUseScope(principal.actorId,intent))throw Error('Communications operator access required');
  }else if(intent.channel!=='email'||!validId(principal.workflowId)||!validId(principal.verifiedEventId)||
    !trustedAuto[intent.source.module]?.includes(intent.source.purpose)||
    !await deps.assertStandingWorkflowApproval(principal,intent))throw Error('No approved automatic communication for this verified event');
  const resolver=deps.adapters[intent.source.module];
  if(!resolver)throw Error('Source module held pending Communications Centre migration');
  const facts=await resolver(intent,principal);
  if(!facts?.eligible||facts.rehearsal||!sameScope(facts.scope,intent.scope)||
     facts.canonicalOccurrenceId!==intent.source.occurrenceId)throw Error('Source facts or eligibility could not be verified');
  const template=await deps.findApprovedTemplate(intent);
  if(!template||!sameScope(template.scope,intent.scope)||template.purpose!==intent.source.purpose||template.channel!==intent.channel||![template.id,template.version,template.brandKitId,template.brandKitVersion].every(validId))throw Error('Approved scoped template and Brand Kit required');
  assertApprovedFacts(facts,template,intent.channel);
  const rendered=await deps.renderApproved(template,facts);
  if(!rendered?.subject||!rendered?.text||(intent.channel==='email'&&!rendered.html))throw Error('Approved message failed validation');
  // Same original notification stays single even when templates or sender changes.
  const idempotencyKey='comms-original-v1:'+await digest([canonical(intent.scope),intent.source.module,intent.source.purpose,facts.subjectId,facts.canonicalOccurrenceId,facts.recipient.id,intent.channel]);
  return {scope:intent.scope,source:intent.source,channel:intent.channel,recipientId:facts.recipient.id,
    destination:facts.recipient.channelAddress,facts,template,rendered,idempotencyKey} satisfies Snapshot;
 }
 return {
  async preview(intent:Intent,principal:Extract<Principal,{kind:'operator'}>){
   if(principal.kind!=='operator')throw Error('Operator preview required');
   const data=await snapshot(intent,principal);
   return {rendered:data.rendered,templateVersion:data.template.version,brandKitVersion:data.template.brandKitVersion,
     reviewDigest:await reviewDigest(data,principal.actorId),deliveryPerformed:false};
  },
  async enqueue(intent:Intent,principal:Principal,proof:Proof):Promise<QueueResult>{
   const data=await snapshot(intent,principal);
   let actorId:string;
   if(principal.kind==='operator'){
    if(!noExtra(proof,['mode','explicitApproval','reviewDigest'])||proof.mode!=='reviewed'||proof.explicitApproval!==true||proof.reviewDigest!==await reviewDigest(data,principal.actorId))throw Error('Review the current approved message before sending');
    actorId=principal.actorId;
   }else{
    if(!noExtra(proof,['mode'])||proof.mode!=='standing')throw Error('Verified workflow approval required');
    actorId=principal.workflowId;
   }
   const legacy=await deps.legacyDisposition(data);
   if(legacy==='already_accounted_for')return {state:'duplicate'};
   if(legacy!=='clear_new')return {state:'held'};
   // Repository must reserve this key atomically and fail closed on ambiguous
   // partial writes. No provider contact happens in preview or enqueue.
   return await deps.enqueueCentreSnapshot(data,{mode:proof.mode,actorId});
  },
 };
}
