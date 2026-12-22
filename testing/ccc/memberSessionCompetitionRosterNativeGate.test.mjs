import test from 'node:test';
import assert from 'node:assert/strict';
import {planSessionCompetitionRoster as plan} from '../../base44/shared/memberSessionCompetitionRoster.mjs';
function setup(format='interclub',status='draft',playerIds=['p1','p2']){
 const scope={mode:'yellow',tenantId:'tenant',clubId:'club',rehearsalId:'private'};
 return {scope,handoff:{...scope,format,targetId:'draft',occurrenceId:'session',revision:4,playerIds,selection:'confirmed',side:'club_a'},
 draft:{...scope,id:'draft',format,status,drawStarted:false,playStarted:false,fixtures:[],roster:[],revision:3},sourceRevision:4,targetRevision:3,apply:true};
}
test('real lowercase interclub draft may import',()=>assert.equal(plan(setup()).status,'applied'));
test('empty source never wipes earlier imported roster',()=>{let x=setup('interclub','draft',[]);x.draft.roster=[{playerId:'p1',nativeRosterSource:JSON.stringify(['session','interclub','club_a'])}];x.confirmRemoval=true;assert.equal(plan(x).status,'not_enough_players');});
test('non-draft KOTC cannot sync',()=>assert.equal(plan(setup('kotc','draft')).status,'locked'));
test('repeat import has no duplicates',()=>{let x=setup(),one=plan(x);assert.equal(one.status,'applied');assert.equal(plan({...x,draft:one.next,targetRevision:4}).status,'unchanged');});
test('draft with existing fixtures cannot sync',()=>{let x=setup();x.draft.fixtures=[{id:'m1'}];assert.equal(plan(x).status,'locked');});
