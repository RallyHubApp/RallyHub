// Fixed seed, four distinct round objectives; every player plays once per round.
export function mixedDraw(n,seed=8122026){
 let rnd=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
 const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){let j=Math.floor(rnd()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;};
 const ids=Array.from({length:n},(_,i)=>i+1),seen=new Set(),opp=new Map(),rounds=[];
 const key=(a,b)=>[a,b].sort((a,b)=>a-b).join(':');
 for(let r=0;r<4;r++){
 let best=null;
 for(let t=0;t<12000;t++){
 const bands=Array.from({length:4},(_,i)=>shuffle(ids.slice(i*n/4,(i+1)*n/4)));
 let matches=Array.from({length:n/4},(_,i)=>{let [a,b,c,d]=bands.map(x=>x[i]);return r===0?{a:[a,d],b:[b,c]}:r===1?{a:[a,d],b:[b,c]}:r===2?{a:[a,b],b:[c,d]}:{a:[a,d],b:[b,c]};});
 // Round 3 uses graduated ability: two neighbouring bands per match instead of top vs bottom.
 if(r===2||r===3){let halves=[shuffle(ids.slice(0,n/2)),shuffle(ids.slice(n/2))];let all=halves.flatMap(h=>Array.from({length:Math.floor(h.length/4)},(_,i)=>({a:h.slice(i*4,i*4+2),b:h.slice(i*4+2,i*4+4)})));if(n%8===4){let x=halves.map(h=>h.slice(-2));all.push({a:[x[0][0],x[1][0]],b:[x[0][1],x[1][1]]});}matches=all;}
 let cost=0;for(const m of matches){for(const team of [m.a,m.b])if(seen.has(key(...team)))cost+=10000;for(const a of m.a)for(const b of m.b)cost+=3*(opp.get(key(a,b))||0);const strength=t=>.65*(t[0]+t[1])/2+.35*Math.max(...t);cost+=3*Math.abs(strength(m.a)-strength(m.b));}
 if(!best||cost<best.cost)best={cost,matches};
 }
 if(best.cost>=10000)throw Error('No unique partner draw');for(const m of best.matches){for(const team of [m.a,m.b])seen.add(key(...team));for(const a of m.a)for(const b of m.b){let k=key(a,b);opp.set(k,(opp.get(k)||0)+1);}}rounds.push(best.matches);
 }return rounds;
}
