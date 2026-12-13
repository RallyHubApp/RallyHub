import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {advanceTournivalCompass,compassKnockoutComplete,isTournivalKnockoutStageMatch,tournivalCompassSetupError} from '../src/lib/tournivalCompass.js';
export const pair=n=>({seed:n,player1:{id:'p'+n+'a',name:'P'+n+' A'},player2:{id:'p'+n+'b',name:'P'+n+' B'}});
export const draft={playoffFormat:'compass',currentStage:'QF',bracket:[0,1,2,3].map(i=>({id:'Q'+i,label:'Quarter-final '+(i+1),stage:'QF',pair1:pair(i*2+1),pair2:pair(i*2+2),court:i+1,result:null}))};
const countPlayers=current=>new Set(current.flatMap(x=>[x.pair1.player1.id,x.pair1.player2.id,x.pair2.player1.id,x.pair2.player2.id])).size;
const played=(k,winners,n=winners.length)=>k.bracket.map((m,i)=>{
 if(!isTournivalKnockoutStageMatch(m,k.currentStage))return m;
 const idx=k.bracket.slice(0,i).filter(x=>isTournivalKnockoutStageMatch(x,k.currentStage)).length;
 return idx>=n?m:{...m,result:{winner:winners[idx],scoreA:winners[idx]==='A'?10:6,scoreB:winners[idx]==='B'?10:6}};
});
test('frontend and backend run the same Compass progression',async()=>{
 const copies=await Promise.all(['../src/lib/tournivalCompass.js','../base44/shared/tournivalCompass.js'].map(x=>readFile(new URL(x,import.meta.url),'utf8')));
 assert.equal(...copies);
});
test('Compass is an opt-in eight-pair four-court mode',()=>{
 assert.equal(tournivalCompassSetupError({playoffFormat:'standard',numCourts:2,players:8,knockoutPairs:4}),'');
 assert.equal(tournivalCompassSetupError({playoffFormat:'compass',numCourts:4,players:16,knockoutPairs:8}),'');
 assert.match(tournivalCompassSetupError({playoffFormat:'compass',numCourts:4,players:15,knockoutPairs:8}),/16/);
 assert.match(tournivalCompassSetupError({playoffFormat:'compass',numCourts:3,players:16,knockoutPairs:8}),/four courts/);
});
test('all eight pairs keep playing for three waves; every side has correct opponents',()=>{
 assert.equal(advanceTournivalCompass(draft,played(draft,['A','B','B','A'],3)).currentStage,'QF');
 const sf=advanceTournivalCompass(draft,played(draft,['A','B','B','A']));
 assert.equal(sf.currentStage,'SF');
 assert.deepEqual(sf.bracket.slice(4).map(m=>[m.court,m.pair1.seed,m.pair2.seed]),[[1,1,4],[2,6,7],[3,2,3],[4,5,8]]);
 assert.equal(countPlayers(sf.bracket.slice(4)),16);
 assert.equal(advanceTournivalCompass(sf,played(sf,['A','B','B','A'],3)).currentStage,'SF');
 const finals=advanceTournivalCompass(sf,played(sf,['A','B','B','A']));
 assert.equal(finals.currentStage,'Final');
 assert.deepEqual(finals.bracket.slice(8).map(m=>[m.court,m.stage,m.pair1.seed,m.pair2.seed]),
  [[1,'Final',1,7],[2,'3rd',4,6],[3,'5th',3,5],[4,'7th',2,8]]);
 assert.equal(countPlayers(finals.bracket.slice(8)),16);
 assert.equal(compassKnockoutComplete({...finals,bracket:played(finals,['A','B','B','A'],3)}),false);
 assert.equal(compassKnockoutComplete({...finals,bracket:played(finals,['A','B','B','A'])}),true);
 assert.equal(draft.bracket[0].result,null);
});
