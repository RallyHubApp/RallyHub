export function optimize(players,{seedWeight=.5,performanceWeight=.35,difficultyWeight=.15,maxGap=.22}={}){
 const merit=p=>seedWeight*p.ability+performanceWeight*p.performance+difficultyWeight*p.difficulty;
 const order=[...players].sort((a,b)=>merit(b)-merit(a)||a.seed-b.seed);
 const original=[...players].sort((a,b)=>a.seed-b.seed);
 const forbidden=(a,b)=>[original.slice(0,2),original.slice(-2)].some(x=>x.includes(a)&&x.includes(b));
 const rating=p=>.8*p.ability+.2*merit(p);
 const strength=(a,b)=>.65*(rating(a)+rating(b))/2+.35*Math.min(rating(a),rating(b));
 const edges=order.slice(0,8).map(a=>order.slice(8).map(b=>forbidden(a,b)?null:{a,b,strength:strength(a,b),merit:(merit(a)+merit(b))/2}));
 let best;const visit=(pairs,mask)=>{let i=pairs.length;if(i===8){let sorted=[...pairs].sort((a,b)=>b.strength-a.strength||b.merit-a.merit||a.a.seed-b.a.seed);let gaps=sorted.slice(0,4).map((p,j)=>p.strength-sorted[7-j].strength);let violation=Math.max(0,Math.max(...gaps)-maxGap);let reward=sorted.slice(0,4).reduce((s,p)=>s+p.merit,0)/4;let cost=100*violation-.35*reward+3*gaps.reduce((s,x)=>s+x*x,0);if(!best||cost<best.cost)best={cost,pairs:sorted,violation};return;}for(let j=0;j<8;j++)if(!(mask&(1<<j))&&edges[i][j])visit([...pairs,edges[i][j]],mask|1<<j);};visit([],0);return best;
}
