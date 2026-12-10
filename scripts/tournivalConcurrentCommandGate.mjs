import assert from 'node:assert/strict';
import {applyMatchCommand} from '../src/lib/tournivalMatchCommand.js';
import {generateQualificationFixtures} from '../src/lib/tournivalEngine.js';
import {indexTournivalMatches,scheduleTournivalCourts,verifyCourtIntegrity} from '../src/lib/tournivalScheduler.js';
// Model the elapsed rest without sleeping; keep the same all-scores and CAS checks.
const systemNow=Date.now;let simulatedNow=systemNow();
Date.now=()=>simulatedNow;
try{for(const n of [20,24]){
 const rounds=generateQualificationFixtures(Array.from({length:n},(_,i)=>'p'+i),4,4);
 let state={rounds,numCourts:4,matchFormat:'first_11_by1',matches:scheduleTournivalCourts(indexTournivalMatches(rounds),{courts:4}).matches,results:{}};
 let total=0;while(state.matches.some(m=>m.status!=='completed')){
 let active=state.matches.filter(m=>m.status==='playing');
 while(!active.length){
  const expiry=Math.min(...Object.values(state.restUntil||{}).filter(at=>at>simulatedNow));
  assert.ok(Number.isFinite(expiry),'waiting matches must have a finite recovery deadline');
  simulatedNow=expiry;
  const scheduled=scheduleTournivalCourts(state.matches,{courts:4,restUntil:state.restUntil,at:simulatedNow});
  state={...state,matches:scheduled.matches};active=state.matches.filter(m=>m.status==='playing');
 }
 assert.ok(active.length);
 const starts=active.map(m=>({kind:'start',matchId:m.id,matchRevision:m.revision}));for(const c of starts)state=applyMatchCommand(state,c);
 const scores=state.matches.filter(m=>m.status==='playing').map(m=>({kind:'score',matchId:m.id,matchRevision:m.revision,operationId:'op'+m.id,scoreA:11,scoreB:8}));
 for(const c of scores){state=applyMatchCommand(state,c);assert.equal(applyMatchCommand(state,c),state);assert.throws(()=>applyMatchCommand(state,{...c,operationId:'conflict'}));verifyCourtIntegrity(state.matches,4);total++;}
 }assert.equal(total,n);assert.equal(state.status,'Group Complete');console.log('PASS',n,'players:',total,'scores, duplicate and conflict protection');
}}finally{Date.now=systemNow;}
const {persistMatchCommand}=await import('../src/lib/tournivalMatchCommand.js');
const rounds=generateQualificationFixtures(Array.from({length:20},(_,i)=>'p'+i),4,4);
let shared={revision:0,rounds,numCourts:4,matchFormat:'first_11_by1',matches:scheduleTournivalCourts(indexTournivalMatches(rounds),{courts:4}).matches,results:{}};
let conflicts=0;const io={read:async()=>structuredClone(shared),save:async(next,rev)=>{await Promise.resolve();if(rev!==shared.revision){conflicts++;throw Object.assign(Error('CAS conflict'),{status:409});}shared={...next,revision:rev+1};}};
await Promise.all(shared.matches.filter(m=>m.status==='playing').map(m=>persistMatchCommand({kind:'start',matchId:m.id,matchRevision:m.revision,operationId:'start'+m.id},io)));
await Promise.all(shared.matches.filter(m=>m.status==='playing').map(m=>persistMatchCommand({kind:'score',matchId:m.id,matchRevision:m.revision,operationId:'score'+m.id,scoreA:11,scoreB:7},io)));
assert.equal(shared.matches.filter(m=>m.status==='completed').length,4);assert.ok(conflicts>0);verifyCourtIntegrity(shared.matches,4);console.log('PASS four simultaneous starts and scores;',conflicts,'CAS conflicts recovered');
