import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {recordTournivalUncertainReview} from '../base44/functions/communicationsEngine/tournivalUncertainReview.mjs';
const request={attemptId:'held',evidence:['provider_execution_uncorrelated','sent_search_no_match'],reviewId:'acff2ae5-c11b-42da-9c88-3190466e7c42',confirmKeepHeld:true};
const scope={tenantId:'tenant',clubId:'club',eventId:'event',actorId:'admin'};
function fixture(){
 const common={tenant_id:'tenant'};
 const idempotency_key='tournival|tenant|event|tournival_refund_confirmed|refund:reg|email|1';
 const held={id:'held',...common,channel:'email',attempt_number:1,error_code:'unverified_provider_outcome',status:'sending',
  campaign_id:'campaign',message_id:'message',recipient_id:'recipient',idempotency_key};
 const events=[];
 const filtered=(...rows)=>({filter:async q=>rows.filter(r=>Object.entries(q).every(([k,v])=>r[k]===v))});
 const db={Tournament:filtered({...common,id:'event',host_club_id:'club',format:'Tournival',tournival_communication_keys:[idempotency_key]}),
  CommunicationDeliveryAttempt:filtered(held),CommunicationCampaign:filtered({...common,id:'campaign',club_id:'club',purpose:'tournival_refund_confirmed',source_module:'Tournival',source_record_id:'event'}),
  CommunicationMessage:filtered({...common,id:'message',campaign_id:'campaign',channel:'email'}),
  CommunicationRecipient:filtered({...common,id:'recipient',campaign_id:'campaign',source_record_id:'refund:reg'}),
  CommunicationEvent:{filter:async q=>filtered(...events).filter(q),create:async body=>{const out={id:'audit',...body};events.push(out);return out;}}};
 return {db,events,held};
}
test('uncorrelated terminal cancellation and absent Sent copy only record a reviewed hold',async()=>{
 const f=fixture(),original={...f.held};
 const first=await recordTournivalUncertainReview(f.db,scope,request);
 const second=await recordTournivalUncertainReview(f.db,scope,request);
 assert.equal(first.retryEligible,false);assert.equal(second.alreadyRecorded,true);
 assert.equal(f.events.length,1);assert.equal(f.events[0].actor_user_id,'admin');assert.equal(f.events[0].metadata.outcome,'preserve_hold');
 assert.deepEqual(f.held,original);
});
test('wrong tenant/club/event, mutable recipient mismatch and untrusted provider claims cannot record or release hold',async()=>{
 for(const s of [{...scope,tenantId:'other'},{...scope,clubId:'other'},{...scope,eventId:'other'}]){
  const f=fixture();await assert.rejects(recordTournivalUncertainReview(f.db,s,request));assert.equal(f.events.length,0);
 }
 for(const change of [{evidence:['provider_confirmed_unsent']},{confirmKeepHeld:false}]){
  const f=fixture();await assert.rejects(recordTournivalUncertainReview(f.db,scope,{...request,...change}));assert.equal(f.events.length,0);
 }
 const f=fixture();f.held.recipient_id='changed';
 await assert.rejects(recordTournivalUncertainReview(f.db,scope,request));assert.equal(f.events.length,0);
});
test('nonoriginal generic queue blocked and scoped resend retains sending hold',()=>{
 const source=readFileSync(new URL('../base44/functions/communicationsEngine/entry.ts',import.meta.url),'utf8');
 assert.match(source,/action==='queue_tournival'&&version!==1/);
 assert.match(source,/idempotency_key:\{\$in:familyKeys\}/);
 assert.match(source,/!same&&relevant\.some\(\(x:any\)=>\['queued','sending'\]\.includes\(x.status\)\)/);
});
