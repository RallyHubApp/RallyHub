/** Allocate start buttons, not results. Bracket positions aren't physical courts. */
export function planKnockoutCourts(bracket,stage,numberOfCourts){
  const count=Number(numberOfCourts);
  const valid=court=>Number.isInteger(court)&&court>0&&court<=count;
  const occupied=new Set(bracket.filter(m=>m.actualMatchStartedAt!=null&&!m.result).map(m=>Number(m.court)));
  const current=bracket.filter(m=>m.stage===stage||(stage==='Final'&&m.stage==='3rd'));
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
