import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveSportAudienceFacts as resolve} from '../base44/functions/communicationsEngine/sportAudienceFacts.mjs';
const scope={tenantId:'tenant',clubId:'club'};
const make=(module,purpose,snapshot)=>({source:{module,purpose,recordId:'event'},scope,verifiedGrant:{...scope,recordId:'event',module,principalId:'organiser'},snapshot:{event:{id:'event',tenant_id:'tenant',host_club_id:'club',club_id:'club',name:'Event'},...snapshot}});
const kp=(id,status='present',rest={})=>({id,player_id:id,session_id:'event',tenant_id:'tenant',status,display_name:'Test Person',...rest});
const player=(id,rest={})=>({id,club_id:'club',tenant_id:'tenant',email:id+'@example.invalid',...rest});
const share={tenant_id:'tenant',session_id:'event',club_id:'club',status:'active',token:'ktc_test'};
const ip=(id,rest={})=>({id,challenge_event_id:'event',tenant_id:'tenant',status:'active',side:'club_a',email:id+'@example.invalid',...rest});
const match=(...ids)=>({tenant_id:'tenant',challenge_event_id:'event',status:'completed',club_a_participant_ids:ids});
const tok=(id,rest={})=>({participant_id:id,challenge_event_id:'event',tenant_id:'tenant',club_id:'club',status:'active',token:'ipr_'+id,...rest});
test('KOTC takes only linked, eligible same-club players and keeps the existing CTA',()=>{
 const rows=[kp('a'),kp('n','no_show'),kp('w','withdrawn'),kp('g','present',{participant_type:'guest'}),kp('x','present',{tenant_id:'neighbour'}),kp('y'),kp('o','present',{session_id:'other'})];
 const out=resolve(make('kotc','results',{participants:rows,players:[...rows.filter(r=>r.id!=='y').map(r=>player(r.id)),player('y',{club_id:'wrong'})],share}));
 assert.deepEqual(out.recipients.map(r=>r.recipientId),['a']);
 assert.equal(out.recipients[0].ctaFacts.path,'/kotc-live/ktc_test');
 assert.equal(out.skip.wrongScope,2);
});
test('KOTC checks active restrictions and scoped completed legacy delivery',()=>{
 const prior={tenant_id:'tenant',club_id:'club',session_id:'event',purpose:'results',status:'sent',email:'sent@example.invalid'};
 const input=make('kotc','results',{participants:['sent','blocked','ok'].map(id=>kp(id)),players:[player('sent'),player('blocked',{person_id:'p'}),player('ok')],share,
 restrictions:[{tenant_id:'tenant',club_id:'club',person_id:'p',status:'active'}],
 legacySent:[prior,{...prior,tenant_id:'neighbour',email:'ok@example.invalid'}]});
 const out=resolve(input);
 assert.deepEqual(out.recipients.map(r=>r.recipientId),['ok']);assert.equal(out.skip.alreadySent,1);
});
test('Interclub results use existing person CTA only after a non-showcase completed match',()=>{
 const rows=[ip('a'),ip('b',{side:'club_b'}),ip('w',{status:'withdrawn'}),ip('n',{status:'no_show'}),ip('show'),ip('x',{tenant_id:'neighbour'}),ip('waiting',{participant_type:'waiting_list'})];
 const out=resolve(make('interclub','results',{participants:rows,matches:[match('a','b','w','n','x','waiting'),{...match('show'),is_showcase:true}],
 resultTokens:[tok('a'),tok('b',{tenant_id:'neighbour'}),tok('w'),tok('n'),tok('show'),tok('waiting')]}));
 assert.deepEqual(out.recipients.map(r=>[r.recipientId,r.ctaFacts.path]),[['a','/interclub-results/ipr_a']]);
 assert.equal(out.skip.missingLink,1);
});
test('Interclub shared update preserves display route but never resolves pool or duplicate address',()=>{
 const out=resolve(make('interclub','tournament_update',{display:{tenant_id:'tenant',challenge_event_id:'event',active:true,token:'ccd_test'},participants:[
 ip('a'),ip('b',{email:'D@example.invalid'}),ip('c',{email:'d@example.invalid'}),ip('d',{side:'pool'})]}));
 assert.deepEqual(out.recipients.map(r=>r.ctaFacts.path),['/club-challenge/display/ccd_test']);assert.equal(out.skip.ambiguousAddress,2);
});
test('Reject mismatched grants, sandbox and unscoped club with no automatic sending',()=>{
 const input=make('kotc','results',{});
 assert.throws(()=>resolve({...input,verifiedGrant:{...input.verifiedGrant,tenantId:'wrong'}}),/scope/);
 assert.throws(()=>resolve({...input,snapshot:{event:{...input.snapshot.event,demo_mode:true}}}),/scope/);
 assert.throws(()=>resolve({...input,snapshot:{event:{...input.snapshot.event,club_id:'wrong'}}}),/club/);
 assert.equal(resolve(input).deliveryPolicy,'manual_review_only');
});
