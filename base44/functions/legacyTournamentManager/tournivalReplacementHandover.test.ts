import {completeReplacementHandover,replacementContact} from './tournivalReplacementHandover.ts';
import {validateTournivalDeliveryEligibility} from './tournivalEligibility.ts';
import assert from 'node:assert/strict';

function fixture({draft=false,missing=false}:any={}){
 const owner={tenant_id:'tenant',club_id:'club',tournament_id:'event'};
 const sport={playerIds:['out','new'],seedOrder:['new','b','c','d'],withdrawnPlayerIds:['out'],
  rounds:[{roundNumber:1,courts:[{teamA:['new','b'],teamB:['c','d']}]}],
  rosterHistory:[{playerId:'out',incoming:'new',action:'replace'}],status:'In Progress',revision:4};
 const before={playerIds:['out','b','c','d'],seedOrder:['out','b','c','d'],rounds:[],status:'Draft',revision:0};
 const db:any={
  Tournament:[{id:'event',tenant_id:'tenant',host_club_id:'club',format:'Tournival',status:draft?'Draft':'In Progress',
   name:'Practice competition',tournival_registration_lock:null,player_ids:draft?before.playerIds:sport.playerIds,tournival_state:JSON.stringify(draft?before:sport)}],
  TournivalSession:draft?[]:[{...owner,id:'session',state_json:JSON.stringify(sport),state_revision:4}],
  TournivalRegistration:[{...owner,id:'old-reg',player_id:'out',person_id:'old-person',registration_status:'confirmed',
   email:'out@example.test',checked_in_at:'old-attendance',payment_status:'paid',payment_record_id:'original-payment',amount_due:21}],
  Player:[{id:'new',tenant_id:'tenant',club_id:'club',person_id:'new-person',status:'Active',full_name:'New Player',phone:'legacy phone',email:'legacy@example.test'}],
  Person:[{id:'new-person',tenant_id:'tenant',full_name:'New Player',primary_email:missing?'':'New@Example.test',mobile:'085 000 0000'}],
  ClubMembership:[{person_id:'new-person',tenant_id:'tenant',club_id:'club',membership_status:'active'}],
  TournivalAccessToken:[{...owner,id:'old-token',token_type:'player',registration_id:'old-reg',player_id:'out',revoked_at:null}]
 };
 const matches=(q:any,r:any)=>Object.entries(q).every(([k,v])=>v===null?r[k]==null:JSON.stringify(r[k])===JSON.stringify(v));
 const trace:any[]=[],sent:any[]=[];
 const entities=Object.fromEntries(Object.entries(db).map(([name,value]:any)=>{
  const rows=value as any[];
  return [name,{
   filter(q:any){return Promise.resolve(rows.filter(r=>matches(q,r)).map(r=>structuredClone(r)));},
   create(r:any){trace.push(['create',name]);const value={id:name+'-'+rows.length,...r};rows.push(value);return Promise.resolve(structuredClone(value));},
   updateMany(q:any,{$set}:any){let updated=0;for(const r of rows)if(matches(q,r)){Object.assign(r,$set);updated++;}
    if(updated)trace.push(['update',name]);return Promise.resolve({updated});}
  }];
 }));
 const base={asServiceRole:{entities}};
 const setup={tournament:db.Tournament[0],actor:{id:'host'},outgoing:'out',incoming:'new',beforeDraw:draft,
  deliver:(notice:any)=>{sent.push(notice);return Promise.resolve({automaticallySent:true});}};
 return {db,entities,base,setup,trace,sent,sport};
}

Deno.test('drawn replacement uses the member contact, consumes no new paid place and issues one scoped link',async()=>{
 const f=fixture();
 const r:any=await completeReplacementHandover(f.base,f.setup);
 assert.equal(r.accessStatus,'sent');
 const [old,added]=f.db.TournivalRegistration;
 assert.equal(old.registration_status,'withdrawn');
 assert.equal(old.payment_record_id,'original-payment');
 assert.equal(old.payment_status,'paid');
 assert.equal(added.payment_status,'not_required');
 assert.equal(added.checked_in_at,undefined);
 assert.equal(added.email,'new@example.test');
 assert.equal(added.mobile,'085 000 0000');
 assert.equal(added.person_id,'new-person');
 assert.equal(f.db.TournivalAccessToken[0].revoked_at!=null,true);
 assert.match(r.personalPath,/^\/tournival\/player\/trp_[a-f0-9]{48}$/);
 const issued=f.db.TournivalAccessToken[1];
 assert.equal(issued.registration_id,added.id);
 assert.equal(issued.player_id,'new');
 assert.equal(issued.tournament_id,'event');
 assert.equal(issued.token_hash.length,64);
 assert.ok(!JSON.stringify(issued).includes(r.personalPath));
 assert.equal(f.sent[0].recipient.email,added.email);
 assert.equal(f.sent[0].fields.PLAYER_LINK,'https://rallyhub.ie'+r.personalPath);
 assert.equal(f.db.TournivalSession[0].state_json,JSON.stringify(f.sport));
 const second=await completeReplacementHandover(f.base,f.setup);
 assert.equal(second.accessStatus,'already_linked');
 assert.equal(f.sent.length,1);
 assert.equal(f.db.TournivalRegistration.length,2);
 assert.equal(f.db.TournivalAccessToken.length,2);
});

Deno.test('before draw uses the same slot and does not create fixtures',async()=>{
 const f=fixture({draft:true});
 assert.equal((await completeReplacementHandover(f.base,f.setup)).accessStatus,'sent');
 const event=f.db.Tournament[0];
 assert.deepEqual(event.player_ids,['new','b','c','d']);
 const saved=JSON.parse(event.tournival_state);
 assert.deepEqual(saved.seedOrder,['new','b','c','d']);
 assert.deepEqual(saved.rounds,[]);
 assert.equal(event.status,'Draft');
 assert.equal(f.db.TournivalSession.length,0);
});

Deno.test('missing contact still issues a link but never mails a legacy or shared address',async()=>{
 const f=fixture({missing:true});
 const r:any=await completeReplacementHandover(f.base,f.setup);
 assert.equal(r.accessStatus,'missing_email');
 assert.ok(r.personalPath);
 assert.equal(f.sent.length,0);
 assert.equal(f.db.TournivalRegistration.at(-1).email,'');
 assert.equal(replacementContact({...f.db.Person[0],primary_email:' OUT@example.test '},f.db.Player[0],f.db.TournivalRegistration[0]).email,'');
});

Deno.test('Base44 queue failure keeps the sporting swap usable and a second click does not send twice',async()=>{
 const f=fixture();
 let tries=0;
 const setup={...f.setup,deliver:()=>{tries++;return Promise.reject(Error('injected 429'));}};
 const r:any=await completeReplacementHandover(f.base,setup);
 assert.equal(r.accessStatus,'needs_review');
 assert.ok(r.personalPath);
 assert.equal((await completeReplacementHandover(f.base,setup)).accessStatus,'already_linked');
 assert.equal(tries,1);
});

Deno.test('missing sporting confirmation, cross-tenant contact or finished stage never writes a player grant',async()=>{
 const f=fixture();
 f.db.TournivalSession[0].state_json=JSON.stringify({...f.sport,rosterHistory:[]});
 await assert.rejects(completeReplacementHandover(f.base,f.setup),/Save the permanent player change/);
 f.db.TournivalSession[0].state_json=JSON.stringify(f.sport);
 f.db.Person[0].tenant_id='another-tenant';
 await assert.rejects(completeReplacementHandover(f.base,f.setup),/Active club membership/);
 f.db.Tournament[0].status='Completed';
 await assert.rejects(completeReplacementHandover(f.base,f.setup),/open club Tournival/);
 assert.equal(f.db.TournivalAccessToken.length,1);
 assert.equal(f.sent.length,0);
});

Deno.test('delivery guard verifies the new registration, contact and active scoped link',async()=>{
 const f=fixture();
 const changed:any=await completeReplacementHandover(f.base,f.setup);
 const reg=f.db.TournivalRegistration.at(-1), recipient={source_record_id:'player-link:'+reg.id,email:reg.email,
  personalisation:{PLAYER_LINK:'https://rallyhub.ie'+changed.personalPath}};
 const args={tenantId:'tenant',clubId:'club',campaign:{source_record_id:'event',purpose:'tournival_player_link'},recipient};
 assert.equal((await validateTournivalDeliveryEligibility(f.base,args)).eligible,true);
 assert.equal((await validateTournivalDeliveryEligibility(f.base,{...args,recipient:{...recipient,email:'out@example.test'}})).eligible,false);
 f.db.TournivalAccessToken.at(-1).revoked_at=new Date().toISOString();
 assert.equal((await validateTournivalDeliveryEligibility(f.base,args)).eligible,false);
});
