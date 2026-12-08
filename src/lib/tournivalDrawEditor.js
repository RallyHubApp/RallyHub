export function swapRoundPlayers(rounds,round,a,b){
 return rounds.map(r=>r.roundNumber!==round?r:{...r,courts:r.courts.map(c=>({...c,teamA:c.teamA.map(x=>x===a?b:x===b?a:x),teamB:c.teamB.map(x=>x===a?b:x===b?a:x)}))});
}
export function validateDraw(rounds,ids,games=4){
 const errors=[],partners=new Set(),counts=new Map(ids.map(id=>[id,0]));
 for(const r of rounds){const seen=new Set();for(const c of r.courts){
 for(const team of [c.teamA,c.teamB]){
 if(team.length!==2)errors.push('Invalid team in round '+r.roundNumber);
 const key=JSON.stringify([...team].sort());if(partners.has(key))errors.push('Repeated partnership in round '+r.roundNumber+': '+team.join(' / '));partners.add(key);
 for(const id of team){if(!counts.has(id)||seen.has(id))errors.push('Invalid or duplicate player in round '+r.roundNumber);seen.add(id);counts.set(id,(counts.get(id)||0)+1);}
 }}}
 for(const [id,n] of counts)if(n!==games)errors.push(id+': '+n+' games, expected '+games);
 return errors;
}
