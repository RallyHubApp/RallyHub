import assert from 'node:assert/strict';
import * as h from '../../src/lib/kotcRoundScoring.mjs';
process.env.KOTC_BROWSER_HARNESS='1';
const m=await import('./test-round-rehearsal.mjs');
let n=0;const eq=(a,b)=>{assert.deepEqual(a,b);n++};const yes=(a)=>{assert.ok(a);n++};
const raw=async(name,role,body)=>{const r=await m.api[name](new Request('https://isolated.invalid/'+name,{method:'POST',headers:{'content-type':'application/json','x-role':role},body:JSON.stringify({sessionId:'fixture',...body})}));return {status:r.status,body:await r.json()}};
const start=(mode,rev=1,cmd='start')=>raw('startKotcRound','host',{roundId:m.rr().id,commandId:cmd,expectedProposalRevision:rev,scoringMode:mode});
const select=(mode,rev=1,cmd='select')=>raw('kotcCommand','admin',{commandType:'update_prestart_scoring_mode',roundId:m.rr().id,commandId:cmd,expectedSessionRevision:m.s().revision,expectedProposalRevision:rev,scoringMode:mode});
for(let i=0;i<30;i++){
 await m.seed(8,2);const [a,b]=await Promise.all(i%2?[select('first_court_to_target'),start('timed')]:[start('timed'),select('first_court_to_target')]);
 eq([a.status,b.status].sort(),[200,409]);
 if(m.rr().status==='started'){eq(h.kotcRoundProfile(m.s(),m.rr()).mode,'timed');eq((await start('first_court_to_target')).status,409);}
 else {eq(h.kotcRoundProfile(m.s(),m.rr()).mode,'first_court_to_target');eq((await start('timed')).status,409);eq((await start('first_court_to_target',m.rr().proposal_revision)).status,200);}
 eq(m.s().scoring_mode,'timed');eq(m.all('KotcRound').length,1);eq(m.ms().length,2);
}
await m.seed(4,1);
eq((await start('first_court_to_target')).status,200);
const props=m.rr().scoring_profile_json;eq((await start('first_court_to_target',1,'start')).status,200);eq(m.rr().scoring_profile_json,props);
eq((await start('timed',1,'wrong-start')).status,409);
await m.command('undo_start_round','host',{roundId:m.rr().id,reason:'Synthetic unscored undo'});eq(m.rr().status,'proposed');eq(m.rr().scoring_start_command_id,null);
eq((await select('timed',m.rr().proposal_revision,'second-select')).status,200);eq((await start('timed',m.rr().proposal_revision,'second-start')).status,200);
let match=m.ms()[0];await m.call('saveKotcScore','host',{matchId:match.id,expectedMatchRevision:match.revision,commandId:'score',teamAScore:14,teamBScore:8});await m.command('undo_start_round','host',{roundId:m.rr().id,reason:'Synthetic scored undo'},409);
await m.seed(4,1,'first_to');eq(h.kotcRoundProfile(m.s(),m.rr()).mode,'first_to');eq((await start(undefined)).status,200);match=m.ms()[0];await m.call('saveKotcScore','admin',{matchId:match.id,expectedMatchRevision:match.revision,commandId:'no-short',teamAScore:9,teamBScore:8},400);await m.call('saveKotcScore','admin',{matchId:match.id,expectedMatchRevision:match.revision,commandId:'legacy-score',teamAScore:11,teamBScore:10});eq(h.kotcRoundProfile(m.s(),m.rr()).mode,'first_to');
await m.seed(8,2);m.rr().preset_finish_index=1;eq((await select('first_court_to_target')).status,409);eq((await start('first_court_to_target')).status,409);eq((await start('timed')).status,200);eq(h.kotcRoundProfile(m.s(),m.rr()).mode,'timed');
await m.seed(8,2);m.rr().tenant_id='other-tenant';eq((await select('first_court_to_target')).status,409);eq((await start('timed')).status,409);eq(m.rr().status,'proposed');
await m.seed(9,2);eq((await start('first_court_to_target')).status,200);
m.all('KotcSessionShare')[0].scoring_access='verified_players';
const cryptoHash=async s=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).toString('hex');
for(const [pid,device] of [['p1','verified-one'],['p9','bench-player']])await m.entities.KotcPlayerDeviceAccess.create({session_id:'fixture',share_id:'share-id',participant_id:pid,device_token_hash:await cryptoHash(device),status:'approved'});
const p=(device,action,extra={})=>raw('kotcPlayerScore','player',{shareToken:'share',deviceToken:device,action,...extra});
eq((await p('bench-player','state')).body.bench,true);eq((await p('bench-player','claim')).status,409);
eq((await p('verified-one','claim')).status,200);eq((await p('verified-one','save',{expectedRevision:0,teamAScore:11,teamBScore:11,servingSideAtHorn:'A'})).status,400);
eq((await p('verified-one','save',{expectedRevision:0,teamAScore:11,teamBScore:10})).status,200);
eq(m.ms()[0].winner_side,'A');
await m.entities.KotcScorerToken.create({session_id:'fixture',token:'scorer-token',status:'active'});
const scorer=(action,body={})=>raw('kotcScorer','player',{token:'scorer-token',clientId:'scorer-device',action,...body});
eq((await scorer('state')).body.session.scoring_mode,'first_court_to_target');const second=m.ms()[1];
eq((await scorer('claim',{matchId:second.id})).status,200);
eq((await scorer('save',{matchId:second.id,expectedRevision:0,teamAScore:12,teamBScore:9})).status,400);
eq((await scorer('save',{matchId:second.id,expectedRevision:0,teamAScore:9,teamBScore:8})).status,200);
eq((await m.readPublic()).matches.length,2);
console.log('PASS',n,'edge assertions including 30 concurrent start/format races, stale retry, no-score undo, legacy, fixed presets, tenant rejection, verified player bench and scorer link');
await m.seed(9,2);
eq((await start('first_court_to_target')).status,200);
const prepare=()=>raw('prepareKotcNextRound','host',{fromRoundId:m.rr().id,fromRoundNumber:m.rr().round_number,expectedSessionRevision:m.s().revision,commandId:'prepare-edge'});
eq((await prepare()).status,409);
for(const c of m.ms())await m.call('saveKotcScore','host',{matchId:c.id,expectedMatchRevision:c.revision,commandId:'short-'+c.id,teamAScore:9,teamBScore:8});
eq((await prepare()).status,409); // no court has reached 11
const c=m.ms()[0];await m.command('correct_match','admin',{matchId:c.id,expectedMatchRevision:c.revision,teamAScore:11,teamBScore:10,reason:'Synthetic correction to called target'});
await m.command('pause_session','host');eq(m.s().status,'paused');await m.command('resume_session','host');eq(m.s().status,'in_progress');
await m.entities.KotcSessionParticipant.update('p8',{status:'left'});await m.entities.KotcSessionParticipant.update('p9',{status:'injured'});
const prepared=await prepare();if(prepared.status!==200)console.log('Prepare failure',prepared.body);eq(prepared.status,200);eq(m.rr().active_court_count,1);eq(m.rr().bench_count,3);eq(h.kotcRoundProfile(m.s(),m.rr()).mode,'first_court_to_target');const revised=m.rr().proposal_revision;eq((await start('timed',revised,'transition-start')).status,200);eq(h.kotcRoundProfile(m.s(),m.rr()).mode,'timed');
eq(m.all('KotcMatch').filter(x=>x.round_number===1).length,2);eq(m.all('KotcMatch').filter(x=>x.round_number===1).every(x=>x.status==='completed'),true);
console.log('PASS',n,'combined edge assertions (including incomplete round, no court reaches 11, pause/resume, court reduction after two departures)');
