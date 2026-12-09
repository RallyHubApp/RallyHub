import assert from 'node:assert/strict';
import {operationalRequest} from '../src/lib/tournivalOperationalAdapter.mjs';
import {rehearsalAttendance} from '../base44/functions/legacyTournamentManager/rehearsalAttendance.ts';
const yellow={id:'REHEARSAL-LOCAL',rehearsalEventId:'event'},live={id:'event'};
for(const action of ['tournival_check_in','tournival_registrations','tournival_roster_candidates','tournival_host_candidates','list_tournival_host_links','appoint_tournival_host','revoke_tournival_host_links','tournival_contacts']){
 assert.equal(operationalRequest(live,{action}).action,action);
 assert.ok(operationalRequest(yellow,{action,tournamentId:'other'}).action.startsWith('rehearsal_'));
 assert.equal(operationalRequest(yellow,{action,tournamentId:'other'}).tournamentId,'event');
}
for(const action of ['tournival_withdraw','tournival_payment_reminder','tournival_manual_add','tournival_transfer','create_tournival_host_link','send_email','submit_tournival_uat','update_tournival','spot_prize','create_tournival_registration_link'])assert.throws(()=>operationalRequest(yellow,{action}));
const original={rows:[{id:'a',status:'confirmed',paymentStatus:'simulated',checkedIn:false},{id:'b',status:'pending_payment',paymentStatus:'pending'}],state:{revision:14},checks:{setup:{status:'pass'}}};
const next=rehearsalAttendance(original,'a',true);
assert.equal(next.rows[0].checkedIn,true);assert.equal(original.rows[0].checkedIn,false);assert.deepEqual(next.state,original.state);assert.deepEqual(next.checks,original.checks);assert.throws(()=>rehearsalAttendance(original,'b',true));assert.throws(()=>rehearsalAttendance(original,'unknown',true));assert.equal(rehearsalAttendance(next,'a',false).rows[0].checkedIn,false);
console.log('PASS operational routing, ten blocked live actions, isolated attendance, saved state/check preservation');
