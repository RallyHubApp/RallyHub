import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateQualificationFixtures} from '../src/lib/tournivalEngine.js';
import {indexTournivalMatches,scheduleTournivalCourts,startTournivalMatch} from '../src/lib/tournivalScheduler.js';
import {applyLiveQualificationCourts,moveLiveQualificationCourt,qualificationLiveBoard,qualificationLiveLockedTeam,
  qualificationLiveSlots,swapLiveQualificationPlayers,toggleLiveQualificationPair} from '../src/lib/tournivalLiveCourtEditor.js';
import {isOnlyUnstartedQualificationCourtEdit,QUALIFICATION_COURT_EDIT_REASON} from '../base44/shared/tournivalQualificationCourtPermission.js';

function setup(){
 const playerIds=Array.from({length:16},(_,i)=>'p'+i),rounds=generateQualificationFixtures(playerIds,4,2);
 const matches=scheduleTournivalCourts(indexTournivalMatches(rounds),{courts:4,at:1}).matches;
 return {playerIds,rounds,matches:startTournivalMatch(matches,'qualification:1:1',2),results:{},numCourts:4,numRounds:2,
  actualStartedAt:'2026-12-14T20:45:00Z',status:'In Progress',rehearsal:true};
}

test('live two-tap swap, lock, and whole-court move preserve identities and started courts',()=>{
 const state=setup(),board=qualificationLiveBoard(state),slots=qualificationLiveSlots(board);
 const a=slots.find(s=>s.ladder_court_rank===2),b=slots.find(s=>s.ladder_court_rank===3);
 const edit=swapLiveQualificationPlayers(board,a.id,b.id);
 assert.notDeepEqual(edit.matches[1].teamA,board.matches[1].teamA);
 const then=toggleLiveQualificationPair(edit,edit.matches[1].teamA);
 const moved=moveLiveQualificationCourt(then,4,1,2);
 const next=applyLiveQualificationCourts(state,moved);
 assert.deepEqual(next.matches[0],state.matches[0]);
 assert.deepEqual(next.matches.slice(4),state.matches.slice(4));
 assert.deepEqual(next.matches.map(m=>m.id),state.matches.map(m=>m.id));
 assert.strictEqual(next.results,state.results);
 assert.deepEqual(next.rounds[0].courts[1].teamA,edit.matches[1].teamA);
 assert.equal(qualificationLiveLockedTeam(qualificationLiveBoard(next),edit.matches[1].teamA),true);
 assert.equal(next.matches.find(m=>m.id===edit.matches[1].id).court,3);
 assert.equal(isOnlyUnstartedQualificationCourtEdit(state,next,QUALIFICATION_COURT_EDIT_REASON),true);
});

test('guard blocks edits to started matches, stale boards, scores, publication, and grant expansion',()=>{
 const state=setup(),board=qualificationLiveBoard(state),slots=qualificationLiveSlots(board);
 assert.throws(()=>swapLiveQualificationPlayers(board,slots[0].id,slots[4].id),/not started/);
 assert.throws(()=>moveLiveQualificationCourt(board,4,2,0),/already started/);
 const draft=swapLiveQualificationPlayers(board,slots[4].id,slots[8].id);
 assert.throws(()=>applyLiveQualificationCourts({...state,matches:startTournivalMatch(state.matches,'qualification:1:2',3)},draft),/changed/);
 const next=applyLiveQualificationCourts(state,draft);
 for(const changed of [{...next,duprEnabled:true},{...next,playerPublicationStage:'knockout'},{...next,results:{1:{1:{scoreA:11,scoreB:3}}}}]){
  assert.equal(isOnlyUnstartedQualificationCourtEdit(state,changed,QUALIFICATION_COURT_EDIT_REASON),false);
 }
 const forged=next.matches.map((m,i)=>i===0?{...m,teamA:[...m.teamA].reverse(),revision:m.revision+1}:m);
 assert.equal(isOnlyUnstartedQualificationCourtEdit(state,{...next,matches:forged},QUALIFICATION_COURT_EDIT_REASON),false);
 assert.equal(isOnlyUnstartedQualificationCourtEdit(state,next,'other'),false);
});
