import {personDisplayName} from './personDisplayName.mjs';

// A confirmed registration query may lag a sporting substitution. Resolve
// names for the actual event IDs, never show an opaque ID on a court card.
export function tournivalHostNames({state,players=[],directory=[],official=[],recent=[],rehearsalRoster=[]}={}){
 const ids=new Set([...(state?.playerIds||[]),...players.map(p=>p.id),...rehearsalRoster.map(p=>p.playerId)]);
 for(const fixture of state?.matches||[]){for(const id of [...(fixture.teamA||[]),...(fixture.teamB||[])])ids.add(id);}
 for(const round of state?.rounds||[]){
  for(const id of round.bench||[])ids.add(id);
  for(const fixture of round.courts||[]){for(const id of [...(fixture.teamA||[]),...(fixture.teamB||[])])ids.add(id);}
 }
 ids.delete(null);ids.delete(undefined);ids.delete('');
 const result=Object.fromEntries([...ids].map(id=>[id,'Player name unavailable']));
 for(const p of [...directory,...official,...players,...recent,...rehearsalRoster.map(r=>({id:r.playerId,full_name:r.name}))]){
  if(!ids.has(p.id))continue;
  const name=typeof p.full_name==='string'?personDisplayName(p.full_name):'';
  if(name&&name!==p.id&&!/^[a-f0-9]{24}$/i.test(name))result[p.id]=name;
 }
 return result;
}
