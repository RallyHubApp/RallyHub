export function tournivalHostPath(tournament,{preview=false}={}){
 const rehearsalId=tournament.rehearsalEventId;
 const path=rehearsalId?'/tournival/rehearsal/'+encodeURIComponent(rehearsalId)+'/host':'/tournival/host/event_'+encodeURIComponent(tournament.id);
 return preview?path+'?preview=1':path;
}

export async function copyTournivalHostLink(tournament){
 await navigator.clipboard.writeText(location.origin+tournivalHostPath(tournament));
}
