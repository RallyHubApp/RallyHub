import {buildKnockoutState,knockoutDraftErrors,safeKnockoutFallback} from './tournivalKnockoutDraft.js';

// First draft only: repeat the proven 75:25 seed/qualification blend for a
// full sixteen-player knockout. The host can edit without changing qualifying ranks.
export function proposeFourQuarterFinals(qualifiers,seeds){
 if(qualifiers.length!==16||seeds.length<16)return {pairs:safeKnockoutFallback(qualifiers,seeds),placement:null,locks:[]};
 const index=new Map(seeds.map((id,i)=>[id,i]));
 const position=new Map(qualifiers.map((p,i)=>[p.id,i]));
 if(qualifiers.some(p=>!index.has(p.id)))throw Error('Complete original seed order required');
 const rating=p=>.75*(1-index.get(p.id)/(seeds.length-1))+.25*(1-position.get(p.id)/15);
 const ordered=[...qualifiers].sort((a,b)=>rating(b)-rating(a)||position.get(a.id)-position.get(b.id));
 const matches=Array.from({length:8},(_,i)=>({player1:ordered[i],player2:ordered[15-i]}))
  .sort((a,b)=>(rating(b.player1)+rating(b.player2))-(rating(a.player1)+rating(a.player2))
    ||Math.min(position.get(a.player1.id),position.get(a.player2.id))-Math.min(position.get(b.player1.id),position.get(b.player2.id)))
  .map((p,i)=>({...p,seed:i+1}));
 const pairs=seeds.length===24||knockoutDraftErrors(matches,qualifiers,seeds).length?safeKnockoutFallback(qualifiers,seeds):matches;
 return {pairs,placement:buildKnockoutState(pairs).bracket.map(m=>[m.pair1.seed,m.pair2.seed]),locks:[]};
}

export const quarterFinalSlots=draft=>draft.placement.flatMap((row,court)=>row.flatMap((seed,side)=>{
 const pair=draft.pairs.find(p=>p.seed===seed);
 return ['player1','player2'].map((role,i)=>({id:seed+':'+role,participant_id:pair[role].id,seed,role,
  ladder_court_rank:court+1,team_side:side?'B':'A',slot_number:i+1}));
}));

export function moveQuarterFinalCourt(draft,from,to){
 if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to<0||from>=draft.placement.length||to>=draft.placement.length||from===to)return draft;
 const placement=[...draft.placement];
 const [court]=placement.splice(from,1);placement.splice(to,0,court);
 return {...draft,placement};
}

export function quarterFinalTapSwap(draft,firstId,secondId){
 if(firstId===secondId)return draft;
 const slots=quarterFinalSlots(draft),a=slots.find(s=>s.id===firstId),b=slots.find(s=>s.id===secondId);
 if(!a||!b)return draft;
 if(draft.locks.includes(a.seed)||draft.locks.includes(b.seed)){
  if(a.seed===b.seed)return draft;
  return {...draft,placement:draft.placement.map(row=>row.map(seed=>seed===a.seed?b.seed:seed===b.seed?a.seed:seed))};
 }
 const first=draft.pairs.find(p=>p.seed===a.seed)[a.role],second=draft.pairs.find(p=>p.seed===b.seed)[b.role];
 return {...draft,pairs:draft.pairs.map(p=>({...p,...(p.seed===a.seed?{[a.role]:second}:{}),...(p.seed===b.seed?{[b.role]:first}:{})}))};
}

export function toggleQuarterFinalPair(draft,seed){
 if(!draft.pairs.some(p=>p.seed===seed))return draft;
 return {...draft,locks:draft.locks.includes(seed)?draft.locks.filter(n=>n!==seed):[...draft.locks,seed]};
}
