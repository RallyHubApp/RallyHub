export function replaceRehearsalPlayer(state, outgoing, incoming) {
 if(!state.rehearsal || state.knockoutState || !state.rounds?.length) throw Error('Replacement is available during rehearsal qualification only');
 if(!state.playerIds.includes(outgoing)||state.playerIds.includes(incoming)||!incoming||(state.withdrawnPlayerIds||[]).includes(outgoing)) throw Error('Invalid replacement');
 const includes=m=>[...m.teamA,...m.teamB].includes(outgoing);
 if(state.matches.some(m=>m.status==='playing'&&includes(m))) throw Error('Finish the active match before replacing this player');
 if(!state.matches.some(m=>m.status==='waiting'&&includes(m))) throw Error('No future fixture to replace');
 const swap=ids=>ids.map(id=>id===outgoing?incoming:id);
 const matches=state.matches.map(m=>m.status==='waiting'&&includes(m)?{...m,teamA:swap(m.teamA),teamB:swap(m.teamB),revision:m.revision+1}:m);
 const rounds=state.rounds.map(r=>({...r,courts:r.courts.map((c,i)=>{
 const m=matches.find(m=>m.round===r.roundNumber&&m.order===i);
 return m?{...c,teamA:m.teamA,teamB:m.teamB}:c;
 }),bench:(r.bench||[]).map(id=>id===outgoing&&matches.some(m=>m.round===r.roundNumber&&m.status==='waiting')?incoming:id)}));
 return {...state,matches,rounds,playerIds:[...state.playerIds,incoming],withdrawnPlayerIds:[...(state.withdrawnPlayerIds||[]),outgoing]};
}
