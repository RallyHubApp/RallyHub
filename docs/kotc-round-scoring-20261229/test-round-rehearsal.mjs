import assert from 'node:assert/strict';
import fs from 'node:fs';
import {transformSync} from 'esbuild';
import * as helpers from '../../src/lib/kotcRoundScoring.mjs';
import {webcrypto} from 'node:crypto';
globalThis.crypto??=webcrypto;
const realError=console.error;console.error=(...args)=>{if(!args[1]?.known)realError(...args)};
const root=new URL('./candidate/',import.meta.url);
let now=Date.now(), checks=0, seq=0, stores, entities, fault=null;
const RealDate=Date; class SimDate extends RealDate {constructor(...a){super(...(a.length?a:[now]));}static now(){return now;}}
const clone=structuredClone;
const check=(x,msg)=>{assert.ok(x,msg);checks++};
const equal=(a,b,msg)=>{assert.deepEqual(a,b,msg);checks++};
const match=(row,q)=>Object.entries(q||{}).every(([k,v])=>v&&typeof v==='object'?(('$eq' in v)?JSON.stringify(row[k]??null)===JSON.stringify(v.$eq):('$in' in v)?v.$in.includes(row[k]):false):row[k]===v);
const fresh=()=>{fault=null;stores={};entities=new Proxy({}, {get(_,n){const rows=stores[n]??=[];return {
 filter:async(q={},sort,limit)=>clone(rows.filter(x=>match(x,q)).slice(0,limit??Infinity)),
 list:async()=>clone(rows),
 create:async(x)=>{const row={id:n+'-'+(++seq),...clone(x)};rows.push(row);return clone(row);},
 update:async(id,x)=>{const row=rows.find(r=>r.id===id);if(!row)throw Error('Missing '+n+' '+id);if(fault?.name===n&&fault.predicate({id},x)){const f=fault;fault=null;if(f.after)Object.assign(row,clone(x));throw Error('synthetic legacy transport loss');}Object.assign(row,clone(x));return clone(row);},
 updateMany:async(q,{ $set })=>{if(fault?.name===n&&fault.predicate(q,$set)){const f=fault;fault=null;if(!f.after)throw Error("synthetic transport loss before commit");const found=rows.filter(x=>match(x,q));for(const row of found)Object.assign(row,clone($set));throw Error("synthetic lost acknowledgement after commit");}const found=rows.filter(x=>match(x,q));for(const row of found)Object.assign(row,clone($set));return {updated:found.length};},
 bulkCreate:async(xs)=>Promise.all(xs.map(x=>entities[n].create(x))),
 bulkUpdate:async(xs)=>Promise.all(xs.map(({id,...x})=>entities[n].update(id,x))),
 delete:async(id)=>{const idx=rows.findIndex(x=>x.id===id);if(idx>=0)rows.splice(idx,1);}
 }}})};
const ids={admin:{id:'admin',role:'admin',kotc_role:'super_admin'},host:{id:'host',role:'user'},player:{id:'player',role:'user'},other:{id:'other',role:'user'}};
const api={};
for(const name of ['kotcCommand','startKotcRound','saveKotcScore','prepareKotcNextRound','kotcTimer','kotcPlayerScore','kotcScorer','kotcResultsShare','saveKotcPresetFinish','getKotcV2State','endKotcSession','setKotcPairLock']){
 const src=fs.readFileSync(new URL(name+'.ts.txt',root),'utf8').replace(/^import .*$/gm,'');
 const code=transformSync('export default function wire(Deno,createClientFromRequest,helpers,Date){const {'+Object.keys(helpers).join(',')+'}=helpers;const renderBasicBrandedEmail=()=>{throw Error("email blocked")},requireConfiguredEmailTransport=renderBasicBrandedEmail,sendWithConfiguredEmailTransport=renderBasicBrandedEmail;'+src+'}',{loader:'ts',format:'cjs'}).code;
 const module={exports:{}};new Function('module','exports',code)(module,module.exports);const mod=module.exports;
 mod.default({serve:f=>api[name]=f},req=>({auth:{me:async()=>ids[req.headers.get('x-role')]||null},asServiceRole:{entities},entities}),helpers,SimDate);
}
const scope={tenant_id:'fictional-tenant',club_id:'fictional-club',session_id:'fixture'};
const s=()=>stores.KotcSession[0], rr=()=>stores.KotcRound.find(x=>x.id===s().current_round_id), ms=()=>stores.KotcMatch.filter(x=>x.round_id===rr().id);
const all=(n)=>stores[n]||[];
async function call(n,role,body,status=200){const res=await api[n](new Request('https://isolated.invalid/'+n,{method:'POST',headers:{'content-type':'application/json','x-role':role},body:JSON.stringify({sessionId:'fixture',...body})}));const j=await res.json();equal(res.status,status,n+' '+role+' '+JSON.stringify(body)+' '+JSON.stringify(j));if(status===200)check(j.success!==false&&!j.error,n+' '+JSON.stringify(j));return j;}
const command=(type,role,body={},status=200)=>call('kotcCommand',role,{commandType:type,commandId:'command-'+(++seq),expectedSessionRevision:s().revision,...body},status);
const toggle=(mode,role='host',status=200,rev=rr().proposal_revision)=>command('update_prestart_scoring_mode',role,{roundId:rr().id,expectedProposalRevision:rev,scoringMode:mode},status);
const start=(mode,role='host',status=200,rev=rr().proposal_revision,extra={})=>call('startKotcRound',role,{roundId:rr().id,expectedProposalRevision:rev,commandId:'start-'+(++seq),scoringMode:mode,...extra},status);
const timer=(action,role='host',status=200,extra={})=>call('kotcTimer',role,{roundId:rr().id,action,...extra},status);
const save=(m,a,b,role='host',status=200,extra={})=>call('saveKotcScore',role,{matchId:m.id,expectedMatchRevision:m.revision,commandId:'save-'+(++seq),teamAScore:a,teamBScore:b,...extra},status);
const player=(action,m,extra={},status=200,deviceToken='player-device')=>call('kotcPlayerScore','player',{action,shareToken:'share',deviceToken,matchId:m.id,...extra},status);
const readPublic=()=>call('kotcResultsShare','player',{action:'public_state',token:'share'});
const readAdmin=()=>call('kotcResultsShare','admin',{action:'management_state',token:'share'});
const next=(status=200)=>call('prepareKotcNextRound','host',{fromRoundId:rr().id,fromRoundNumber:rr().round_number,expectedSessionRevision:s().revision,commandId:'next-'+(++seq)},status);
async function seed(people,courts,mode='timed'){
 fresh(); const round='first-round'; now=RealDate.now();
 await entities.KotcSession.create({id:'fixture',tenant_id:scope.tenant_id,club_id:scope.club_id,name:'Private 90 minute rehearsal',tournament_id:'e2e-kotc-tournament',status:'ready',current_round_id:round,current_round_number:1,scoring_mode:mode,score_target:11,win_by_two:false,revision:0,planned_duration_minutes:90,planned_rounds:9,play_minutes:10,changeover_minutes:0,available_court_limit:courts,venue_court_limit:courts,random_seed:'rehearsal',exclude_from_aggregates:true});
 await entities.Tournament.create({id:'e2e-kotc-tournament',tenant_id:scope.tenant_id,status:'Draft',counts_toward_leaderboard:false});
 await entities.KotcScorerToken.create({...scope,token:'legacy-scorer',status:'active'});
 await entities.KotcRound.create({...scope,id:round,round_number:1,status:'proposed',proposal_revision:1,active_court_count:courts,bench_count:people-courts*4});
 await entities.KotcSessionAccess.create({...scope,user_id:'host',status:'active',role:'session_host'});
 await entities.KotcSessionShare.create({...scope,id:'share-id',token:'share',status:'active',scoring_access:'open_players',visible_tabs_json:JSON.stringify(['live','scores','rounds','players','leaderboard'])});
 for(let i=1;i<=people;i++)await entities.KotcSessionParticipant.create({...scope,id:'p'+i,display_name:'Test Player '+i,status:'present',participant_type:'guest',registration_order:i,seed_rank:i,rounds_played:0,fairness_benches:0,consecutive_rounds_played:0,consecutive_court1_rounds:0,court1_rounds:0});
 for(let c=1;c<=courts;c++){const ps=Array.from({length:4},(_,i)=>'p'+((c-1)*4+i+1));await entities.KotcMatch.create({...scope,round_id:round,round_number:1,status:'scheduled',revision:0,ladder_court_rank:c,team_a_participant_ids:ps.slice(0,2),team_b_participant_ids:ps.slice(2)});for(let i=0;i<4;i++)await entities.KotcRoundSlot.create({...scope,round_id:round,round_number:1,ladder_court_rank:c,team_side:i<2?'A':'B',slot_number:i%2+1,participant_id:ps[i]});}
}
if(!process.env.KOTC_BROWSER_HARNESS)for(const [people,courts] of [[4,1],[9,2],[18,4]]){
 await seed(people,courts); const begin=now; const history=[];
 for(let i=1;i<=9;i++){
   const mode=i%2?'timed':'first_court_to_target';
   equal(rr().round_number,i);equal(rr().status,'proposed');equal(s().play_minutes,10);
   await toggle(mode,'player',403);
   const rev=rr().proposal_revision;
   if(i%3===0){await toggle(mode,'admin');equal(helpers.kotcRoundProfile(s(),rr()).mode,mode);await toggle(mode,'host',409,rev);}
   const p=await readPublic();equal(p.current_round.status,'proposed');
   check(!p.timer.running,'proposed round must not show previous clock');
   await player('claim',ms()[0],{},409); // no score before start, including later rounds
   await command('host_claim_score','host',{matchId:ms()[0].id},409);
   await start(mode,'host');equal(helpers.kotcRoundProfile(s(),rr()).mode,mode);equal(s().scoring_mode,'timed');
   await toggle(mode==='timed'?'first_court_to_target':'timed','admin',409);
   await start(mode); // retry/no second start
   const before=await readPublic();equal(before.session.scoring_mode,mode);equal(before.current_round.status,'started');equal(before.current_matches.length,courts);
   if(mode==='timed'){const t=await timer('start');equal(t.state.durationSeconds,600);await timer('pause','host',200,{remainingSeconds:420});await timer('resume','host',200,{remainingSeconds:420});await timer('start');}
   else await timer('start','host',409);
   if(mode!=='timed'){check(!(await readPublic()).timer.running);await command('autosave_score','host',{matchId:ms()[0].id,expectedMatchRevision:0,teamAScore:12,teamBScore:1},400);}
   let m=ms()[0];await player('claim',m);await player('claim',m,{},423,'second-device');
   await save(m,10,8,'host',423);
   if(mode!=='timed')await player('save',m,{teamAScore:12,teamBScore:8,expectedRevision:m.revision},400);
   const a=mode==='timed'?14:11;await player('save',m,{teamAScore:a,teamBScore:8,expectedRevision:m.revision});
   m=ms()[0];await player('claim',m);await player('correct',m,{teamAScore:a,teamBScore:9,expectedRevision:m.revision});equal(ms()[0].team_b_score,9);
   for(const [idx,match] of ms().slice(1).entries()){if(mode!=='timed')await save(match,12,8,'admin',400);await save(match,7,7,'host',400);await save(match,7,7,idx%2?'admin':'host',200,{servingSideAtHorn:'B'});}
   now+=600000;
   const after=await readPublic();equal(after.matches.filter(x=>x.round_number===i).length,courts);check(after.matches.filter(x=>x.round_number===i).every(x=>x.scoring_mode===mode));
   history.push({id:rr().id,profile:rr().scoring_profile_json});
   const admin=await readAdmin();equal(admin.matches.length,i*courts);
   for(const h of history)equal(all('KotcRound').find(r=>r.id===h.id).scoring_profile_json,h.profile);
   if(i<9){await next();equal(rr().status,'proposed');equal(helpers.kotcRoundProfile(s(),rr()).mode,mode);equal(new Set(all('KotcRoundSlot').filter(x=>x.round_id===rr().id).map(x=>x.participant_id)).size,courts*4);}
 }
 equal(now-begin,90*60*1000);await call('endKotcSession','host',{action:'finish',commandId:'end-'+(++seq)});
 equal(s().status,'completed');const final=await readPublic();equal(final.matches.length,9*courts);equal(final.completed_rounds,9);equal(final.finished,true);
 const first=all('KotcMatch').find(m=>m.round_number===1),second=all('KotcMatch').find(m=>m.round_number===2);
 await command('correct_match','admin',{matchId:first.id,expectedMatchRevision:first.revision,teamAScore:15,teamBScore:9,reason:'Synthetic historical correction'});
 await command('correct_match','admin',{matchId:second.id,expectedMatchRevision:second.revision,teamAScore:15,teamBScore:9,reason:'Synthetic invalid historical correction'},400);
 equal(all('KotcMatch').find(m=>m.id===first.id).team_a_score,15);equal(all('KotcMatch').find(m=>m.id===second.id).team_a_score,11);
 console.log('90-minute session passed',people,'players',courts,'courts',9*courts,'matches');
}
if(!process.env.KOTC_BROWSER_HARNESS)console.log('PASS',checks,'assertions across actual staged handlers and SDK-shaped synthetic stores');
export {seed,s,rr,ms,all,api,ids,entities,call,command,readPublic,readAdmin};
export const advanceClock=()=>{now+=600000};

export const injectFault=(name,predicate,after=false)=>{fault={name,predicate,after};};
