export function reportReference({id,type,incident_at}){
 const prefix=type==='hazard'?'HAZ':'INC';
 const date=Number.isFinite(Date.parse(incident_at))?new Date(incident_at).toISOString().slice(0,10).replaceAll('-',''):'UNDATED';
 return prefix+'-'+date+'-'+String(id||'').slice(-6).toUpperCase();
}
