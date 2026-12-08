import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateTournivalStateTransition as live} from '../base44/functions/tournivalHostAccess/tournivalStateValidation.ts';
import {validateTournivalStateTransition as rehearsal} from '../base44/functions/legacyTournamentManager/tournivalStateValidation.ts';
import {generateQualificationFixtures} from '../src/lib/tournivalEngine.js';
import {indexTournivalMatches,scheduleTournivalCourts} from '../src/lib/tournivalScheduler.js';
import {applyMatchCommand} from '../src/lib/tournivalMatchCommand.js';
for(const [a,b] of [['tournivalStateValidation.ts','tournivalStateValidation.ts'],['knockoutOperation.ts','knockoutOperation.ts'],['rehearsalHostPermissions.ts','permissions.ts']])assert.equal(readFileSync('base44/functions/legacyTournamentManager/'+a,'utf8'),readFileSync('base44/functions/tournivalHostAccess/'+b,'utf8'));
for(const n of [20,24]){
 const playerIds=Array.from({length:n},(_,i)=>'p'+i),rounds=generateQualificationFixtures(playerIds,4,4);
 let state={playerIds,rounds,numRounds:rounds.length,qualificationGames:4,numCourts:4,matchFormat:'first_11_by1',matches:scheduleTournivalCourts(indexTournivalMatches(rounds),{courts:4}).matches,results:{},status:'In Progress',drawPreparedAt:'test'};
 const check=(before,next)=>{const a=live(before,next,{playerIds}),b=rehearsal(before,next,{playerIds});assert.deepEqual(a,b);assert.equal(a.valid,true,a.error);};check(null,state);
 const m=state.matches.find(m=>m.status==='playing');const start={kind:'start',matchId:m.id,matchRevision:m.revision,operationId:'start'};assert.throws(()=>applyMatchCommand(state,start),/commencement/);state.actualStartedAt='test';let next=applyMatchCommand(state,start);check(state,next);assert.equal(applyMatchCommand(next,start),next);state=next;
 const active=state.matches.find(x=>x.id===m.id);next=applyMatchCommand(state,{kind:'score',matchId:m.id,matchRevision:active.revision,operationId:'score',scoreA:11,scoreB:7});check(state,next);
 const invalid={...next,results:{}};assert.equal(live(next,invalid,{playerIds}).valid,false);assert.deepEqual(live(next,invalid,{playerIds}),rehearsal(next,invalid,{playerIds}));console.log('PASS validator parity, commencement, start replay and score protection:',n);
}
