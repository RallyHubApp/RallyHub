// Explicit allowlist: yellow never forwards a live mutation or delivery request.
export function operationalRequest(tournament,payload){
 if(!tournament.rehearsalEventId)return {...payload,tournamentId:tournament.id};
 const actions={tournival_registrations:'rehearsal_registrations',tournival_check_in:'rehearsal_check_in',tournival_roster_candidates:'rehearsal_roster_candidates',tournival_roster_replace:'rehearsal_roster_replace'};
 const action=actions[payload.action];
 if(!action)throw Error('Operation not yet simulated in rehearsal; no live request sent');
 return {action,tournamentId:tournament.rehearsalEventId,registrationId:payload.registrationId,checkedIn:payload.checkedIn,outgoing:payload.outgoing,incoming:payload.incoming,expectedRevision:payload.expectedRevision};
}
