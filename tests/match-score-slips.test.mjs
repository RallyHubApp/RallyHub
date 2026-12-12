import {test} from 'node:test';
import assert from 'node:assert/strict';
import {matchSlipPages,tournivalMatchSlips,interclubMatchSlips} from '../src/lib/matchScoreSlips.mjs';
test('exactly sixteen per page, with no trailing blank page',()=>{
 for (const [size,expected] of [[0,[]],[1,[1]],[16,[16]],[20,[16,4]],[32,[16,16]],[49,[16,16,16,1]]]){
   const rows=Array.from({length:size},(_,i)=>i);
   const pages=matchSlipPages(rows);
   assert.deepEqual(pages.map(page=>page.length),expected);
   assert.deepEqual(pages.flat(),rows);
 }
});
test('Tournival uses current replacements, not stale original draws or made-up courts',()=>{
 const state={rounds:[{roundNumber:1,courts:[{courtNumber:2,teamA:['old','a'],teamB:['b','c']},{courtNumber:3,teamA:['d','e'],teamB:['f','g']}]}],matches:[{id:'m1',round:1,order:0,teamA:['new','a'],teamB:['b','c'],court:1},{id:'m2',round:1,order:1,court:null}]};
 const rows=tournivalMatchSlips(state,{old:'Old Player',new:'New Player',a:'Aoibhín Ní Mhaoileachlainn',b:'Liam O’Connor',c:'Cian Byrne'});
 assert.equal(rows.length,2);
 assert.deepEqual(rows[0].a,['New Player','Aoibhín Ní Mhaoileachlainn']);
 assert.equal(rows[0].assignedCourt,1);
 assert.equal(rows[1].assignedCourt,null);
 assert.doesNotMatch(JSON.stringify(rows),/Old Player/);
});
test('Tournival prints only named knockout fixtures, never player IDs as display names',()=>{
 const unlabelled='6b1c01dc00702b7dd2a2978c';
 const pair1={player1:{id:'a',name:unlabelled},player2:{id:'b',name:'Ben'}};
 const pair2={player1:{id:'c',name:'Conor'},player2:{id:'d',name:'Darragh'}};
 const rows=tournivalMatchSlips({knockoutState:{bracket:[{id:'F1',label:'Gold final',stage:'Final',pair1,pair2,court:2},{id:'B1',stage:'3rd',pair1,pair2:null}]}},{b:'Ben Foley'});
 assert.equal(rows.length,1);
 assert.deepEqual(rows[0].a,['','Ben Foley']);
 assert.equal(rows[0].assignedCourt,2);
});
test('Interclub uses recorded match number and order and includes only playable named showcase',()=>{
 const input=[
  {id:'m5',round_number:3,court_number:1,match_number:5,status:'scheduled',club_a_names:['Aisling O’Shea'],club_b_names:['Cian Byrne']},
  {id:'m1',round_number:1,court_number:1,match_number:1,status:'completed',club_a_names:['Aoife Kelly'],club_b_names:['Dara Nolan']},
  {id:'drop',round_number:1,court_number:2,match_number:2,status:'not_played'},
  {id:'outside',round_number:4,court_number:1,match_number:8,status:'scheduled'},
  {id:'show',round_number:5,court_number:1,match_number:9,status:'scheduled',is_showcase:true,club_a_names:['Ada Grant'],club_b_names:['Jim Hart']},
  {id:'empty-preview',is_showcase:true,club_a_names:[],club_b_names:[]}
 ];
 const rows=interclubMatchSlips(input,3,n=>n.split(' ')[0]);
 assert.deepEqual(rows.map(r=>r.ref),['Match 01','Match 05','Match 09']);
 assert.deepEqual(rows.map(r=>r.stage),['Round 1','Round 3','Showcase']);
 assert.deepEqual(rows[0].a,['Aoife']);
 assert.equal(input[0].id,'m5');
});
