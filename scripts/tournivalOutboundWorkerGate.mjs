import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {APPROVED,approvalProof,deliverOne,signedSnapshot,transportFailure} from '../base44/functions/communicationsEngine/outboundWorker.mjs';
globalThis.crypto ||= webcrypto;
const mock=(id,mode='ok',status='queued',marker=APPROVED)=>{
 let writes=0,sends=0,receipt;
 return {stats:()=>({writes,sends,status,receipt}), actions:{
  correlationId:id,
  claim:async()=>{if(status!=='queued'||marker!==APPROVED)return false;status='sending';return true;},
  send:async()=>{sends++;if(mode==='timeout')throw Error('524');if(mode==='429')throw Error('429');if(mode==='quota')throw Error('Service invoked too many times for one day: email.');
   return {provider:'google_apps_script',payload:mode==='invalid'?{}:{ok:true,state:'accepted',correlationId:mode==='mismatch'?'another':id}};},
  finalize:async(fields)=>{writes++;if(mode==='ledger-loss')throw Error('lost response');status=fields.status;receipt=fields.provider_message_id;}
 }};
};
const first=mock('success');
assert.deepEqual(await Promise.all([deliverOne(first.actions),deliverOne(first.actions)]),['sent','already_claimed']);
assert.deepEqual(first.stats(),{writes:1,sends:1,status:'sent',receipt:'success'});
const modes=['timeout','429','invalid','mismatch','ledger-loss','quota'];
const expected=['unverified_provider_outcome','unverified_provider_outcome','unverified_provider_outcome','unverified_provider_outcome','provider_accepted_ledger_unverified','quota_rejected'];
const batch=modes.map(mode=>mock(mode,mode));
assert.deepEqual(await Promise.all(batch.map(r=>deliverOne(r.actions))),expected);
assert.deepEqual(await Promise.all(batch.map(r=>deliverOne(r.actions))),modes.map(()=> 'already_claimed'));
assert.ok(batch.every(r=>r.stats().sends===1));
const historical=mock('historical','ok','queued','');
assert.equal(await deliverOne(historical.actions),'already_claimed');
assert.equal(historical.stats().sends,0);
const rows={id:'a',tenant_id:'tenant-one',campaign_id:'c',message_id:'m',recipient_id:'r'};
const approval={actor:'u',club:'club-one',at:'now'};
const data={campaign:{purpose:'refund'},recipient:{email:'fixture@example.invalid'},message:{subject:'Approved subject',plain_text_body:'Body',html_body:'<b>Body</b>'},transport:{provider:'google_apps_script',sender_email:'fixture-sender@example.invalid'}};
const sign=(r,d,a)=>approvalProof('synthetic-secret-not-for-production',signedSnapshot(r,d,a));
const proof=await sign(rows,data,approval);
assert.notEqual(proof,await sign({...rows,tenant_id:'tenant-two'},data,approval));
assert.notEqual(proof,await sign(rows,data,{...approval,club:'club-two'}));
assert.notEqual(proof,await sign(rows,{...data,recipient:{email:'changed@example.invalid'}},approval));
assert.notEqual(proof,await sign(rows,{...data,message:{...data.message,html_body:'altered'}},approval));
const handler=readFileSync('base44/functions/communicationsEngine/tournivalOutbound.ts','utf8');
assert.match(handler,/tenant_id:tenantId,club_id:clubId,source_module:'Tournival'/);
assert.match(handler,/tenant_id:tenantId,campaign_id:\{\$in:campaigns\},channel:'email',status:'queued'/);
assert.match(handler,/\.\.\.filter,error_code:APPROVED/);
assert.match(handler,/\.\.\.filter,error_code:PRIORITY/);
assert.match(handler,/transport.provider!=='google_apps_script'/);
console.log('PASS: concurrent claim, bounded mixed batch, 524/429, lost receipt, malformed/mismatched receipt, quota, older queued exclusion and tenant/club/content binding.');

assert.equal(transportFailure({status:524}),'timeout');
assert.equal(transportFailure({name:'AbortError'}),'timeout');
assert.equal(transportFailure({status:429}),'rate_limited_429');
assert.equal(transportFailure({status:503,message:'potentially private error text'}),'unknown');
