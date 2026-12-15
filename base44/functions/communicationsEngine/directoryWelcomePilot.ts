import {communicationsCentreContract,type ApprovedTemplate,type Facts,type Intent,type Snapshot} from './communicationsContract.ts';
import {defineSourceFactsAdapter} from './scopedSourceFactsAdapter.ts';
import {centreSenderPurpose,verifyCentreSender} from './centreSenderPolicy.ts';
import {planDirectoryPlatformDelivery} from '../../shared/directoryPlatformMailPolicy.mjs';
import {rallyHubEmailShell} from '../../shared/rallyHubPlatformEmail.ts';

const scope={kind:'platform'} as const,purpose='directory_welcome',operator='qa_directory_operator';
const manageKey='links.manage_listing';
const escaped=(v:string)=>v.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const noScopePlaceholders=(v:any)=>!!v&&v.owner_scope==='platform'&&['tenant_id','club_id','tenantId','clubId'].every(k=>!Object.hasOwn(v,k));
export const directoryWelcomeCutover=Object.freeze({liveRoute:'legacy_only',parkInCentre:false,shadowWrite:false,transportEnabled:false});
type Legacy='clear_new'|'unreviewed'|'uncertain'|'already_accounted_for';
type Fixture={source:any;audience:any;template:any;brand:any;transport:any;cta:any;identity:any;
 expectedPlatformMailbox:string;organizationName:string;recipientFirstName:string;legacyState:Legacy};
type DryRunDeps={
 readSyntheticAccessApproval:(listingId:string,occurrenceId:string)=>Promise<Fixture|null>;
 // In-memory/canonical-shaped fixture sink only. No Base44 entities or Gmail
 // permissions are handed to this operator-approved draft harness.
 reserveSyntheticSnapshot:(s:Snapshot,binding:{routeId:string;routeVersion:string;accountId:string},actorId:string)=>Promise<{state:'queued'|'held'|'duplicate';attemptId?:string}>;
};

export function directoryWelcomeDryRun(deps:DryRunDeps){
 async function centreFor(listingId:string,occurrenceId:string){
  if(!listingId.startsWith('qa_')||!occurrenceId.startsWith('qa_'))throw Error('Directory welcome pilot uses synthetic records only');
  const data=await deps.readSyntheticAccessApproval(listingId,occurrenceId);
  if(!data||![data.source,data.audience,data.template,data.brand,data.transport].every(noScopePlaceholders)||
     data.source.state!=='access_approved'||data.source.source_id!==listingId||data.source.occurrence_id!==occurrenceId||data.source.purpose!==purpose||
     !data.source.verifiedAccessTransition||data.audience.recipient_id?.startsWith('qa_')!==true||
     !String(data.audience.email||'').trim().toLowerCase().endsWith('.invalid')||
     !String(data.expectedPlatformMailbox||'').trim().toLowerCase().endsWith('.invalid')||
     !data.template.approved_by_user_id||!Number.isFinite(Date.parse(data.template.approved_at)))
   throw Error('A verified synthetic platform access approval and approved Directory copy are required');
  const plan=await planDirectoryPlatformDelivery(data);
  const intent:Intent={scope,source:{module:'directory',purpose,recordId:listingId,occurrenceId},channel:'email'};
  const purposeForSender=centreSenderPurpose(intent.source);
  const sender=verifyCentreSender({
   scope,purpose:purposeForSender,expectedRouteId:data.transport.id,expectedVersion:data.transport.version,expectedAccountId:data.transport.account_id,
   route:{scope,id:data.transport.id,version:data.transport.version,accountId:data.transport.account_id,state:data.transport.status,channel:'email',
    purpose:data.transport.purpose,senderEmail:plan.senderEmail,senderClass:'rallyhub_platform',credentialMode:'platform_shared_gmail'},
   identity:data.identity
  });
  if(!sender)throw Error('Verified exact platform sender route is required');
  const allowedCtas={[manageKey]:[new URL(plan.ctaUrl).origin]};
  const adapter=defineSourceFactsAdapter('directory',{[purpose]:async()=>{
   return {recordId:listingId,scope,subjectId:listingId,canonicalOccurrenceId:occurrenceId,
    recipient:{id:data.audience.recipient_id,channelAddress:plan.recipient},eligible:true,rehearsal:false,
    merge:{'recipient.first_name':data.recipientFirstName,'listing.name':data.organizationName},
    cta:{[manageKey]:plan.ctaUrl}};
  }});
  const centre=communicationsCentreContract({
   adapters:{directory:adapter},assertOperatorCanUseScope:async actor=>actor===operator,assertStandingWorkflowApproval:async()=>false,
   findApprovedTemplate:async()=>({
    scope,purpose,channel:'email',id:plan.templateId,version:plan.templateVersion,brandKitId:data.brand.id,brandKitVersion:data.brand.version,
    allowedMergeFields:['recipient.first_name','listing.name'],requiredMergeFields:['recipient.first_name','listing.name'],
    allowedCtas,requiredCtas:[manageKey]
   }),
   renderApproved:async(_template:ApprovedTemplate,facts:Facts)=>{
    const vars={...facts.merge,...facts.cta};
    const substitute=(raw:string)=>String(raw||'').replace(/{{\s*([^{}]+?)\s*}}/g,(_match,k)=>{
     if(!Object.hasOwn(vars,k))throw Error('Unapproved Directory merge field');
     return String(vars[k]??'');
    });
    const text=String(data.template.plain_text_template||'').trim();
    if(!/{{\s*links\.manage_listing\s*}}/.test(text))throw Error('Approved Directory welcome must include its manage-listing action');
    return {subject:substitute(data.template.subject_template).replace(/[\r\n]/g,' ').trim(),text:substitute(text),
      html:rallyHubEmailShell({title:'Welcome to the RallyHub Directory',content:'<p>'+escaped(substitute(text)).replace(/\n/g,'<br>')+'</p>',
       actionUrl:facts.cta[manageKey],actionLabel:'Manage your listing',footerNote:'RallyHub Directory'})};
   },
   // This legacy state comes from the authoritative simulated occurrence, not
   // from a missing Sent item or user request.
   legacyDisposition:async()=>data.legacyState,
   enqueueCentreSnapshot:(snapshot,approval)=>deps.reserveSyntheticSnapshot(snapshot,{routeId:sender.id,routeVersion:sender.version,accountId:sender.accountId},approval.actorId)
  });
  // Approval must also be tied to the exact approved route. The public review
  // token is consistency only; authenticated operator remains mandatory.
  const senderBinding=JSON.stringify([sender.id,sender.version,sender.accountId,sender.senderEmail]);
  const bind=async(digest:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([digest,senderBinding])))),b=>b.toString(16).padStart(2,'0')).join('');
  const principal={kind:'operator',scope,actorId:operator} as const;
  return {centre,intent,principal,bind};
 }
 return {
  async preview(listingId:string,occurrenceId:string){
   const b=await centreFor(listingId,occurrenceId),p=await b.centre.preview(b.intent,b.principal);
   return {...p,reviewDigest:await b.bind(p.reviewDigest),liveRoute:'legacy_only',dryRun:true};
  },
  async enqueue(listingId:string,occurrenceId:string,reviewDigest:string,explicitApproval:boolean){
   const b=await centreFor(listingId,occurrenceId),current=await b.centre.preview(b.intent,b.principal);
   if(explicitApproval!==true||reviewDigest!==await b.bind(current.reviewDigest))throw Error('Review current Directory copy and platform sender');
   const result=await b.centre.enqueue(b.intent,b.principal,{mode:'reviewed',explicitApproval:true,reviewDigest:current.reviewDigest});
   return {...result,liveRoute:'legacy_only',dryRun:true,delivered:false};
  }
 };
}
