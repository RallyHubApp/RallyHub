// Pure seeded draw optimiser. Four-player matches; no network or persistence.
export function optimiseQualification(ids, courts, games=4, attempts=2500) {
 const n=ids.length;
 if(n<4 || new Set(ids).size!==n || !Number.isInteger(courts)||courts<1||!Number.isInteger(games)||games<1||games>=n||n*games%4) throw Error('Equal qualification schedule is not feasible for these inputs');
 let seed=87321; const random=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
 const shuffle=a=>{for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
 const key=(a,b)=>Math.min(a,b)*n+Math.max(a,b);
 let best;
 for(let trial=0;trial<attempts;trial++){
  const remaining=Array(n).fill(games), partners=new Set(), opp=new Map(), rounds=[], ps=Array(n).fill(0), os=Array(n).fill(0);
  let gaps=0,max=0,repeats=0,same=0,failed=false;
  while(remaining.some(x=>x)){
   const active=shuffle(Array.from({length:n},(_,i)=>i).filter(i=>remaining[i]>0)).sort((a,b)=>remaining[b]-remaining[a]);
   const count=Math.min(courts,Math.floor(active.length/4),Math.floor(remaining.reduce((a,b)=>a+b,0)/4))*4;
   if(!count){failed=true;break}
   const pool=active.slice(0,count).sort((a,b)=>a-b), teams=[];
   while(pool.length){
    const a=pool.shift();const options=pool.filter(b=>!partners.has(key(a,b))).map(b=>({b,c:((a<n/2)===(b<n/2)?30:0)+Math.abs(a+b-(n-1))+random()*12}));
    options.sort((a,b)=>a.c-b.c);if(!options.length){failed=true;break}
    const b=options[0].b;pool.splice(pool.indexOf(b),1);teams.push([a,b]);partners.add(key(a,b));ps[a]+=b;ps[b]+=a;same+=Number((a<n/2)===(b<n/2));
   }
   if(failed)break;
   const matches=[];
   while(teams.length){
    const a=teams.shift();const cost=b=>Math.abs(a[0]+a[1]-b[0]-b[1])*4+a.reduce((s,x)=>s+b.reduce((t,y)=>t+(opp.get(key(x,y))||0),0),0)*5;
    teams.sort((b,c)=>cost(b)-cost(c));const b=teams.shift(),d=Math.abs(a[0]+a[1]-b[0]-b[1]);gaps+=d;max=Math.max(max,d);
    for(const x of a)for(const y of b){const k=key(x,y);repeats+=opp.get(k)||0;opp.set(k,(opp.get(k)||0)+1);os[x]+=y;os[y]+=x}
    for(const x of [...a,...b])remaining[x]--;
    matches.push([a,b]);
   }
   rounds.push(matches);
  }
  if(failed)continue;
  const variance=(v,scale)=>v.reduce((s,x,i)=>s+(x/scale-(i<n/2? (3*n-2)/4:(n-2)/4))**2,0);
  const score=same*1000+gaps*5+max*12+repeats*8+variance(ps,games)*.5+os.reduce((s,x)=>s+(x/(2*games)-(n-1)/2)**2,0)*.5+rounds.length*10;
  if(!best||score<best.score)best={score,rounds,gaps,max,repeats,same};
 }
 if(!best)throw Error('No valid unique-partner draw found; change configuration or retry with more search attempts');
 return {...best,rounds:best.rounds.map((matches,i)=>{const courts=matches.map(([a,b],j)=>({courtNumber:j+1,teamA:a.map(k=>ids[k]),teamB:b.map(k=>ids[k])}));const active=new Set(courts.flatMap(c=>[...c.teamA,...c.teamB]));return {roundNumber:i+1,courts,bench:ids.filter(x=>!active.has(x))}})};
}
