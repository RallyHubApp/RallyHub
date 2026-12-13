import {isTournivalKnockoutStageMatch} from './tournivalCompass.js';

/** Allocate start buttons, not results. Bracket positions aren't physical courts. */
export function planKnockoutCourts(bracket,stage,numberOfCourts){
  const count=Number(numberOfCourts);
  const valid=court=>Number.isInteger(court)&&court>0&&court<=count;
  const occupied=new Set(bracket.filter(m=>m.actualMatchStartedAt!=null&&!m.result).map(m=>Number(m.court)));
  const current=bracket.filter(m=>isTournivalKnockoutStageMatch(m,stage));
  const assignments=new Map();
  const waiting=[];
  for(const [index,match] of current.entries()){
    if(match.result||match.actualMatchStartedAt!=null){
      assignments.set(match.id,valid(Number(match.court))?Number(match.court):null);
      continue;
    }
    const preferred=Number(match.court)||index+1;
    if(valid(preferred)&&!occupied.has(preferred)){
      assignments.set(match.id,preferred);
      occupied.add(preferred);
    }else{
      waiting.push(match);
    }
  }
  for(const match of waiting){
    let court=null;
    for(let n=1;n<=count;n++){if(!occupied.has(n)){court=n;break;}}
    if(court!=null)occupied.add(court);
    assignments.set(match.id,court);
  }
  return assignments;
}

// Order only the physical slots. Pair identities, results, start times and
// bracket positions never move with the court number.
export function rearrangeUnstartedKnockoutCourts(bracket,stage,count,from,to){
 if(!Number.isInteger(count)||count<1||![from,to].every(n=>Number.isInteger(n)&&n>=1&&n<=count)||from===to)return bracket;
 const assignments=planKnockoutCourts(bracket,stage,count);
 const active=new Set(bracket.filter(m=>m.actualMatchStartedAt!=null&&!m.result).map(m=>Number(m.court)));
 if(active.has(from)||active.has(to))return bracket;
 const ready=bracket.filter(m=>assignments.get(m.id)!=null&&!m.result&&!m.refereeScore&&m.actualMatchStartedAt==null);
 const blocked=new Set(bracket.filter(m=>m.refereeScore&&!m.result).map(m=>assignments.get(m.id)).filter(Boolean));
 if(blocked.has(from)||blocked.has(to))return bracket;
 const courts=Array.from({length:count},(_,i)=>i+1).filter(n=>!active.has(n)&&!blocked.has(n));
 const byCourt=new Map(ready.map(m=>[assignments.get(m.id),m.id]));
 if(!byCourt.has(from))return bracket;
 const order=courts.map(n=>byCourt.get(n)||null);
 const [moved]=order.splice(courts.indexOf(from),1);
 order.splice(courts.indexOf(to),0,moved);
 const selected=new Map(order.flatMap((id,i)=>id?[[id,courts[i]]]:[]));
 return bracket.map(m=>selected.has(m.id)&&m.court!==selected.get(m.id)?{...m,court:selected.get(m.id)}:m);
}
