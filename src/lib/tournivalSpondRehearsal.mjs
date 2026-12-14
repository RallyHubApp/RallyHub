export function addSpondRehearsalRows(current,imported,capacity){
  const known=new Map(current.map(r=>[r.playerId,r]));
  const next=[...current],seen=new Set();
  for(const p of imported){
    if(!p?.playerId||!p.playerName||seen.has(p.playerId))throw Error('One or more player matches need review.');
    seen.add(p.playerId);
    const old=known.get(p.playerId);
    if(old){
      if(old.status!=='confirmed'||!['paid','not_required','simulated'].includes(old.paymentStatus))throw Error('Review the existing rehearsal status for '+p.playerName+' first.');
      next[next.indexOf(old)]={...old,checkedIn:true};
    }else next.push({id:'rehearsal-spond:'+p.playerId,playerId:p.playerId,name:p.playerName,status:'confirmed',paymentStatus:'simulated',checkedIn:true});
  }
  if(next.filter(x=>['confirmed','pending_payment'].includes(x.status)).length>capacity)throw Error('Too many players for this rehearsal. Adjust the Spond selection.');
  return next;
}

