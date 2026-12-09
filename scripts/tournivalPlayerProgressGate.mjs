import assert from 'node:assert/strict';
import {nextPlayerStage} from '../src/lib/tournivalPlayerProgress.js';
const live={actualStartedAt:'verified',status:'Group Complete'};
const cup={...live,knockoutState:{bracket:[{stage:'QF'}]}};
assert.equal(nextPlayerStage('registration',live,cup),null);
assert.equal(nextPlayerStage('fixtures',live,cup),null);
assert.equal(nextPlayerStage('live',live,{...cup,actualStartedAt:null}),null);
assert.equal(nextPlayerStage('live',live,cup),'knockout');
assert.equal(nextPlayerStage('knockout',cup,cup),null);
assert.equal(nextPlayerStage('knockout',cup,{...cup,status:'Completed'}),null);
const completed={...cup,status:'Completed',knockoutState:{bracket:[{stage:'Final',result:{winner:'A'}},{stage:'3rd',result:{winner:'B'}}]}};
assert.equal(nextPlayerStage('knockout',cup,completed),'results');
assert.equal(nextPlayerStage('results',completed,completed),null);
console.log('PASS player-link progression: locks, access gates, medal finalisation, and no repeated publication');

assert.equal(nextPlayerStage('fixtures',{drawPreparedAt:'prepared'},{drawPreparedAt:'prepared',actualStartedAt:'started'}),'live');
assert.equal(nextPlayerStage('registration',{},live),null);
import {effectivePlayerStage as yellow} from '../base44/functions/legacyTournamentManager/effectivePlayerStage.ts';
import {effectivePlayerStage as production} from '../base44/functions/tournivalPlayerPortal/effectivePlayerStage.ts';
for(const resolve of [yellow,production]){
 const prepared={drawPreparedAt:'prepared'};
 assert.equal(resolve('fixtures',prepared),'fixtures');
 assert.equal(resolve('fixtures',{...prepared,actualStartedAt:'started'}),'live');
 assert.equal(resolve('registration',{...prepared,actualStartedAt:'started'}),'registration');
 assert.equal(resolve('results',{...prepared,actualStartedAt:'started'}),'results');
}
console.log('PASS shared read boundary: live-equivalent and yellow commencement, registration gate, interrupted publication recovery');
