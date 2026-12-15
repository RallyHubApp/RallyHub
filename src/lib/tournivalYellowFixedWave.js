import {qualificationQueue,scheduleTournivalCourts} from './tournivalScheduler.js';
import {tournivalUnavailableIds} from './tournivalRecovery.js';

export const isYellowFixedWave=state=>state?.rehearsal===true&&!state.knockoutState&&/^timed_\d+$/.test(state.matchFormat||'');
// Timed rehearsals do not impose the rolling scheduler's implicit recovery.
// A host-entered duration, including zero, is still authoritative.
export const yellowRecoveryMinutes=state=>isYellowFixedWave(state)&&Number.isInteger(state.restMinutes)&&state.restMinutes>=0&&state.restMinutes<=5?state.restMinutes:0;
const ids=m=>[...(m.teamA||[]),...(m.teamB||[])];

export function yellowFixedWavePlan(state,at=Date.now()){
 if(!isYellowFixedWave(state))return null;
 const matches=state.matches||[], remaining=matches.filter(m=>m.status!=='completed');
 if(!remaining.length)return null;
 const round=Math.min(...remaining.map(m=>m.round));
 const wave=remaining.filter(m=>m.round===round);
 const allStarted=matches.some(m=>m.round===round&&m.actualMatchStartedAt!=null);
 const foreignCourt=remaining.some(m=>m.round!==round&&m.status==='playing');
 const unavailable=tournivalUnavailableIds(state);
 const restUntil=yellowRecoveryMinutes(state)>0?state.restUntil||{}:{};
 const absent=[...new Set(wave.flatMap(ids).filter(id=>unavailable.includes(id)))];
 const resting=[...new Set(wave.flatMap(ids).filter(id=>Number(restUntil[id]||0)>at))];
 const expected=wave.length, occupied=wave.filter(m=>m.status==='playing');
 const wholeRoster=wave.flatMap(ids);
 const deferred=wave.some(m=>m.status==='waiting'&&Number(m.deferredUntilRound||0)>round);
 const invalid=expected>Number(state.numCourts)||wholeRoster.length!==expected*4||new Set(wholeRoster).size!==wholeRoster.length;
 const block=state.paused?'paused':allStarted?'already started':foreignCourt?'another round has assigned courts':invalid?'court or roster mismatch':deferred?'a match was deliberately deferred':absent.length?'player unavailable':resting.length?'player recovery':null;
 const result={round,expected,allocated:occupied.length,assignments:[],matches,block,absent,resting,recoveryUntil:Math.max(0,...resting.map(id=>restUntil[id])),canStart:false};
 if(block)return result;
 if(occupied.length===expected)return {...result,canStart:true};
 const eligible=qualificationQueue(wave,{unavailable,restUntil,at}).filter(m=>m.ready);
 if(eligible.length!==expected-occupied.length)return {...result,block:'waiting for a complete eligible wave'};
 const assigned=scheduleTournivalCourts(wave,{courts:Number(state.numCourts),unavailable,restUntil,at});
 if(assigned.assignments.length!==expected-occupied.length)return {...result,block:'waiting for enough courts'};
 const byId=new Map(assigned.matches.map(m=>[m.id,m]));
 return {...result,assignments:assigned.assignments,matches:matches.map(m=>byId.get(m.id)||m)};
}
