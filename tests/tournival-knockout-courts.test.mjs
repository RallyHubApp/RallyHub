import test from 'node:test';
import assert from 'node:assert/strict';
import {planKnockoutCourts} from '../src/lib/tournivalKnockoutCourts.js';
import {proposeSeedOnlyQuarterFinals} from '../src/lib/tournivalKnockoutCourtEditor.js';
import {buildKnockoutState} from '../src/lib/tournivalKnockoutDraft.js';
import {knockoutOperation} from '../base44/functions/tournivalHostAccess/knockoutOperation.ts';

const fixtures=()=>Array.from({length:16},(_,i)=>({id:'s'+(i+1),name:'Seed '+(i+1)}));
const nodes=(s,stage)=>s.knockoutState.bracket.filter(m=>m.stage===stage);
for(const n of [3,4])test(n+' physical courts keep all four quarter-finals and progress to gold and bronze',()=>{
 const field=fixtures();
 const originalSeeds=field.map(p=>p.id);
 const predicted=proposeSeedOnlyQuarterFinals([...field].reverse(),originalSeeds);
 const initial=buildKnockoutState(predicted.pairs,[],predicted.placement);
 let state={numCourts:n,status:'Group Complete',matchFormat:'first_11_by1',knockoutState:initial};
 const op=(kind,matchId,details)=>state=knockoutOperation(state,{kind,matchId,...details},'test-host');
 const plan=()=>planKnockoutCourts(state.knockoutState.bracket,state.knockoutState.currentStage,n);
 const list=nodes(state,'QF');
 assert.deepEqual(list.map(m=>plan().get(m.id)),n===3?[1,2,3,null]:[1,2,3,4]);
 for(const m of list.slice(0,n))op('start',m.id,{court:plan().get(m.id)});
 if(n===3){
  assert.equal(plan().get(list[3].id),null);
  for(const court of [1,2,3,4])assert.throws(()=>op('start',list[3].id,{court}),/Court unavailable/);
 }
 op('result',list[0].id,{scoreA:11,scoreB:6});
 if(n===3){
  assert.equal(plan().get(list[3].id),1);
  op('start',list[3].id,{court:1});
 }
 list.slice(1).forEach(m=>op('result',m.id,{scoreA:11,scoreB:8}));
 assert.deepEqual(nodes(state,'SF').map(m=>[m.pair1.seed,m.pair2.seed]),[[list[0].pair1.seed,list[1].pair1.seed],[list[2].pair1.seed,list[3].pair1.seed]]);
 const semis=nodes(state,'SF');
 semis.forEach(m=>op('start',m.id,{court:plan().get(m.id)}));
 semis.forEach(m=>op('result',m.id,{scoreA:8,scoreB:11}));
 const [final]=nodes(state,'Final'),[bronze]=nodes(state,'3rd');
 assert.deepEqual([final.pair1.seed,final.pair2.seed],semis.map(m=>m.pair2.seed));
 assert.deepEqual([bronze.pair1.seed,bronze.pair2.seed],semis.map(m=>m.pair1.seed));
 for(const m of [final,bronze])op('start',m.id,{court:plan().get(m.id)});
 for(const m of [final,bronze])op('result',m.id,{scoreA:11,scoreB:9});
 assert.equal(state.knockoutState.bracket.filter(m=>m.result).length,8);
 assert.equal(state.knockoutState.bracket.some(m=>m.court>n),false);
});
test('historical scores retain physical courts and no future stage can take a court',()=>{
 const bracket=[{id:'q',stage:'QF',court:3,result:{winner:'A'}},{id:'s',stage:'SF'},{id:'f',stage:'Final'}];
 assert.deepEqual([...planKnockoutCourts(bracket,'SF',3)],[['s',1]]);
 assert.deepEqual([...planKnockoutCourts(bracket,'QF',3)],[['q',3]]);
});
