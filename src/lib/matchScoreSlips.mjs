import { personDisplayName } from './personDisplayName.mjs';

export const MATCH_SLIPS_PER_PAGE = 16;
export function matchSlipPages(items) {
  return Array.from({length:Math.ceil(items.length/MATCH_SLIPS_PER_PAGE)},(_,i)=>
    items.slice(i*MATCH_SLIPS_PER_PAGE,(i+1)*MATCH_SLIPS_PER_PAGE));
}

const positive = value => Number.isInteger(Number(value)) && Number(value)>0 ? Number(value) : null;
const inactive = new Set(['not_played','cancelled','canceled','void','bye']);
const lineName = value => typeof value==='string' && !/^[a-f0-9]{24}$/i.test(value.trim()) ? personDisplayName(value) : '';
const sideNames = items => (Array.isArray(items)?items:[]).map(lineName);
const stableRound = (a,b) => a.round-b.round || a.order-b.order;
const pad = n => String(n).padStart(2,'0');

export function tournivalMatchSlips(state,names={}) {
  const fixtures=new Map();
  for(const round of state?.rounds||[]){
    (round.courts||[]).forEach((m,order)=>fixtures.set(round.roundNumber+':'+order,{...m,round:round.roundNumber,order}));
  }
  for(const m of state?.matches||[]){
    if(positive(m.round)&&Number.isInteger(m.order)&&m.order>=0){
      const key=m.round+':'+m.order;
      fixtures.set(key,{...fixtures.get(key),...m});
    }
  }
  const lookup = id => Object.hasOwn(names,id) ? names[id] : '';
  const qualifications = [...fixtures.values()].sort(stableRound).filter(m=>!inactive.has(m.status)).map(m=>({
    key:'qualification:'+m.round+':'+m.order,ref:'Q'+m.round+'.'+(m.order+1),stage:'Round '+m.round,
    assignedCourt:positive(m.completedCourt??m.court),
    a:sideNames(m.teamA?.map(lookup)),b:sideNames(m.teamB?.map(lookup)),
  }));
  const stages = {QF:'Quarter-final',SF:'Semi-final',Quarter:'Quarter-final',Semi:'Semi-final',Final:'Final','3rd':'Bronze play-off'};
  const players = pair => [pair?.player1,pair?.player2];
  const knockouts = (state?.knockoutState?.bracket||[]).filter(m=>
    !inactive.has(m.status)&&players(m.pair1).every(p=>p?.id)&&players(m.pair2).every(p=>p?.id)).map((m,i)=>{
      const stage=stages[m.stage]||'Knockout';
      return {key:'knockout:'+(m.id||i),ref:String(m.label||m.id||stage),stage,
        assignedCourt:positive(m.completedCourt??m.court),
        a:sideNames(players(m.pair1).map(p=>lookup(p.id)||p.name)),
        b:sideNames(players(m.pair2).map(p=>lookup(p.id)||p.name))};
    });
  return [...qualifications,...knockouts];
}

export function interclubMatchSlips(matches=[],plannedRounds, displayName=n=>n) {
  const limit=positive(plannedRounds)||Infinity;
  return matches.filter(m=>!inactive.has(m.status)&&
    (m.is_showcase ? m.club_a_names?.length&&m.club_b_names?.length : positive(m.round_number)&&Number(m.round_number)<=limit))
    .sort((a,b)=>Number(!!a.is_showcase)-Number(!!b.is_showcase)||Number(a.round_number)-Number(b.round_number)||Number(a.court_number)-Number(b.court_number))
    .map((m,i)=>({key:String(m.id||i),ref:'Match '+pad(positive(m.match_number)||i+1),stage:m.is_showcase?'Showcase':'Round '+m.round_number,
      assignedCourt:positive(m.court_number),a:sideNames(m.club_a_names?.map(displayName)),b:sideNames(m.club_b_names?.map(displayName))}));
}
