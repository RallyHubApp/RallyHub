import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {resolveSportAudienceFacts} from '../base44/functions/communicationsEngine/sportAudienceFacts.mjs';

const mergedContract=new URL('../base44/functions/communicationsEngine/communicationsContract.ts',import.meta.url);
const contractPath=process.env.RH_COMMS_CONTRACT_FIXTURE||(existsSync(mergedContract)?mergedContract.href:null);
const {communicationsCentreContract}=contractPath?await import(contractPath):{};
const scope={kind:'tenant',tenantId:'tenant',clubId:'club'};
const principal={kind:'operator',actorId:'organiser',scope};
const p={id:'player',session_id:'event',challenge_event_id:'event',tenant_id:'tenant',status:'present',player_id:'player',side:'club_a',email:'player@example.invalid',display_name:'Test Person'};
for(const [module,legacyModule,purpose,expectedPath] of [
 ['king_of_the_court','kotc','kotc_results','/kotc-live/ktc_example'],
 ['interclub','interclub','interclub_results','/interclub-results/ipr_example']
]){
 test(module+' results: canonical template hold and synthetic approved path',{skip:!contractPath&&'Shared core not integrated; set RH_COMMS_CONTRACT_FIXTURE to run against exact core fixture.'},async()=>{
   const snapshot={event:{id:'event',tenant_id:'tenant',club_id:'club',host_club_id:'club',name:'Test Event'},participants:[p],players:[{id:p.id,club_id:'club',tenant_id:'tenant',email:p.email}],
    matches:[{tenant_id:'tenant',challenge_event_id:'event',status:'completed',club_a_participant_ids:[p.id]}],
    share:{tenant_id:'tenant',session_id:'event',club_id:'club',status:'active',token:'ktc_example'},
    resultTokens:[{tenant_id:'tenant',club_id:'club',challenge_event_id:'event',participant_id:p.id,status:'active',token:'ipr_example'}]};
   const intent={scope,source:{module,purpose,recordId:'event',occurrenceId:'results:player'},channel:'email'};
   let template=null, legacy='clear_new', renders=0;
   const reserved=new Map();
   const centre=communicationsCentreContract({adapters:{[module]:async (i,actor)=>{
     const facts=resolveSportAudienceFacts({source:{module:legacyModule,purpose:'results',recordId:i.source.recordId},scope:i.scope,
     verifiedGrant:{...actor.scope,module:legacyModule,recordId:'event',principalId:actor.actorId},snapshot});
     const recipient=facts.recipients.find(r=>'results:'+r.recipientId===i.source.occurrenceId);
     return recipient?{scope:i.scope,subjectId:'event',canonicalOccurrenceId:'results:'+recipient.recipientId,recipient:{id:recipient.recipientId,channelAddress:recipient.email},merge:recipient.fields,cta:{RESULTS_URL:'https://rallyhub.ie'+recipient.ctaFacts.path},eligible:true,rehearsal:false}:null;
   }},assertOperatorCanUseScope:async actor=>actor==='organiser',assertStandingWorkflowApproval:async()=>false,
   findApprovedTemplate:async()=>template,legacyDisposition:async()=>legacy,
   renderApproved:async(t,f)=>{renders++;return {subject:'Reviewed results v'+t.version,text:f.cta.RESULTS_URL,html:'<p>Test results</p>'};},
   enqueueCentreSnapshot:async(s,approval)=>{assert.equal(approval.mode,'reviewed');if(reserved.has(s.idempotencyKey))return {state:'duplicate'};reserved.set(s.idempotencyKey,s);return {state:'queued',attemptId:'test-attempt'};}
   });
   await assert.rejects(centre.preview(intent,principal),/Approved scoped template/);
   assert.equal(renders,0);assert.equal(reserved.size,0);
   // Test-only approved template fixture: not an assertion about stored production approval.
   template={id:'synthetic-approved',version:'1',brandKitId:'test-brand',brandKitVersion:'1.0',scope,purpose,channel:'email',allowedMergeFields:['FIRST_NAME','EVENT_NAME'],requiredMergeFields:['FIRST_NAME','EVENT_NAME'],allowedCtas:{RESULTS_URL:['https://rallyhub.ie']},requiredCtas:['RESULTS_URL']};
   await assert.rejects(centre.preview({...intent,scope:{...scope,clubId:'wrong'}},principal),/scope/);
   await assert.rejects(centre.preview({...intent,source:{...intent.source,occurrenceId:'wrong'}},principal),/eligibility/);
   const preview=await centre.preview(intent,principal);
   assert.equal(preview.rendered.text,'https://rallyhub.ie'+expectedPath);assert.equal(preview.deliveryPerformed,false);
   const proof={mode:'reviewed',explicitApproval:true,reviewDigest:preview.reviewDigest};
   await assert.rejects(centre.enqueue(intent,principal,{mode:'standing'}),/Review/);
   template={...template,version:'2'};
   await assert.rejects(centre.enqueue(intent,principal,proof),/Review/);
   const reviewed={...proof,reviewDigest:(await centre.preview(intent,principal)).reviewDigest};
   legacy='already_accounted_for';assert.equal((await centre.enqueue(intent,principal,reviewed)).state,'duplicate');
   legacy='uncertain';assert.equal((await centre.enqueue(intent,principal,reviewed)).state,'held');
   assert.equal(reserved.size,0);
   legacy='clear_new';
   const outcomes=await Promise.all([centre.enqueue(intent,principal,reviewed),centre.enqueue(intent,principal,reviewed)]);
   assert.deepEqual(outcomes.map(x=>x.state).sort(),['duplicate','queued']);
   assert.equal(reserved.size,1);
 });
}
