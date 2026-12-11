import test from 'node:test';
import assert from 'node:assert/strict';
import {membershipRateLimitSeconds,membershipReadRateLimitResponse,readApplicationCheckoutLinks} from '../base44/functions/membershipApplication/applicationReads.mjs';

test('recognises live Base44 throttle in legacy 500, rate header, and coded 429',async()=>{
 const live={response:{status:500,data:{error:'Rate limit exceeded: entity_list allows 140 requests per 60s. Retry after 41s.'}}};
 assert.equal(membershipRateLimitSeconds(live),41);
 const sent=membershipReadRateLimitResponse(live);
 assert.equal(sent.status,429);assert.equal(sent.headers.get('retry-after'),'41');
 assert.deepEqual(await sent.json(),{error:'Base44 is limiting membership reads. Please wait before retrying.',code:'MEMBERSHIP_READ_RATE_LIMIT',retryAfterSeconds:41});
 assert.equal(membershipRateLimitSeconds({response:{status:429,headers:new Headers({'retry-after':'3'}),data:{retryAfterSeconds:7}}}),7);
 const now=Date.parse('Wed, 09 Dec 2026 10:00:00 GMT');
 assert.equal(membershipRateLimitSeconds({status:429,headers:{'Retry-After':'Wed, 09 Dec 2026 10:00:14 GMT'}},now),14);
 assert.equal(membershipRateLimitSeconds({status:429}),60);
 assert.equal(membershipRateLimitSeconds({status:403,message:'Club access required'}),null);
 assert.equal(membershipReadRateLimitResponse(new Error('Unrelated failure')),null);
});

test('pulls referenced unpaid records once per bounded batch and never returns another club’s link',async()=>{
 const scope={tenant_id:'tenant-one',club_id:'club-one'};
 const apps=Array.from({length:105},(_,i)=>({payment_status:'pending',payment_record_id:'pay-'+i}));
 const queries=[];
 const links=await readApplicationCheckoutLinks({filter:async(q,s,l)=>{
  queries.push([q,s,l]);
  return q.id.$in.map(id=>({...scope,id,provider_checkout_url:'https://example.invalid/'+id,...(id==='pay-3'?{club_id:'other-club'}:{})}))
    .concat({...scope,id:'unrequested',provider_checkout_url:'https://example.invalid/extraneous'});
 }},scope,[...apps,apps[0],{payment_status:'paid',payment_record_id:'paid-ref'},{payment_status:'not_required',payment_record_id:'none-ref'}]);
 assert.deepEqual(queries.map(([q,s,l])=>[q.tenant_id,q.club_id,s,l]),[['tenant-one','club-one','-created_date',100],['tenant-one','club-one','-created_date',5]]);
 assert.equal(links.size,104);assert.equal(links.get('pay-0'),'https://example.invalid/pay-0');
 for(const id of ['pay-3','paid-ref','none-ref','unrequested'])assert.equal(links.has(id),false);
 assert.equal((await readApplicationCheckoutLinks({filter:()=>assert.fail('Paid history must not cause a checkout read')},scope,[{payment_status:'paid',payment_record_id:'paid-ref'}])).size,0);
});
