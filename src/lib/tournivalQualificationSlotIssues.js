import {qualificationCourtSlots} from './tournivalQualificationCourtEditor.js';

// Attach existing fairness findings only to the actual affected slots.
export function qualificationSlotIssues(rounds,issues){
 const flagged=new Map();
 const pairKey=(a,b)=>[a,b].sort().join('|');
 const partners=new Set(issues.filter(x=>x.type==='repeated_partner').map(x=>x.pair));
 const opponents=new Set(issues.filter(x=>x.type==='repeated_matchup').map(x=>x.pair));
 const mark=(round,slot,label,error=false)=>{
  if(!flagged.has(round))flagged.set(round,new Map());
  const marks=flagged.get(round),prior=marks.get(slot.id)??{severity:'advisory',labels:[]};
  const labels=prior.labels.includes(label)?prior.labels:[...prior.labels,label];
  marks.set(slot.id,{severity:error?'error':prior.severity,labels});
 };
 for(const round of rounds){
  const n=round.roundNumber,slots=qualificationCourtSlots(round),appearances=new Map();
  for(const s of slots){if(!appearances.has(s.participant_id))appearances.set(s.participant_id,[]);appearances.get(s.participant_id).push(s);}
  for(const list of appearances.values())if(list.length>1)for(const slot of list)mark(n,slot,'Player appears twice in this round',true);
  round.courts.forEach((_,index)=>{
   const a=slots.filter(s=>s.index===index&&s.team_side==='A');
   const b=slots.filter(s=>s.index===index&&s.team_side==='B');
   for(const team of [a,b])if(team.length===2&&partners.has(pairKey(team[0].participant_id,team[1].participant_id)))
    for(const slot of team)mark(n,slot,'Repeated partner',true);
   for(const left of a)for(const right of b)if(opponents.has(pairKey(left.participant_id,right.participant_id))){
    mark(n,left,'Repeated opponent');mark(n,right,'Repeated opponent');
   }
  });
 }
 return flagged;
}
