import fs from 'node:fs';import assert from 'node:assert/strict';import {optimize} from './optimizer-v10.mjs';
const fixtures=JSON.parse(fs.readFileSync(new URL('./fixtures-v7.json',import.meta.url)));
const rng=seed=>()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
const team=(a,b)=>.65*(a+b)/2+.35*Math.min(a,b);
const game=(a,b,rnd)=>{let p=1/(1+Math.exp(-4*(a-b))),x=0,y=0;while(x<11&&y<11){if(rnd()<p)x++;else y++;}return [x,y];};
const weights=[[.75,.15,.1],[.6,.3,.1],[.5,.35,.15],[.4,.45,.15],[.25,.6,.15],[.45,.45,.1]];
for(const n of [20,24])for(const noise of [.24,.65,1.1]) {
const sums=weights.map(()=>({qfHeavy:0,finalHeavy:0,finalTrue:0,topFinal:0,topQualified:0,fallback:0}));const runs=120;
for(let t=0;t<runs;t++){
 const ar=rng(8122026+t*7919),p=Array.from({length:n},(_,i)=>({seed:i+1,ability:1-i/(n-1),actual:Math.max(0,Math.min(1,1-Math.pow(i/(n-1),[.65,1,1.7][t%3])+(ar()-.5)*noise)),wins:0,pf:0,pa:0,difficulty:0,g:0}));
 const truth=[...p].sort((a,b)=>b.actual-a.actual||a.seed-b.seed);const top=new Set(truth.slice(0,4));
 const strength=(ids,k)=>team(...ids.map(i=>p[i-1][k]));
 for(const [i,m] of fixtures[n].flat().entries()){let [x,y]=game(strength(m.a,'actual'),strength(m.b,'actual'),rng(9122026+t*7919+i*100003));let expected=1/(1+Math.exp(-4*(strength(m.a,'ability')-strength(m.b,'ability'))));for(const [ids,f,o,e] of [[m.a,x,y,expected],[m.b,y,x,1-expected]])for(const id of ids){let z=p[id-1];z.wins+=Number(f>o);z.pf+=f;z.pa+=o;z.difficulty+=.5+.5*(f/(f+o)-e);z.g++;}}
 for(const z of p){assert.equal(z.g,4);z.performance=.75*z.wins/4+.25*z.pf/(z.pf+z.pa);z.difficulty/=4;}
 const q=[...p].sort((a,b)=>b.wins-a.wins||(b.pf-b.pa)-(a.pf-a.pa)||b.pf-a.pf||a.seed-b.seed).slice(0,16);
 for(const [j,[seedWeight,performanceWeight,difficultyWeight]] of weights.entries()){
 const s=sums[j],res=optimize(q,{seedWeight,performanceWeight,difficultyWeight,maxGap:.22});assert(res);s.fallback+=res.violation>1e-9;s.topQualified+=q.filter(z=>top.has(z)).length;
 const pairs=res.pairs;assert.equal(new Set(pairs.flatMap(x=>[x.a,x.b])).size,16);
 const win=(a,b,i)=>{let [x,y]=game(team(a.a.actual,a.b.actual),team(b.a.actual,b.b.actual),rng(7122026+t*7919+i*100003));if(i<4)s.qfHeavy+=Math.abs(x-y)>=8;if(i===6)s.finalHeavy+=Math.abs(x-y)>=8;return x>y?a:b;};
 const f=[win(win(pairs[0],pairs[7],0),win(pairs[3],pairs[4],1),4),win(win(pairs[2],pairs[5],2),win(pairs[1],pairs[6],3),5)];win(...f,6);let players=f.flatMap(x=>[x.a,x.b]);s.topFinal+=players.filter(x=>top.has(x)).length;s.finalTrue+=players.reduce((a,b)=>a+truth.indexOf(b)+1,0)/4;
 }}
 for(const [j,w] of weights.entries())console.log(JSON.stringify({n,noise,w,runs,...Object.fromEntries(Object.entries(sums[j]).map(([k,v])=>[k,v/runs/(k==='qfHeavy'?4:1)]))}));
}
