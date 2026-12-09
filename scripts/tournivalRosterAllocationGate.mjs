import assert from 'node:assert/strict';
import {replaceQualificationPlayer,replaceRehearsalPlayer} from '../src/lib/tournivalRosterRehearsal.js';
const allocated={id:'a',round:1,order:0,status:'playing',court:1,startedAt:123,actualMatchStartedAt:null,teamA:['out','b'],teamB:['c','d'],revision:1};
const completed={...allocated,id:'b',round:2,status:'completed',actualMatchStartedAt:124,result:{scoreA:11,scoreB:4}};
const waiting={...allocated,id:'c',round:3,status:'waiting',court:null};
const state={rehearsal:true,playerIds:['out','b','c','d'],matches:[allocated,completed,waiting],rounds:[allocated,completed,waiting].map(m=>({roundNumber:m.round,courts:[{teamA:m.teamA,teamB:m.teamB}]}))};
for(const replace of [replaceQualificationPlayer,replaceRehearsalPlayer]){
 const next=replace(state,'out','in');
 assert.deepEqual(next.matches[0].teamA,['in','b']);
 assert.equal(next.matches[0].court,1);
 assert.deepEqual(next.matches[1],completed);
 assert.deepEqual(next.matches[2].teamA,['in','b']);
 assert.deepEqual(state.matches[0].teamA,['out','b']);
 assert.throws(()=>replace({...state,matches:[{...allocated,actualMatchStartedAt:125},completed,waiting]},'out','in'));
 assert.throws(()=>replace({...state,matches:[completed]},'out','in'));
}
console.log('PASS both replacement paths: allocated unstarted, waiting, completed immutable, actual start blocked, completed-only blocked');
import {readFileSync} from 'node:fs';
assert.equal(readFileSync('src/lib/tournivalRosterRehearsal.js','utf8'),readFileSync('base44/functions/legacyTournamentManager/rosterReplacement.js','utf8'));
console.log('PASS client/backend replacement source parity');
