// Pure policy. The authenticated server supplies scope, ownership and nowMs from
// trusted records; never bind them to request fields. Persist an apply result with
// a rehearsal-id + revision CAS. On conflict, re-read and re-run this policy.
// The wave-keyed receipt is shared by every host screen and must survive refresh.
export const END_ROUND_EARLY_LABEL='Host Override · End Round Early → Scores';
const fail=(code)=>({kind:'reject',code});
const validId=(id)=>typeof id==='string'&&/^[A-Za-z0-9:_-]{1,120}$/.test(id);
const validTime=(n)=>Number.isSafeInteger(n)&&n>0;
const owns=(record,key)=>Object.hasOwn(record,key);

export function planYellowEndRoundEarly({scope,actor,state,command,nowMs}={}){
 if(scope?.mode!=='yellow_rehearsal'||state?.rehearsal!==true||
    !validId(scope?.rehearsalId)||scope.rehearsalId!==state.rehearsalId)return fail('yellow_only');
 if(actor?.role!=='wave_owner'||!validId(actor?.userId)||actor.userId!==scope.ownerUserId)return fail('owner_only');
 if(command?.confirmed!==true||!validId(command.operationId)||!validId(command.waveId)||
    !Number.isSafeInteger(command.expectedRevision)||command.expectedRevision<0)return fail('invalid_command');
 const ends=state.waveEnds??{};
 const collision=Object.values(ends).find(r=>r?.operationId===command.operationId&&r.waveId!==command.waveId);
 if(collision)return fail('operation_reused');
 if(owns(ends,command.waveId))return {kind:'already_ended',receipt:ends[command.waveId]};
 if(state.revision!==command.expectedRevision)return fail('stale_revision');
 const wave=state.currentWave;
 if(wave?.id!==command.waveId)return fail('not_current_wave');
 if(!/^timed(?:_\d+)?$/.test(wave.format??''))return fail('timed_only');
 if(wave.status!=='playing'||!validTime(wave.startedAtMs)||!validTime(wave.deadlineAtMs)||
    !validTime(nowMs)||nowMs<wave.startedAtMs)return fail('not_playing');
 if(nowMs>=wave.deadlineAtMs)return fail('already_expired');
 const receipt={waveId:wave.id,operationId:command.operationId,endedAtMs:nowMs,
    endedBy:actor.userId,reason:'host_override',timerPhase:'scores'};
 return {kind:'apply',expectedRevision:state.revision,receipt,nextState:{...state,
    revision:state.revision+1,waveEnds:{...ends,[wave.id]:receipt}}};
}

// For host/scorer/hall rendering only. Never derives scores, starts the next wave,
// or emits speech. Play one cue on the controlling screen only after an apply CAS.
export function readYellowWaveEnd(state,waveId){
 return state?.rehearsal===true&&validId(waveId)&&owns(state.waveEnds??{},waveId)
    ?state.waveEnds[waveId]:null;
}
