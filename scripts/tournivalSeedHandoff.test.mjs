import test from 'node:test';
import assert from 'node:assert/strict';
import {readTournamentSeedDraft,tournamentSeedDraftKey,liveSeedSource,reconcileRehearsalSeeds,inheritRehearsalSeeds,orderRehearsalRows} from '../src/lib/tournivalSeedHandoff.mjs';
const event={id:'fixture',format:'Tournival',rehearsalEventId:'fixture'};
const ids=Array.from({length:15},(_,i)=>'p'+(i+1)), ranked=[...ids].reverse(),dummy='rehearsal-p16';
test('the normal device draft supplies the fifteen seeds; rehearsal-only players append',()=>{
 const storage=new Map([[tournamentSeedDraftKey(event),JSON.stringify({ids:ranked})]]);
 const readable={getItem:k=>storage.get(k)};
 const draft=readTournamentSeedDraft(readable,event);
 assert.deepEqual(draft.ids,ranked);
 assert.equal(readTournamentSeedDraft(readable,{...event,id:'different'}),null);
 assert.deepEqual(reconcileRehearsalSeeds(liveSeedSource(null,draft),[...ids,dummy]),{seedOrder:[...ranked,dummy],seedOrderConfirmed:false});
});
test('stale yellow drafts do not override the live handoff or a new rehearsal opening',()=>{
 const store={getItem:()=>JSON.stringify({ids:ranked,handoffId:'old'})};
 assert.equal(readTournamentSeedDraft(store,event,true,'new'),null);
 assert.deepEqual(readTournamentSeedDraft(store,event,true,'old').ids,ranked);
});
test('confirmed seeds carry through unchanged; an extra player only requires confirmation',()=>{
 const saved={seedOrder:ranked,seedOrderConfirmed:true};
 assert.deepEqual(reconcileRehearsalSeeds(liveSeedSource(saved,null),ids),{seedOrder:ranked,seedOrderConfirmed:true});
 assert.deepEqual(reconcileRehearsalSeeds(liveSeedSource(saved,null),[...ids,dummy]),{seedOrder:[...ranked,dummy],seedOrderConfirmed:false});
 assert.deepEqual(reconcileRehearsalSeeds(liveSeedSource(saved,{ids}),ids).seedOrder,ids);
 assert.deepEqual(reconcileRehearsalSeeds(liveSeedSource({...saved,rounds:[{}]},{ids}),ids).seedOrder,ranked);
 assert.deepEqual(reconcileRehearsalSeeds(liveSeedSource(saved,{ids:['foreign']}),ids).seedOrder,ranked);
});
test('copy seeds only before the rehearsal draw; retained settings and live roster are unchanged',()=>{
 const state={revision:3,matchFormat:'timed_10',playoffFormat:'compass',rounds:[],seedOrder:ids};
 const source={ids:ranked,confirmed:false};
 const next=inheritRehearsalSeeds(state,source,[...ids,dummy]);
 assert.equal(next.matchFormat,'timed_10');assert.equal(next.playoffFormat,'compass');assert.equal(next.revision,3);
 assert.deepEqual(next.seedOrder,[...ranked,dummy]);assert.deepEqual(state.seedOrder,ids);
 for(const flags of [{rounds:[{id:'m'}]},{drawPreparedAt:'time'},{results:{1:{m:{score:1}}}},{knockoutState:{stage:'Final'}}]){
  const underway={...state,...flags};assert.equal(inheritRehearsalSeeds(underway,source,[...ids,dummy]),underway);
 }
 const rows=[...ids,dummy].map(playerId=>({playerId,checkedIn:false}));
 assert.deepEqual(orderRehearsalRows(rows,source).map(r=>r.playerId),[...ranked,dummy]);
 assert.deepEqual(rows.map(r=>r.playerId),[...ids,dummy]);
});

