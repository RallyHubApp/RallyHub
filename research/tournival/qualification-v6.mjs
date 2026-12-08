export function draw(n,seed=8122026){
 const rng=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
 const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){let j=Math.floor(rng()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
 const ids=Array.from({length:n},(_,i)=>i+1),seen=new Set(),opps=new Map(),rounds=[];
 const key=(a,b)=>[a,b].sort((a,b)=>a-b).join(':');
 const strength=t=>.65*(t[0]+t[1])/2+.35*Math.max(...t);
 for(let r=0;r<4;r++){let best;
 for(let t=0;t<20000;t++){
 let matches;
 if(r<2){let bands=Array.from({length:4},(_,i)=>shuffle(ids.slice(i*n/4,(i+1)*n/4)));matches=Array.from({length:n/4},(_,i)=>{let [a,b,c,d]=bands.map(x=>x[i]);return {a:[a,d],b:[b,c]};});}
 else {let pool=r===2?shuffle(ids.slice(0,n/2)).concat(shuffle(ids.slice(n/2))):ids.flatMap((_,i)=>[i+1]);if(r===3){for(let i=0;i<n-1;i++)if(rng()<.55)[pool[i],pool[i+1]]=[pool[i+1],pool[i]];}
 matches=Array.from({length:n/4},(_,i)=>{let [a,b,c,d]=pool.slice(i*4,i*4+4).sort((a,b)=>a-b);return r===2?{a:[a,b],b:[c,d]}:rng()<.5?{a:[a,c],b:[b,d]}:{a:[a,d],b:[b,c]};});}
 let cost=0;for(const m of matches){for(const team of [m.a,m.b])if(seen.has(key(...team)))cost+=10000;for(const a of m.a)for(const b of m.b)cost+=2*(opps.get(key(a,b))||0);let gap=Math.abs(strength(m.a)-strength(m.b));cost+=r<2?4*gap:2*Math.abs(gap-(r===2?2:1));}
 if(!best||cost<best.cost)best={cost,matches};}
 if(best.cost>=10000)throw Error('No unique partner draw');for(const m of best.matches){for(const t of [m.a,m.b])seen.add(key(...t));for(const a of m.a)for(const b of m.b){let k=key(a,b);opps.set(k,(opps.get(k)||0)+1);}}rounds.push(best.matches);
 }return rounds;
}
