import {buildKnockoutState,knockoutDraftErrors,safeKnockoutFallback} from './tournivalKnockoutDraft.js';

// First draft only: repeat the proven 75:25 seed/qualification blend for a
// full sixteen-player knockout. The host can edit without changing qualifying ranks.
export function proposeFourQuarterFinals(qualifiers,seeds){
 if(qualifiers.length!==16||seeds.length<16)return {pairs:safeKnockoutFallback(qualifiers,seeds),placement:null,locks:[]};
 const matches=proposeSeedStandingBlendPairs(qualifiers,seeds);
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

// Private rehearsal proposal: standings determine eligibility, and nothing
// in the incoming standings order can decide a partnership or its opponent.
export function proposeSeedOnlyQuarterFinals(qualifiers,seeds){
 const byId=new Map(qualifiers.map(p=>[p.id,p]));
 const number=new Map(seeds.map((id,i)=>[id,i+1]));
 if(qualifiers.length!==16||byId.size!==16||number.size!==seeds.length||qualifiers.some(p=>!number.has(p.id)))throw Error('16 eligible players with original seeds are required.');
 const ranked=seeds.filter(id=>byId.has(id));
 const total=p=>number.get(p.player1.id)+number.get(p.player2.id);
 const pairs=Array.from({length:8},(_,i)=>({player1:byId.get(ranked[i]),player2:byId.get(ranked[15-i])}))
  .sort((a,b)=>total(a)-total(b)||number.get(a.player1.id)-number.get(b.player1.id))
  .map((p,i)=>({...p,seed:i+1}));
 const errors=knockoutDraftErrors(pairs,qualifiers,seeds);
 if(errors.length)throw Error(errors.join(' '));
 // There are only 105 ways to match 8 pairs. Pick the smallest worst
 // opposing seed-total gap, then smallest sum of gaps. Keep 1 and 2 opposite.
 const matchings=left=>left.length===0?[[]]:left.slice(1).flatMap((opponent,i)=>
  matchings(left.filter((_,k)=>k!==0&&k!==i+1)).map(rest=>[[left[0],opponent],...rest]));
 const cost=matches=>{
  const gaps=matches.map(([a,b])=>Math.abs(total(a)-total(b)));
  return Math.max(...gaps)*10000+gaps.reduce((sum,gap)=>sum+gap,0);
 };
 const matches=matchings(pairs).filter(m=>!m.some(row=>row[0].seed===1&&row[1].seed===2))
  .sort((a,b)=>cost(a)-cost(b))[0];
 const one=matches.find(row=>row.some(p=>p.seed===1)),two=matches.find(row=>row.some(p=>p.seed===2));
 return {pairs,placement:[one,...matches.filter(row=>row!==one&&row!==two),two].map(row=>row.map(p=>p.seed)),locks:[]};
}

// The club and Social use the same seed/standings formula at their respective field sizes.
export function proposeSeedStandingBlendPairs(qualifiers,seeds){
 const index=new Map(seeds.map((id,i)=>[id,i]));
 const position=new Map(qualifiers.map((p,i)=>[p.id,i]));
 if(qualifiers.some(p=>!index.has(p.id)))throw Error('Complete original seed order required');
 const last=Math.max(1,qualifiers.length-1);
 const rating=p=>.75*(1-index.get(p.id)/(seeds.length-1))+.25*(1-position.get(p.id)/15);
 const ordered=[...qualifiers].sort((a,b)=>rating(b)-rating(a)||position.get(a.id)-position.get(b.id));
 return Array.from({length:qualifiers.length/2},(_,i)=>({player1:ordered[i],player2:ordered[last-i]}))
  .sort((a,b)=>(rating(b.player1)+rating(b.player2))-(rating(a.player1)+rating(a.player2))
    ||Math.min(position.get(a.player1.id),position.get(a.player2.id))-Math.min(position.get(b.player1.id),position.get(b.player2.id)))
  .map((p,i)=>({...p,seed:i+1}));
}
