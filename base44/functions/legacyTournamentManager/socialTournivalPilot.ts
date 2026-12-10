import {validateTournivalStateTransition} from './tournivalStateValidation.ts';

/**
 * Private pilot validator; no route, storage binding or caller is shipped.
 * eligibleGuestIds must come from the server-owned guest roster for this event,
 * not from a submitted payload. This v1 pilot has a fixed roster once drawn.
 */
export function validateSocialTournivalPilot(
 previous:any,next:any,eligibleGuestIds:string[]
){
 const fail=(error:string)=>({valid:false,error});
 const eligible=new Set(eligibleGuestIds);
 if(eligible.size<8||eligible.size>24||eligible.size!==eligibleGuestIds.length||
    eligibleGuestIds.some(id=>typeof id!=='string'||!id))
  return fail('Social Tournival needs 8–24 unique event guests.');
 if(!Array.isArray(next?.playerIds)||next.playerIds.length!==eligible.size||
    new Set(next.playerIds).size!==eligible.size||next.playerIds.some((id:string)=>!eligible.has(id)))
  return fail('Draw must use only this event’s guest roster.');
 if(!Number.isInteger(next.numCourts)||next.numCourts<2||next.numCourts>4)
  return fail('The pilot uses two, three or four courts.');
 if(!Number.isInteger(next.qualificationGames)||next.qualificationGames<2||
    next.qualificationGames>6||next.numRounds!==next.qualificationGames||
    eligible.size*next.qualificationGames%4!==0)
  return fail('This choice cannot give every guest the same number of doubles matches.');
 if(![2,4,8].includes(next.knockoutPairs)||next.knockoutPairs*2>eligible.size)
  return fail('Not enough players for this knockout format.');
 const validation=validateTournivalStateTransition(previous,next,{
  playerIds:eligibleGuestIds,allowVariableQualificationWaves:true
 });
 if(!validation.valid||next.rounds.length===0)return validation;
 if(previous?.rounds?.length&&JSON.stringify(previous.rounds)!==JSON.stringify(next.rounds))
  return fail('The saved pilot draw is fixed.');
 const games=new Map(eligibleGuestIds.map(id=>[id,0]));
 const partners=new Set<string>();
 const activeCourts=Math.min(next.numCourts,Math.floor(eligible.size/4));
 const fixtureById=new Map<string,any>();
 for(const [index,wave] of next.rounds.entries()){
  if(wave.roundNumber!==index+1||!wave.courts.length||wave.courts.length>activeCourts)
   return fail('Invalid number of matches in a qualification wave.');
  for(const [order,court] of wave.courts.entries()){
   if(court.courtNumber!==order+1)return fail('Qualification fixture numbers must be unique in a wave.');
   fixtureById.set('qualification:'+wave.roundNumber+':'+(order+1),{wave:wave.roundNumber,order,court});
   for(const team of [court.teamA,court.teamB]){
    const key=JSON.stringify([...team].sort());
    if(partners.has(key))return fail('A qualification partnership repeats.');
    partners.add(key);
    for(const id of team)games.set(id,(games.get(id)||0)+1);
   }
  }
 }
 if([...games.values()].some(count=>count!==next.qualificationGames))
  return fail('Every guest must receive their chosen number of games.');
 if(!Array.isArray(next.matches)||next.matches.length!==fixtureById.size||
    next.matches.some((match:any)=>{
     const fixture=fixtureById.get(match.id);
     return !fixture||match.round!==fixture.wave||match.order!==fixture.order||
      JSON.stringify(match.teamA)!==JSON.stringify(fixture.court.teamA)||
      JSON.stringify(match.teamB)!==JSON.stringify(fixture.court.teamB);
    }))
  return fail('The live court list must match the saved draw.');
 return validation;
}
