import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../base44/functions/legacyTournamentManager/entry.ts',import.meta.url),'utf8');
const start=source.indexOf("    if(action==='preview_tournival_refund_notice'");
const end=source.indexOf("    if(action==='preview_tournival_external_refund'",start);
assert.ok(start>=0&&end>start);
const actionSource=source.slice(start,end).replace('(error:string)','(error)').replace('catch(err:any)','catch(err)');
const run=new (Object.getPrototypeOf(async()=>{}).constructor)('action','body','tournament','user','canManageTournivalRefunds','clean','base44','resolveApprovedTournivalTemplate','queueTournivalCommunication',actionSource);
function setup({allowed=true}={}){
 const registration={id:'booking',payment_record_id:'pay',email:'verified@example.test',full_name:'Test Player'};
 const payment={id:'pay',amount:21,amount_refunded:21,currency:'EUR',provider_transaction_id:'tx',provider_account_id:'merchant',provider_payment_reference:'SUMUP-CODE'};
 const refund={id:'refund',amount:21,currency:'EUR',source_system:'rallyhub_sumup_external',provider:'sumup',provider_transaction_id:'tx',provider_account_id:'merchant',provider_refund_id:'123',completed_at:'2026-12-15T12:00:00Z'};
 const filtered=row=>({filter:async()=>row?[row]:[]});
 const base44={asServiceRole:{entities:{TournivalRegistration:filtered(registration),PaymentRecord:filtered(payment),PaymentRefund:filtered(refund),Club:filtered({name:'Test Club'})}}};
 const tournament={id:'event',tenant_id:'tenant',host_club_id:'club',format:'Tournival',name:'Test Tournament'};
 let subject='Refund confirmation'; const calls=[];
 const render=async()=>({subject,html:'<p>Branded</p>',text:'Branded',templateId:'approved',brandKitId:'brand'});
 const queue=async(_client,details)=>{calls.push(details);return {queued:true,attemptId:'one'};};
 const call=async(action,body={})=>{const response=await run(action,{registrationId:'booking',...body},tournament,{},async()=>allowed,v=>v,base44,render,queue);return {status:response.status,...await response.json()};};
 return {call,calls,changeTemplate(){subject='Changed';},changeRecipient(){registration.email='other@example.test';},refund};
}
test('exact-recipient approved preview is read-only and queue uses the canonical key without sending',async()=>{
 const f=setup();const preview=await f.call('preview_tournival_refund_notice',{email:'fake@example.test'});
 assert.equal(preview.to,'verified@example.test');assert.equal(preview.status,200);assert.equal(f.calls.length,0);
 const queue=await f.call('queue_tournival_refund_notice',{confirmQueue:true,reviewKey:preview.reviewKey});
 assert.equal(queue.queued,true);assert.equal(queue.emailSent,false);
 assert.equal(f.calls.length,1);assert.equal(f.calls[0].sourceRecordId,'refund:booking');
 assert.equal(f.calls[0].operationId,'refund:refund');assert.equal(f.calls[0].deliveryVersion,1);
});
test('template or recipient changes invalidate review; wrong role or receipt cannot queue',async()=>{
 for(const change of ['changeTemplate','changeRecipient']){
  const f=setup();const preview=await f.call('preview_tournival_refund_notice');f[change]();
  assert.equal((await f.call('queue_tournival_refund_notice',{confirmQueue:true,reviewKey:preview.reviewKey})).status,409);
  assert.equal(f.calls.length,0);
 }
 const denied=setup({allowed:false});assert.equal((await denied.call('preview_tournival_refund_notice')).status,403);
 const mismatch=setup();mismatch.refund.amount=20;
 assert.equal((await mismatch.call('preview_tournival_refund_notice')).status,409);assert.equal(mismatch.calls.length,0);
});
