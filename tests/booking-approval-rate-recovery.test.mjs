import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {bookingApprovalRateLimitResponse} from '../base44/functions/guestAccessJourney/approvalRecovery.mjs';

let client,handler,mail;
globalThis.Deno={serve(fn){handler=fn;},env:{get(){throw Error('Provider calls are not allowed in this test');}}};
globalThis.__bookingTestClient=()=>client;
globalThis.__bookingTestMail=(scope,message)=>mail(scope,message);
after(()=>{delete globalThis.Deno;delete globalThis.__bookingTestClient; delete globalThis.__bookingTestMail;});
const bundle=await build({entryPoints:['base44/functions/guestAccessJourney/entry.ts'],bundle:true,format:'esm',platform:'node',write:false,plugins:[{
 name:'synthetic-fixtures',setup(api){
   api.onResolve({filter:/^npm:@base44\/sdk@|^\.\/emailRouter\.ts$/},args=>({path:args.path,namespace:'booking-fixture'}));
   api.onLoad({filter:/.*/,namespace:'booking-fixture'},args=>({contents:args.path.startsWith('npm:')
    ?'export const createClientFromRequest=()=>globalThis.__bookingTestClient();'
    :'export const sendWithConfiguredEmailTransport=(...args)=>globalThis.__bookingTestMail(args[1],args[2]);'}));
 },
}]});
await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));

const scope={tenant_id:'tenant-fixture',club_id:'club-fixture'};
const slot={id:'shannon-tue',venueId:'shannon',day:'Tuesday',start:'11:00',end:'12:00',price:5,paymentMethod:'Cash',capacity:8};
const venue={id:'shannon',name:'Shannon Swimming and Leisure Centre'};
const date='2099-12-01';
const approve={action:'admin_approve',requestId:'request-fixture',sessionId:slot.id,sessionDate:date,overrideMemberPriority:true};
const status={action:'admin_approval_status',requestId:approve.requestId};
const hit=(body)=>handler(new Request('https://unit-test.invalid/booking',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}));

function arrange({role='admin',owner='tenant-fixture',throttle='',conflict=false,reuse=false,mailFail=false}={}){
 const row={...scope,tenant_id:owner,id:'request-fixture',status:'pending_approval',full_name:'Guest Fixture',email:'guest@example.invalid',mobile:'0870000000',updated_date:'x'};
 const club={id:scope.club_id,tenant_id:scope.tenant_id,slug:'club-fixture',name:'Club Fixture'};
 const link={...scope,id:'session-fixture',session_date:date,venue_name:venue.name,fee_amount:5,payment_method:'cash',token:'session-proof'};
 const invite={...scope,id:'invite-fixture',token:'invite-proof',status:'active',intended_email:row.email,intended_mobile:row.mobile,expires_at:'2100-01-01T00:00:00Z'};
 const calls=[];let countMail=0;
 const model=(name,operations)=>new Proxy(operations,{get(target,op){return (...args)=>{
  calls.push([name,op,...args]);
  if(throttle===name+'.'+String(op))throw Object.assign(Error('Rate limit exceeded: entity_list. Retry after 49s.'),{status:500});
  if(!(op in target))throw Error('Unexpected '+name+'.'+String(op));
  return target[op](...args);
 };}});
 client={auth:{me:async()=>role===null?null:{id:'admin-fixture',role,active_tenant_id:scope.tenant_id,active_club_id:scope.club_id}},asServiceRole:{entities:{
   Club:model('Club',{get:async()=>club}),ClubUserAccess:model('ClubUserAccess',{filter:async()=>[]}),
   GuestBookingRequest:model('GuestBookingRequest',{get:async()=>({...row}),updateMany:async(q,p)=>{
     assert.equal(q.status,'pending_approval');assert.equal(q.tenant_id,scope.tenant_id);assert.equal(q.club_id,scope.club_id);
     if(conflict||row.status!==q.status)return {updated:0};
     Object.assign(row,p.$set);return {updated:1};
   }}),
   ClubAccessRestriction:model('ClubAccessRestriction',{filter:async()=>[]}),
   DirectoryListingProfile:model('DirectoryListingProfile',{filter:async()=>[{public_json:JSON.stringify({sessions:[slot],venues:[venue]})}]}),
   GuestSessionLink:model('GuestSessionLink',{filter:async()=>[link],get:async()=>link}),
   AccessInviteToken:model('AccessInviteToken',{filter:async()=>reuse?[invite]:[],create:async()=>invite,update:async()=>({})}),
   CommunicationBrandKit:model('CommunicationBrandKit',{filter:async()=>[]}),
   CommunicationTemplate:model('CommunicationTemplate',{filter:async()=>[]}),
 }}};
 mail=async(s,message)=>{countMail++;assert.equal(message.to,row.email);assert.match(message.textBody,/cash on arrival/);if(mailFail)throw Error('Transport not acknowledged');};
 return {row,calls,get mail(){return countMail;}};
}
test('Shannon approval keeps the explicit member-priority gate',async()=>{
 const x=arrange();
 const r=await hit({...approve,overrideMemberPriority:false});
 assert.equal(r.status,409);assert.equal((await r.json()).overrideAvailable,true);
 assert.equal(x.row.status,'pending_approval');assert.equal(x.mail,0);
 assert.equal(x.calls.filter(c=>['updateMany','create'].includes(c[1])).length,0);
});
test('approval uses four lists plus two direct scoped reads, preserves cash fee and sends once',async()=>{
 const x=arrange({reuse:true});
 const r=await hit(approve);assert.equal(r.status,200);const data=await r.json();
 assert.equal(data.request.paymentMethod,'cash');assert.equal(data.request.approvedSessionDate,date);
 assert.equal(data.emailSent,true);assert.equal(x.mail,1);
 const firstSave=x.calls.findIndex(c=>c[0]==='GuestBookingRequest'&&c[1]==='updateMany');
 const preSave=x.calls.slice(0,firstSave);
 assert.equal(preSave.filter(c=>c[1]==='filter').length,4);
 assert.equal(preSave.filter(c=>c[1]==='get').length,2);
 assert.equal(preSave.filter(c=>c[0]==='AccessInviteToken'&&c[1]==='create').length,0);
 assert.equal((await hit(approve)).status,409);assert.equal(x.mail,1);
});
test('legacy limit returns actual wait; status recovery reads but does not mutate',async()=>{
 const x=arrange({throttle:'GuestSessionLink.filter'});
 let r=await hit(approve);assert.equal(r.status,429);assert.equal(r.headers.get('Retry-After'),'49');
 assert.equal((await r.json()).retryAfterSeconds,49);assert.equal(x.mail,0);assert.equal(x.row.status,'pending_approval');
 const offset=x.calls.length;
 r=await hit(status);assert.equal(r.status,200);assert.equal((await r.json()).request.status,'pending_approval');
 assert.deepEqual(x.calls.slice(offset).map(c=>c.slice(0,2)),[['Club','get'],['GuestBookingRequest','get']]);
});
test('recovery of saved approval exposes no email, name or token and never resends',async()=>{
 const x=arrange({mailFail:true});
 const r=await hit(approve);assert.equal(r.status,200);assert.equal((await r.json()).emailSent,false);
 const offset=x.calls.length;const found=await (await hit(status)).json();
 assert.equal(found.request.status,'approved');assert.equal(x.mail,1);
 assert.doesNotMatch(JSON.stringify(found),/guest@example|proof|Guest Fixture/);
 assert.equal(x.calls.slice(offset).every(c=>c[1]==='get'),true);
});
test('unauthorised and other-tenant callers cannot check or approve a booking',async()=>{
 for(const [fixture,expected] of [[{role:null},401],[{role:'user'},403],[{owner:'other-club-tenant'},404]]){
  const x=arrange(fixture);
  assert.equal((await hit(status)).status,expected);assert.equal((await hit(approve)).status,expected);
  assert.equal(x.calls.filter(c=>['updateMany','create'].includes(c[1])).length,0);assert.equal(x.mail,0);
 }
});
test('failed conditional save cannot send an approval email',async()=>{
 const x=arrange({conflict:true});
 const r=await hit(approve);assert.equal(r.status,409);assert.equal((await r.json()).code,'BOOKING_APPROVAL_DECIDED');
 assert.equal(x.mail,0);
});
test('structured HTTP-date respects Retry-After; unrelated failure stays unrelated',()=>{
 const now=Date.parse('2026-12-12T09:20:00Z');
 const legacy=bookingApprovalRateLimitResponse({response:{status:500,data:{error:'Too many requests'},headers:{'Retry-After':'Sat, 12 Dec 2026 09:20:22 GMT'}}},now);
 assert.equal(legacy.headers.get('Retry-After'),'22');
 assert.equal(bookingApprovalRateLimitResponse({status:500,message:'Internal error'}),null);
});
