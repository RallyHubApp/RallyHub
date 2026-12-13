const fields={A:'teamA',B:'teamB'};

export const courtPairKey=ids=>JSON.stringify(ids.map(String).sort());

export const qualificationCourtSlots=round=>round.courts.flatMap((court,index)=>
 Object.entries(fields).flatMap(([side,field])=>court[field].map((id,i)=>({
  id:[index,side,i].join(':'),participant_id:id,ladder_court_rank:index+1,
  team_side:side,slot_number:i+1,index,field,i,
 }))));

const locked=(round,ids)=>(round.hostLockedPairs||[]).includes(courtPairKey(ids));

export function lockQualificationPair(round,ids){
 if(!Array.isArray(ids)||ids.length!==2)return round;
 const key=courtPairKey(ids);
 if(!round.courts.some(court=>[court.teamA,court.teamB].some(team=>courtPairKey(team)===key)))return round;
 const locks=round.hostLockedPairs||[];
 return {...round,hostLockedPairs:locks.includes(key)?locks.filter(k=>k!==key):[...locks,key]};
}

const editSlots=(round,edits)=>({...round,courts:round.courts.map((court,index)=>{
 const applicable=edits.filter(edit=>edit.slot.index===index);
 if(!applicable.length)return court;
 const next={...court,teamA:[...court.teamA],teamB:[...court.teamB]};
 for(const {slot,id} of applicable)next[slot.field][slot.i]=id;
 return next;
})});

export function swapQualificationSlots(round,first,second){
 if(first===second)return round;
 const slots=qualificationCourtSlots(round),a=slots.find(s=>s.id===first),b=slots.find(s=>s.id===second);
 if(!a||!b)return round;
 const members=slot=>slots.filter(s=>s.index===slot.index&&s.field===slot.field);
 const aTeam=members(a),bTeam=members(b),ids=entries=>entries.map(s=>s.participant_id);
 if(locked(round,ids(aTeam))||locked(round,ids(bTeam))){
  if(a.index===b.index&&a.field===b.field||aTeam.length!==2||bTeam.length!==2)return round;
  return editSlots(round,[...aTeam.map((slot,i)=>({slot,id:bTeam[i].participant_id})),...bTeam.map((slot,i)=>({slot,id:aTeam[i].participant_id}))]);
 }
 return editSlots(round,[{slot:a,id:b.participant_id},{slot:b,id:a.participant_id}]);
}

export function swapQualificationBench(round,slotId,benchId,eligibleIds){
 const slots=qualificationCourtSlots(round),slot=slots.find(s=>s.id===slotId);
 if(!slot||!eligibleIds.includes(benchId)||slots.some(s=>s.participant_id===benchId)||
  locked(round,round.courts[slot.index][slot.field]))return round;
 return editSlots(round,[{slot,id:benchId}]);
}

export function moveQualificationCourt(round,from,to){
 if(!Number.isInteger(from)||!Number.isInteger(to)||from<0||to<0||from>=round.courts.length||to>=round.courts.length||from===to)return round;
 const ordered=[...round.courts],moved=ordered.splice(from,1)[0];ordered.splice(to,0,moved);
 return {...round,courts:ordered.map((match,index)=>({...match,courtNumber:round.courts[index].courtNumber}))};
}
