// Transfer the confirmed seed at the same index, never sort or reseed.
function permanentSeedTransfer(state,outgoing,incoming){
 if(!state.seedOrder?.includes(outgoing))return {};
 if(state.seedOrder.includes(incoming))throw Error('Replacement already has a seed');
 return {seedOrder:state.seedOrder.map(id=>id===outgoing?incoming:id)};
}

export function replaceRehearsalPlayer(state, outgoing, incoming) {
 if(!state.rehearsal || state.knockoutState || !state.rounds?.length) throw Error('Replacement is available during rehearsal qualification only');
 if(!state.playerIds.includes(outgoing)||state.playerIds.includes(incoming)||!incoming||(state.withdrawnPlayerIds||[]).includes(outgoing)) throw Error('Invalid replacement');
 const includes=m=>[...m.teamA,...m.teamB].includes(outgoing);
 if(state.matches.some(m=>m.status==='playing'&&m.actualMatchStartedAt!=null&&includes(m))) throw Error('Finish the active match before replacing this player');
 if(!state.matches.some(m=>(m.status==='waiting'||m.status==='playing'&&m.actualMatchStartedAt==null)&&includes(m))) throw Error('No future fixture to replace');
 const swap=ids=>ids.map(id=>id===outgoing?incoming:id);
 const matches=state.matches.map(m=>(m.status==='waiting'||m.status==='playing'&&m.actualMatchStartedAt==null)&&includes(m)?{...m,teamA:swap(m.teamA),teamB:swap(m.teamB),revision:m.revision+1}:m);
 const rounds=state.rounds.map(r=>({...r,courts:r.courts.map((c,i)=>{
 const m=matches.find(m=>m.round===r.roundNumber&&m.order===i);
 return m?{...c,teamA:m.teamA,teamB:m.teamB}:c;
 }),bench:(r.bench||[]).map(id=>id===outgoing&&matches.some(m=>m.round===r.roundNumber&&m.status==='waiting')?incoming:id)}));
 return {...state,...permanentSeedTransfer(state,outgoing,incoming),matches,rounds,playerIds:[...state.playerIds,incoming],withdrawnPlayerIds:[...(state.withdrawnPlayerIds||[]),outgoing]};
}

// Live qualification substitutions use the same immutable fixture projection.
export function replaceQualificationPlayer(state,outgoing,incoming,{games=Infinity,reason='replacement'}={}){
 if(state.knockoutState||!state.rounds?.length||!state.playerIds.includes(outgoing)||!incoming||outgoing===incoming)throw Error('Invalid qualification replacement');
 const includes=(m,id)=>[...m.teamA,...m.teamB].includes(id);
 if(state.matches.some(m=>m.status==='playing'&&m.actualMatchStartedAt!=null&&(includes(m,outgoing)||includes(m,incoming))))throw Error('Resolve active matches first');
 const targets=state.matches.filter(m=>(m.status==='waiting'||m.status==='playing'&&m.actualMatchStartedAt==null)&&includes(m,outgoing)).sort((a,b)=>a.round-b.round||a.order-b.order).slice(0,games);
 if(!targets.length)throw Error('No future fixtures to replace');
 for(const m of targets)if(state.matches.some(x=>x.round===m.round&&includes(x,incoming)))throw Error('Replacement already has a fixture in round '+m.round);
 const keys=new Set(targets.map(m=>m.id)),swap=ids=>ids.map(id=>id===outgoing?incoming:id);
 const matches=state.matches.map(m=>keys.has(m.id)?{...m,teamA:swap(m.teamA),teamB:swap(m.teamB),revision:m.revision+1}:m);
 const rounds=state.rounds.map(r=>({...r,courts:r.courts.map((c,i)=>{const m=matches.find(m=>m.round===r.roundNumber&&m.order===i);return m&&keys.has(m.id)?{...c,teamA:m.teamA,teamB:m.teamB}:c;})}));
 return {...state,...(games===Infinity?permanentSeedTransfer(state,outgoing,incoming):{}),matches,rounds,playerIds:[...new Set([...state.playerIds,incoming])],withdrawnPlayerIds:games===Infinity?[...new Set([...(state.withdrawnPlayerIds||[]),outgoing])]:state.withdrawnPlayerIds||[],rosterHistory:[...(state.rosterHistory||[]),{playerId:outgoing,incoming,action:reason,at:new Date().toISOString()}]};
}
