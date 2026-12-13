import test from 'node:test';
import assert from 'node:assert/strict';
import {planKnockoutCourts,rearrangeUnstartedKnockoutCourts} from '../src/lib/tournivalKnockoutCourts.js';
import {validateDelegatedTournivalHostEdit as host} from '../base44/functions/tournivalHostAccess/permissions.ts';
import {validateDelegatedTournivalHostEdit as rehearsal} from '../base44/functions/legacyTournamentManager/rehearsalHostPermissions.ts';

const pair=n=>({seed:n,player1:{id:'p'+n+'A',name:'Player '+n+' A'},player2:{id:'p'+n+'B',name:'Player '+n+' B'}});
const m=(id,stage,a,b,extra={})=>({id,stage,pair1:pair(a),pair2:pair(b),label:id,result:null,...extra});
const old=m('Earlier QF','QF',1,5,{court:2,actualMatchStartedAt:20,result:{winner:'A',scoreA:11,scoreB:6}});
function assertMove(before,stage,from,to, expected){
 const original={status:'In Progress',numCourts:4,rehearsal:true,knockoutState:{currentStage:stage,bracket:before},results:{},matches:[]};
 const bracket=rearrangeUnstartedKnockoutCourts(before,stage,4,from,to);
 assert.deepEqual([...planKnockoutCourts(bracket,stage,4)],expected);
 const update={...original,knockoutState:{...original.knockoutState,bracket}};
 assert.equal(host(original,update).valid,true);
 assert.equal(rehearsal(original,update).valid,true);
 assert.deepEqual(bracket.map(({court,...rest})=>rest),before.map(({court,...rest})=>rest));
 for(const field of ['result','refereeScore','pair1','actualMatchStartedAt']){
  const patched=bracket.map((x,i)=>i===1?{...x,[field]:'altered'}:x);
  assert.equal(host(original,{...update,knockoutState:{...update.knockoutState,bracket:patched}}).valid,false);
 }
 assert.equal(host(original,{...update,spotPrize:{live:true}}).valid,false);
 assert.equal(host(original,{...update,knockoutState:{...update.knockoutState,bracket:bracket.map((x,i)=>i===1?{...x,court:5}:x)}}).valid,false);
 return bracket;
}
test('semi-finals move courts without changing who qualified or an earlier result',()=>{
 const before=[old,m('Semi 1','SF',1,2),m('Semi 2','SF',3,4)];
 const after=assertMove(before,'SF',1,3,[['Semi 1',3],['Semi 2',1]]);
 assert.equal(after[0],old);
});
test('final and bronze can trade courts before play but cannot move after start',()=>{
 const final=m('Gold','Final',1,2),bronze=m('Bronze','3rd',3,4);
 assertMove([old,final,bronze],'Final',1,2,[['Gold',2],['Bronze',1]]);
 const active=[old,{...final,actualMatchStartedAt:23,court:1},bronze];
 assert.equal(rearrangeUnstartedKnockoutCourts(active,'Final',2,1,2),active);
 assert.equal(rearrangeUnstartedKnockoutCourts(active,'Final',2,2,1),active);
 assert.equal(rearrangeUnstartedKnockoutCourts(active,'Final',2,2,9),active);
});
test('3 courts preserve fourth quarter-final in its queue',()=>{
 const before=Array.from({length:4},(_,i)=>m('Q'+i,'QF',i*2+1,i*2+2));
 const after=rearrangeUnstartedKnockoutCourts(before,'QF',3,3,1);
 assert.deepEqual([...planKnockoutCourts(after,'QF',3)],[['Q0',2],['Q1',3],['Q2',1],['Q3',null]]);
 assert.equal(after[3],before[3]);
});
