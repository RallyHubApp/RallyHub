// Explicit allowlist: yellow never forwards a live mutation or delivery request.
export function operationalRequest(tournament,payload){
 if(!tournament.rehearsalEventId)return {...payload,tournamentId:tournament.id};
 const actions={tournival_registrations:'rehearsal_registrations',tournival_check_in:'rehearsal_check_in',tournival_check_in_all:'rehearsal_check_in_all',tournival_roster_candidates:'rehearsal_roster_candidates',tournival_roster_replace:'rehearsal_roster_replace',tournival_host_candidates:'rehearsal_host_candidates',list_tournival_host_links:'rehearsal_list_host_links',appoint_tournival_host:'rehearsal_appoint_host',revoke_tournival_host_links:'rehearsal_revoke_host',tournival_contacts:'rehearsal_contacts',tournival_simulate_payment:'rehearsal_payment'};
 const action=actions[payload.action];
 if(!action)throw Error('Operation not yet simulated in rehearsal; no live request sent');
 return {action,tournamentId:tournament.rehearsalEventId,registrationId:payload.registrationId,registrationIds:payload.registrationIds,checkedIn:payload.checkedIn,outgoing:payload.outgoing,incoming:payload.incoming,expectedRevision:payload.expectedRevision,personId:payload.personId,hostLinkId:payload.hostLinkId};
}
