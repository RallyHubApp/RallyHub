import {createKnockoutBracket} from './tournivalEngine.js';

export function knockoutDraftErrors(pairs, qualifiers, seeds) {
  const members=pairs.flatMap(p=>[p.player1?.id,p.player2?.id]);
  const eligible=new Set(qualifiers.map(p=>p.id));
  const errors=[];
  if(pairs.length!==8||members.length!==16||new Set(members).size!==16||members.some(id=>!eligible.has(id))) {
    errors.push('The draw needs eight partnerships using every qualifier exactly once.');
  }
  const extremes=seeds.filter(id=>eligible.has(id));
  for (const [label, ids] of [['highest',extremes.slice(0,2)],['lowest',extremes.slice(-2)]]) {
    if(ids.length===2&&pairs.some(p=>[p.player1?.id,p.player2?.id].every(id=>ids.includes(id)))) {
      errors.push('The two '+label+' original seeds among the qualifiers must be in separate pairs.');
    }
  }
  return errors;
}

export function swapKnockoutSlots(pairs,a,b){
  if(a.pair===b.pair)return pairs;
  const x=pairs[a.pair]?.[a.slot],y=pairs[b.pair]?.[b.slot];
  if(!x||!y)return pairs;
  return pairs.map((p,i)=>i===a.pair?{...p,[a.slot]:y}:i===b.pair?{...p,[b.slot]:x}:p);
}

export function knockoutMatchPreview(pairs) {
  return createKnockoutBracket(pairs).map((m,index)=>({
    id:m.match+'_'+index,
    stage:m.match.startsWith('QF')?'QF':m.match.startsWith('SF')?'SF':m.match,
    label:'Match '+(index+1),pair1:m.pair1,pair2:m.pair2,result:null
  }));
}

export function qualificationDraftErrors(rounds, ids) {
  const known=new Set(ids), pairing=new Map(), errors=[], roundNumbers=new Set();
  if (rounds.length!==4) errors.push('Four qualification rounds are required.');
  for (const round of rounds) {
    if (!Number.isInteger(round.roundNumber)||round.roundNumber<1||round.roundNumber>4||roundNumbers.has(round.roundNumber)) errors.push('Each round must have a unique number from 1 to 4.');
    roundNumbers.add(round.roundNumber);
    const members=round.courts.flatMap(c=>[...c.teamA,...c.teamB]);
    if (members.length!==ids.length||new Set(members).size!==ids.length||members.some(id=>!known.has(id))) errors.push('Round '+round.roundNumber+' must include every player exactly once.');
    for(const c of round.courts)for(const team of [c.teamA,c.teamB]){
      const key=JSON.stringify([...team].sort());
      if(team.length!==2||team[0]===team[1])errors.push('Round '+round.roundNumber+' must have two distinct players per team.');
      if(pairing.has(key))errors.push('A partnership repeats in rounds '+pairing.get(key)+' and '+round.roundNumber+'.');
      else pairing.set(key,round.roundNumber);
    }
  }
  return [...new Set(errors)];
}

export function qualificationRestartsAllowed(state, publication) {
  return state?.playerIds?.length===20 && state.rounds?.length===4 && publication==='registration' &&
    !state.actualStartedAt && !state.knockoutState && !Object.values(state.results||{}).some(r=>Object.keys(r||{}).length) &&
    !(state.matches||[]).some(m=>m.actualMatchStartedAt!=null||m.result||m.status==='completed');
}

export function swapQualificationSlots(rounds,a,b) {
  if(a.round!==b.round)return rounds;
  const get=slot=>rounds[slot.round]?.courts[slot.match]?.[slot.side]?.[slot.index];
  const x=get(a),y=get(b);
  if(!x||!y||x===y)return rounds;
  return rounds.map((r,i)=>i!==a.round?r:{...r,courts:r.courts.map((c,j)=>{
    if(j!==a.match&&j!==b.match)return c;
    const update=(team,side)=>team.map((id,k)=>j===a.match&&k===a.index&&side===a.side?y:j===b.match&&k===b.index&&side===b.side?x:id);
    return {...c,teamA:update(c.teamA,'teamA'),teamB:update(c.teamB,'teamB')};
  })});
}
