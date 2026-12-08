import fs from 'node:fs';import assert from 'node:assert/strict';import {optimize} from './optimizer-v3.mjs';import {validatedDraws} from '../../src/lib/tournivalValidatedDraws.js';
const mixed=JSON.parse(fs.readFileSync(new URL('./fixtures-v7.json',import.meta.url)));
const rng=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
const team=(a,b)=>.65*(a+b)/2+.35*Math.min(a,b);
const game=(a,b,rnd)=>{let p=1/(1+Math.exp(-4*(a-b))),x=0,y=0;while(x<11&&y<11){if(rnd()<p)x++;else y++;}return [x,y];};
for(const n of [20,24])for(const format of ['mixed'])for(const seedWeight of [.75])for(const bonus of [0,.5,1]){
 let totals={heavy:0,bottomHeavy:0,topQualified:0,topFinal:0,finalSeed:0,qfHeavy:0,fallback:0};const runs=180;
 const fixtures=format==='mixed'?mixed[n].flat():validatedDraws[n].flatMap(r=>Array.from({length:n/4},(_,i)=>({a:r.slice(i*4,i*4+2).map(x=>x+1),b:r.slice(i*4+2,i*4+4).map(x=>x+1)})));
 for(let t=0;t<runs;t++){
 const abilityRng=rng(8122026+t*7919),qr=rng(9122026+t*7919),kr=rng(7122026+t*7919);
 const p=Array.from({length:n},(_,i)=>({seed:i+1,ability:1-i/(n-1),actual:Math.max(0,Math.min(1,1-Math.pow(i/(n-1),[.65,1,1.7][t%3])+(abilityRng()-.5)*.24)),wins:0,pf:0,pa:0,difficulty:0,g:0}));
 const strength=(ids,k)=>team(...ids.map(i=>p[i-1][k]));
 for(const m of fixtures){let [x,y]=game(strength(m.a,'actual'),strength(m.b,'actual'),qr);let expected=1/(1+Math.exp(-4*(strength(m.a,'ability')-strength(m.b,'ability'))));totals.heavy+=Math.abs(x-y)>=8;for(const [ids,f,o,e] of [[m.a,x,y,expected],[m.b,y,x,1-expected]])for(const id of ids){let z=p[id-1];z.wins+=Number(f>o);z.pf+=f;z.pa+=o;z.difficulty+=.5+.5*(f/(f+o)-e);z.g++;if(id>n*.75&&o-f>=8)totals.bottomHeavy++;}}
 for(const z of p){assert.equal(z.g,4);z.performance=.75*z.wins/4+.25*z.pf/(z.pf+z.pa);z.difficulty/=4;}
 const q=[...p].sort((a,b)=>(b.wins+bonus*(b.difficulty-.5))-(a.wins+bonus*(a.difficulty-.5))||(b.pf-b.pa)-(a.pf-a.pa)||b.pf-a.pf||a.seed-b.seed).slice(0,16);totals.topQualified+=q.filter(z=>z.seed<=4).length;
 const result=optimize(q,{seedWeight,performanceWeight:seedWeight===.5?.35:.15,difficultyWeight:seedWeight===.5?.15:.1,maxGap:.22});assert(result);totals.fallback+=result.violation>1e-9;
 const pairs=result.pairs;const win=(a,b,qf=false)=>{let [x,y]=game(team(a.a.actual,a.b.actual),team(b.a.actual,b.b.actual),kr);if(qf)totals.qfHeavy+=Math.abs(x-y)>=8;return x>y?a:b;};let f=[win(win(pairs[0],pairs[7],true),win(pairs[3],pairs[4],true)),win(win(pairs[2],pairs[5],true),win(pairs[1],pairs[6],true))].flatMap(x=>[x.a.seed,x.b.seed]);totals.topFinal+=f.filter(x=>x<=4).length;totals.finalSeed+=f.reduce((a,b)=>a+b,0)/4;
 }
 console.log(JSON.stringify({n,format,seedWeight,bonus,runs,...Object.fromEntries(Object.entries(totals).map(([k,v])=>[k,v/runs/(k==='heavy'?n:k==='qfHeavy'?4:k==='bottomHeavy'?n:1)]))}));
}
