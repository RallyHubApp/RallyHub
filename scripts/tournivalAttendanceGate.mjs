import assert from 'node:assert/strict';
import {attendanceReadiness} from '../src/lib/tournivalAttendance.mjs';
const state={playerIds:['a','b','c','d'],withdrawnPlayerIds:['d']};
const rows=[{playerId:'a',checkedIn:true,status:'confirmed',paymentStatus:'paid'},{playerId:'b',checkedIn:true,status:'confirmed',paymentStatus:'simulated'},{playerId:'c',checkedIn:false,status:'confirmed',paymentStatus:'paid'}];
assert.deepEqual(attendanceReadiness(state,rows),{total:3,ready:2,missing:['c']});
assert.equal(attendanceReadiness(state,rows.map(r=>({...r,checkedIn:true}))).ready,3);
assert.equal(attendanceReadiness(state,rows.map(r=>({...r,paymentStatus:'pending'}))).ready,0);
assert.throws(()=>attendanceReadiness(state,null));
console.log('PASS attendance counts, withdrawn exclusion, payment eligibility, missing response rejection');
