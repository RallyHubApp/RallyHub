import {communicationsCentreContract,isStrictCommsScope,sameCommsScope,type Scope,type Intent,type Principal,type Snapshot,type Facts,type ApprovedTemplate} from './communicationsContract.ts';
import {defineSourceFactsAdapter} from './scopedSourceFactsAdapter.ts';
import {assessMembershipPaidStanding,resolveCurrentMembershipPaidProof} from './membershipStandingEligibility.ts';
import {centreSenderPurpose,verifyCentreSender} from './centreSenderPolicy.ts';
import {resolveAttendedGuestFollowupFacts,resolvePinnedGuestFollowupTemplate} from '../../shared/clubCommsWorkflowInventory.mjs';
import {renderBasicBrandedEmail} from './communicationsBasicRenderer.ts';

const memberPurpose='membership_paid_welcome',guestPurpose='guest_session_followup';
type MembershipGate=Parameters<typeof assessMembershipPaidStanding>[0];
type Legacy='clear_new'|'unreviewed'|'uncertain'|'already_accounted_for';
type TenantScope=Extract<Scope,{kind:'tenant'}>;
type VerifiedRouteBinding={id:string;version:string;accountId:string};
type GuestLink={scope:Scope;bookingId:string;sessionId:string;url:string;configuredOrigin:string};
type PinnedGuest={tenantId:string;clubId:string;approvedId:string;duplicateId:string;approvedFingerprint:string};
type Deps={
 db:any;readMembershipStanding:(verifiedEventId:string)=>Promise<{approval:MembershipGate['approval'];event:MembershipGate['event']}>;
 resolveGuestPin:(scope:TenantScope)=>Promise<PinnedGuest|null>;
 resolveGuestLink:(scope:TenantScope,bookingId:string,sessionId:string)=>Promise<GuestLink|null>;
 canUseOperatorScope:(actorId:string,intent:Intent)=>Promise<boolean>;
 readSenderProof:(scope:TenantScope,transportPurpose:string)=>Promise<{binding:VerifiedRouteBinding;route:unknown;identity:unknown}>;
 readLegacyDisposition:(intent:Intent,canonicalOccurrenceId:string)=>Promise<Legacy>;
 isRecipientPermitted:(scope:TenantScope,personId:string|null,recipientId:string)=>Promise<boolean>;
 reserveSynthetic:(snapshot:Snapshot,binding:VerifiedRouteBinding,actorId:string)=>Promise<{state:'queued'|'held'|'duplicate';attemptId?:string}>;
 now:()=>Date;
};
export const tenantMembershipGuestLiveRoute=Object.freeze({membership:'legacy_only',guestFollowup:'legacy_only',shadowWrite:false,transportEnabled:false});
const escape=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const hash=async(data:unknown)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(data)))),n=>n.toString(16).padStart(2,'0')).join('');

export function tenantMembershipGuestDryRun(deps:Deps){
 async function prepare(intent:Intent,principal:Principal){
  const scope=intent.scope,source=intent.source;
  if(Object.keys(intent).some(k=>!['scope','source','channel'].includes(k))||Object.keys(source).some(k=>!['module','purpose','recordId','occurrenceId'].includes(k))||
     !isStrictCommsScope(scope)||scope.kind!=='tenant'||!scope.tenantId.startsWith('qa_')||!scope.clubId.startsWith('qa_')||
     !source.recordId.startsWith('qa_')||intent.channel!=='email'||!sameCommsScope(scope,principal.scope))
    throw Error('Exact synthetic tenant Centre intent required');
  const guest=source.module==='booking'&&source.purpose===guestPurpose;
  const member=source.module==='member'&&source.purpose===memberPurpose;
  if(!guest&&!member)throw Error('Purpose not registered for this fixture');
  if(guest&&(principal.kind!=='operator'||!await deps.canUseOperatorScope(principal.actorId,intent)))throw Error('Guest follow-up requires manual review by a club operator');
  if(member&&principal.kind!=='workflow')throw Error('Membership fixture only models standing owner approval');
  const db=deps.db;
  const rawTemplates=await db.CommunicationTemplate.filter({tenant_id:scope.tenantId,club_id:scope.clubId,owner_scope:'tenant',purpose:source.purpose},'-updated_date',4);
  let picked:any;
  if(guest){
   const pin=await deps.resolveGuestPin(scope);
   if(!pin||pin.tenantId!==scope.tenantId||pin.clubId!==scope.clubId)throw Error('Exact club guest pin required');
   const canonical=await resolvePinnedGuestFollowupTemplate(rawTemplates,scope,pin);
   picked=rawTemplates.find((t:any)=>t.id===canonical.id);
  }else{
   const approved=rawTemplates.filter((t:any)=>t.status==='approved');
   if(approved.length!==1)throw Error('Exactly one approved Membership welcome required');
   picked=approved[0];
  }
  if(!picked||picked.tenant_id!==scope.tenantId||picked.club_id!==scope.clubId||!picked.approved_by_user_id||
    !Number.isFinite(Date.parse(picked.approved_at)))throw Error('Approved exact-club template required');
  const [brands,clubs,routes]=await Promise.all([
    db.CommunicationBrandKit.filter({id:picked.brand_kit_id,tenant_id:scope.tenantId,club_id:scope.clubId,owner_scope:'tenant',status:'active'},'-updated_date',2),
    db.Club.filter({id:scope.clubId,tenant_id:scope.tenantId},'-updated_date',2),
    deps.readSenderProof(scope,centreSenderPurpose(source))
  ]);
  if(brands.length!==1||clubs.length!==1)throw Error('Exact active club Brand Kit required');
  const [brand]=brands,[club]=clubs;
  const binding={...routes.binding};
  const rightSender=verifyCentreSender({scope,purpose:centreSenderPurpose(source),expectedRouteId:binding.id,expectedVersion:binding.version,
   expectedAccountId:binding.accountId,route:routes.route,identity:routes.identity});
  if(!rightSender||!rightSender.senderEmail.endsWith('.invalid'))throw Error('Locked verified synthetic tenant sender required');
  let facts:Facts;
  let guestOrigin='';
  let legacy:Legacy;
  let standingOk=false;
  if(guest){
   const f=await resolveAttendedGuestFollowupFacts(db,{...intent,mode:'manual_review',source:{...source,module:'Session Bookings'}});
   const link=await deps.resolveGuestLink(scope,f.recipient.recordId,f.eventId);
   if(!link||!sameCommsScope(link.scope,scope)||link.bookingId!==f.recipient.recordId||link.sessionId!==f.eventId)throw Error('Authoritative guest follow-up link required');
   const url=new URL(link.url);
   if(url.protocol!=='https:'||url.origin!==link.configuredOrigin||url.username||url.password||!url.hostname.endsWith('.invalid'))throw Error('Synthetic approved guest CTA origin required');
   guestOrigin=url.origin;
   legacy=await deps.readLegacyDisposition(intent,f.businessVersion);
   if(!await deps.isRecipientPermitted(scope,f.recipient.personId,f.recipient.recordId))throw Error('Guest follow-up recipient suppressed');
   facts={scope,subjectId:f.eventId,canonicalOccurrenceId:f.businessVersion,recipient:{id:f.recipient.recordId,channelAddress:f.recipient.email},
     eligible:true,rehearsal:false,merge:f.mergeFields,cta:{FOLLOWUP_LINK:url.href}};
  }else{
   legacy=await deps.readLegacyDisposition(intent,source.occurrenceId);
   const p=principal as Extract<Principal,{kind:'workflow'}>;
   const [f,proof]=await Promise.all([resolveCurrentMembershipPaidProof(db,intent,legacy),deps.readMembershipStanding(p.verifiedEventId)]);
   const standing=assessMembershipPaidStanding({intent,principal:p,current:f.current,approval:proof.approval,event:proof.event,now:deps.now(),
     presentation:{templateId:picked.id,templateVersion:picked.version,brandKitId:brand.id,brandKitVersion:brand.version,senderIdentityVerified:true,
       senderPurpose:rightSender.purpose,senderRouteId:rightSender.id,senderRouteVersion:rightSender.version,senderAccountId:rightSender.accountId}});
   if(!standing.eligible)throw Error('Membership standing approval held: '+standing.reason);
   standingOk=true;
   if(!await deps.isRecipientPermitted(scope,f.facts.recipient.personId,f.facts.recipient.recordId))throw Error('Membership welcome recipient suppressed');
   facts={scope,subjectId:f.current.applicationId,canonicalOccurrenceId:f.current.businessVersion,
     recipient:{id:f.current.personId,channelAddress:f.facts.recipient.email},merge:f.facts.mergeFields,cta:{},eligible:true,rehearsal:false};
  }
  if(!facts.recipient.channelAddress.endsWith('.invalid'))throw Error('Synthetic contact required');
  const resolver=defineSourceFactsAdapter(source.module,{[source.purpose]:async()=>({...facts,recordId:source.recordId})});
  const template:ApprovedTemplate={id:picked.id,scope,purpose:source.purpose,channel:'email',version:picked.version,brandKitId:brand.id,brandKitVersion:brand.version,
    allowedMergeFields:Object.keys(facts.merge),requiredMergeFields:guest?['recipient.first_name']:['FIRST_NAME','MEMBERSHIP_REFERENCE'],
    allowedCtas:guest?{FOLLOWUP_LINK:[guestOrigin]}:{},requiredCtas:guest?['FOLLOWUP_LINK']:[]};
  const contract=communicationsCentreContract({
   adapters:{[source.module]:resolver},assertOperatorCanUseScope:deps.canUseOperatorScope,assertStandingWorkflowApproval:async()=>standingOk,
   findApprovedTemplate:async()=>template,
   renderApproved:async(t,f)=>{
    if(t.id!==picked.id||t.version!==picked.version||t.brandKitId!==brand.id||t.brandKitVersion!==brand.version)throw Error('Approved presentation changed');
    const vars={...f.merge,...f.cta};
    if(guest&&!['plain_text_template','html_template'].every(k=>/{{\s*FOLLOWUP_LINK\s*}}/.test(String(picked[k]))))
      throw Error('Pinned synthetic guest template must include its approved action');
    const render=(raw:string,html=false)=>String(raw||'').replace(/{{\s*([^{}]+?)\s*}}/g,(_match,k)=>{
     if(!Object.hasOwn(vars,k))throw Error('Unapproved tenant merge field: '+k);
     const value=String(vars[k]??'');
     return html?escape(value):value;
    });
    const text=render(picked.plain_text_template),body=render(picked.html_template,true);
    return {subject:render(picked.subject_template).replace(/[\r\n]/g,' ').trim(),text,
      html:body.trim()?renderBasicBrandedEmail(body,brand,club,club.name,guest?'Thank you for playing':'Membership welcome'):''};
   },
   legacyDisposition:async()=>legacy,
   enqueueCentreSnapshot:(snapshot,approval)=>deps.reserveSynthetic(snapshot,binding,approval.actorId)
  });
  return {contract,scope,intent,principal,bind:(digest:string)=>hash([digest,binding.id,binding.version,binding.accountId,rightSender.senderEmail])};
 }
 return {
  async previewGuest(intent:Intent,p:Extract<Principal,{kind:'operator'}>){
   const r=await prepare(intent,p);
   const review=await r.contract.preview(r.intent,p);
   return {...review,reviewDigest:await r.bind(review.reviewDigest),dryRun:true,liveRoute:'legacy_only'};
  },
  async enqueueReviewedGuest(intent:Intent,p:Extract<Principal,{kind:'operator'}>,reviewDigest:string,explicitApproval:boolean){
   const r=await prepare(intent,p);
   const review=await r.contract.preview(r.intent,p);
   if(explicitApproval!==true||reviewDigest!==await r.bind(review.reviewDigest))throw Error('Review current guest follow-up, CTA and sender');
   return {...await r.contract.enqueue(r.intent,p,{mode:'reviewed',explicitApproval:true,reviewDigest:review.reviewDigest}),delivered:false,dryRun:true,liveRoute:'legacy_only'};
  },
  async enqueueVerifiedMembership(intent:Intent,p:Extract<Principal,{kind:'workflow'}>){
   const r=await prepare(intent,p);
   return {...await r.contract.enqueue(r.intent,p,{mode:'standing'}),delivered:false,dryRun:true,liveRoute:'legacy_only'};
  }
 };
}
