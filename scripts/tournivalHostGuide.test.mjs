import test from 'node:test';
import assert from 'node:assert/strict';
import {proposeTournivalHostSetup,eligiblePlanCount,usableDoublesCourts} from '../base44/shared/tournivalHostGuide.js';
const booking={availableCourts:4,venueMinutes:90,changeoverMinutes:2};
test('15 players fill three courts; five rounds means four games and one sit-out each',()=>{
 const setup=proposeTournivalHostSetup({...booking,actualPlayers:15});
 assert.equal(setup.usableCourts,3);assert.equal(setup.spareCourts,1);assert.equal(setup.bench,3);
 assert.deepEqual(setup.primary,{kind:'kotc',courts:3,rounds:5,matchMinutes:10,minGames:4,maxGames:4,totalMinutes:83,spareMinutes:7});
 assert.equal(usableDoublesCourts(15,4)*4,12);
});
test('16 in 90 min fits two qualifiers and full Compass; three qualifiers require standard semis instead',()=>{
 const setup=proposeTournivalHostSetup({...booking,actualPlayers:16});
 assert.equal(setup.primary.playoffFormat,'compass');
 assert.equal(setup.primary.qualification,2);assert.equal(setup.primary.knockoutWaves,3);
 assert.equal(setup.primary.totalMinutes,88);assert.equal(setup.primary.outAfterQualification,0);
 assert.equal(setup.alternate.playoffFormat,'standard');
 assert.equal(setup.alternate.qualification,3);assert.equal(setup.alternate.knockoutPairs,4);
 assert.equal(setup.alternate.outAfterQualification,8);assert.equal(setup.alternate.totalMinutes,88);
});
test('what-if count stays separate; three available courts cannot recommend full Compass',()=>{
 const plan=proposeTournivalHostSetup({...booking,actualPlayers:15,planningPlayers:16});
 assert.equal(plan.actualPlayers,15);assert.equal(plan.players,16);assert.equal(plan.hypothetical,true);
 const three=proposeTournivalHostSetup({...booking,availableCourts:3,actualPlayers:16});
 assert.notEqual(three.primary.playoffFormat,'compass');
 assert.ok(three.primary.totalMinutes<=90);
});
test('player count excludes waitlists and unpaid live registrations, and only counts yellow check-ins',()=>{
 const live=[{player_id:'a',registration_status:'confirmed',payment_status:'not_required'},
  {player_id:'a',registration_status:'confirmed',payment_status:'paid'},{player_id:'b',registration_status:'waitlisted',payment_status:'paid'},
  {player_id:'c',registration_status:'confirmed',payment_status:'pending'}];
 const yellow=[{playerId:'a',status:'confirmed',paymentStatus:'simulated',checkedIn:true},
  {playerId:'b',status:'confirmed',paymentStatus:'paid',checkedIn:false},
  {playerId:'c',status:'withdrawn',paymentStatus:'paid',checkedIn:true}];
 assert.equal(eligiblePlanCount(live),1);assert.equal(eligiblePlanCount(yellow,{rehearsal:true}),1);
});

