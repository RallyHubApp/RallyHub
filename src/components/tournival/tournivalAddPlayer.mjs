export function canRegisterClubPlayer(tournament){
 return !!tournament?.id&&!tournament.rehearsalEventId&&['Draft','Registration Open'].includes(tournament.status);
}
export async function registerClubPlayer(tournament,playerId,invoke){
 if(!canRegisterClubPlayer(tournament))throw Error('Registration is closed here; no player was added');
 if(typeof playerId!=='string'||!playerId.trim())throw Error('Select an existing club player');
 const reply=await invoke({action:'tournival_manual_add',tournamentId:tournament.id,playerId,paymentMode:'complimentary'});
 const data=reply?.data;
 if(!data?.success)throw Error(data?.error||'Unable to register player');
 return data;
}
export function displayedRegistrationCapacity(tournament,capacity){
 return Number.isInteger(tournament?.max_players)&&tournament.max_players>0
  ? (Number.isInteger(capacity)&&capacity>0?capacity:tournament.max_players) : null;
}
