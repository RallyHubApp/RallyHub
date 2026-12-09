import assert from 'node:assert/strict';
import {forecastTournivalProgress} from '../src/lib/tournivalTiming.js';
const now=Date.UTC(2026,9,17,11,0,0);
for(const courts of [1,2,4,8])for(const playing of [0,1,2,4]){
 const active=Array.from({length:Math.min(courts,playing)},(_,i)=>({id:'playing'+i,status:'playing'}));
 const waiting=Array.from({length:16},(_,i)=>({id:'waiting'+i,status:'waiting'}));
 const result=forecastTournivalProgress({matches:[...active,...waiting],courts,
   minutesPerMatch:8,changeoverMinutes:2,now,venueEndAt:new Date(now+45*60000).toISOString()});
 assert.equal(result.remaining,active.length+waiting.length);
 assert.ok(result.estimatedRemainingMinutes>=0);
 assert.equal(result.courtUtilisationPercent,Math.round(active.length/courts*100));
 assert.ok(result.projectedEndAt);
 if(result.projectedOverrunMinutes>0)assert.ok(result.recoveries.length>0);
}
assert.equal(forecastTournivalProgress({matches:[],courts:4,now}).remaining,0);
assert.throws(()=>forecastTournivalProgress({matches:[],courts:0}));
console.log('TOURNIVAL TIMING GATE PASS: 18 projections, overrun, utilization and input rejection');
const {tournivalForecastDuration,tournivalBookingClock}=await import('../src/lib/tournivalTiming.js');
const samples=[{status:'completed',startedAt:now-600000,finishedAt:now-120000}];
assert.equal(tournivalForecastDuration({matchFormat:'timed_10',matchMinutes:18},samples).minutes,10);
assert.equal(tournivalForecastDuration({matchFormat:'timed_15'},samples).minutes,15);
assert.equal(tournivalForecastDuration({matchFormat:'first_11_by1'},samples).minutes,8);
assert.equal(tournivalForecastDuration({matchFormat:'first_11_by1',matchMinutes:18},[]).minutes,18);
const event={start_date:'2026-12-07',end_date:'2026-12-07',event_start_time:'19:00',event_end_time:'22:00'};
const wall=Date.parse('2026-12-07T19:10:00Z');
const clock=tournivalBookingClock(event,{actualStartedAt:new Date(wall).toISOString()},wall);
assert.equal((Date.parse(clock.deadline)-clock.now)/60000,170);
for(const minutes of [10,15]){
 const matches=[...Array.from({length:4},()=>({status:'playing',startedAt:wall-5*60000})),...Array.from({length:4},()=>({status:'waiting'}))];
 const result=forecastTournivalProgress({matches,courts:4,minutesPerMatch:minutes,changeoverMinutes:3,timed:true,wallNow:wall,now:clock.now,venueEndAt:clock.deadline});
 assert.equal(result.estimatedRemainingMinutes,2*minutes-5+3);
}
console.log('TIMED FORMAT PASS: fixed 10/15 minutes, points-based averages, active remaining time, changeover and fixed booking deadline');
for(const [n,expected] of [[1,18],[5,36],[24,108]]){
 const r=forecastTournivalProgress({matches:Array.from({length:n},()=>({status:'waiting'})),courts:4,minutesPerMatch:15,changeoverMinutes:3,now});
 assert.equal(r.estimatedRemainingMinutes,expected);
}
const finished={status:'Completed',actualStartedAt:new Date(wall).toISOString(),matches:[{status:'completed',finishedAt:wall+120*60000}]};
assert.equal(tournivalBookingClock(event,finished,wall+86400000,true).now,tournivalBookingClock(event,finished,wall+172800000,true).now);
assert.equal(tournivalForecastDuration({rehearsal:true,matchMinutes:15},samples).minutes,15);
console.log('PASS indivisible court workloads, completed rehearsal clock freeze, rehearsal sample exclusion');
const beforeRehearsal=tournivalBookingClock({start_date:'2026-12-10',event_start_time:'19:00',event_end_time:'22:00'},{venueMinutes:150},Date.parse('2026-12-09T15:00:00Z'),true);
if(beforeRehearsal.now!==Date.parse('2026-12-10T19:00:00Z')||beforeRehearsal.deadline!=='2026-12-10T22:00:00.000Z')throw Error('Rehearsal must inherit Thursday booking before commencement');
