// Research candidate v1: exhaustive cross-half matching (8!).
export function optimize(players,{seedWeight=.5,performanceWeight=.35,difficultyWeight=.15,balance=.8}={}){
 const merit=p=>seedWeight*p.ability+performanceWeight*p.performance+difficultyWeight*p.difficulty;
 const order=[...players].sort((a,b)=>merit(b)-merit(a)||a.seed-b.seed);
 const strength=(a,b)=>.65*(a.ability+b.ability)/2+.35*Math.min(a.ability,b.ability);
 let best=null;const visit=(pairs,mask)=>{let i=pairs.length;if(i===8){let sorted=[...pairs].sort((a,b)=>b.strength-a.strength||a.a.seed-b.a.seed);let gap=0;for(let j=0;j<4;j++)gap+=(sorted[j].strength-sorted[7-j].strength)**2;let reward=sorted.slice(0,4).reduce((s,p)=>s+p.strength,0)/4;let cost=balance*gap-(1-balance)*reward;if(!best||cost<best.cost)best={cost,pairs:sorted};return;}for(let j=0;j<8;j++)if(!(mask&(1<<j))){let a=order[i],b=order[8+j];if((a.seed===1&&b.seed===2)||(a.seed===2&&b.seed===1)||Math.min(a.seed,b.seed)===Math.max(...players.map(p=>p.seed))-1&&Math.max(a.seed,b.seed)===Math.max(...players.map(p=>p.seed)))continue;visit([...pairs,{a,b,strength:strength(a,b)}],mask|1<<j);}};visit([],0);return best;
}
