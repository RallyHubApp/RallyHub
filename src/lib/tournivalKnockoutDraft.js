import {createKnockoutBracket,createKnockoutPairs} from './tournivalEngine.js';

export const knockoutPresets=Object.freeze({
  performance:{label:'Performance-led',weights:Object.freeze([25,55,20])},
  balanced:{label:'Balanced merit',weights:Object.freeze([50,35,15])},
  ability:{label:'Ability-led',weights:Object.freeze([75,15,10])},
});
export const validKnockoutWeights=weights=>Array.isArray(weights)&&weights.length===3&&
  weights.every(n=>Number.isInteger(n)&&n>=0&&n<=100)&&weights.reduce((a,b)=>a+b,0)===100;

function pairKey(a,b){return JSON.stringify([a.id,b.id].sort());}

export function knockoutCandidates(qualifiers,seedOrder,rounds,results,weights){
  if(!validKnockoutWeights(weights))throw Error('Weights must be whole percentages totalling 100.');
  if(qualifiers.length!==16||new Set(qualifiers.map(p=>p.id)).size!==16||new Set(seedOrder).size!==seedOrder.length||
     qualifiers.some(p=>!seedOrder.includes(p.id)))throw Error('Sixteen distinct qualifiers with a complete original seed order are required.');
  const ability=new Map(seedOrder.map((id,i)=>[id,1-i/(seedOrder.length-1)]));
  const strength=(a,b)=>0.65*(a+b)/2+0.35*Math.min(a,b);
  const adjusted=new Map();
  for(const r of rounds)for(const m of r.courts){
    const score=results[r.roundNumber]?.[m.courtNumber];
    if(!score||score.scoreA+score.scoreB<=0)continue;
    const ta=strength(...m.teamA.map(id=>ability.get(id))), tb=strength(...m.teamB.map(id=>ability.get(id)));
    if(!Number.isFinite(ta)||!Number.isFinite(tb))continue;
    const expectation=1/(1+Math.exp(-4*(ta-tb)));
    for(const [ids,share,expected] of [[m.teamA,score.scoreA/(score.scoreA+score.scoreB),expectation],[m.teamB,score.scoreB/(score.scoreA+score.scoreB),1-expectation]]){
      for(const id of ids){const row=adjusted.get(id)||{sum:0,count:0};row.sum+=.5+.5*(share-expected);row.count++;adjusted.set(id,row);}
    }
  }
  return qualifiers.map((player,index)=>{
    const a=ability.get(player.id), perf=.75*(player.wins/Math.max(1,player.played))+.25*(player.pf/Math.max(1,player.pf+player.pa));
    const difficulty=adjusted.get(player.id);
    const merit=(weights[0]*a+weights[1]*perf+weights[2]*(difficulty?difficulty.sum/difficulty.count:.5))/100;
    return {player,ability:a,index,merit,rating:.8*a+.2*merit};
  }).sort((a,b)=>b.merit-a.merit||a.index-b.index);
}

function forbiddenPairs(qualifiers,seedOrder){
  const ranked=seedOrder.filter(id=>qualifiers.some(q=>q.id===id)).map(id=>({id}));
  return new Set([pairKey(...ranked.slice(0,2)),pairKey(...ranked.slice(-2))]);
}

export function knockoutDraftErrors(pairs,qualifiers,seedOrder){
  const members=pairs.flatMap(p=>[p.player1?.id,p.player2?.id]), ids=new Set(qualifiers.map(p=>p.id));
  if(pairs.length!==8||members.length!==16||new Set(members).size!==16||members.some(id=>!ids.has(id)))return ['The draw must use all 16 qualifiers exactly once.'];
  const forbidden=forbiddenPairs(qualifiers,seedOrder);
  return pairs.some(p=>forbidden.has(pairKey(p.player1,p.player2)))?['Keep the highest two and the lowest two original seeds among the qualifiers in separate partnerships.']:[];
}

export function swapKnockoutPlayers(pairs,first,second){
  if(first.pair===second.pair)return pairs;
  const a=pairs[first.pair]?.[first.role],b=pairs[second.pair]?.[second.role];
  if(!a||!b)return pairs;
  return pairs.map((p,i)=>i===first.pair?{...p,[first.role]:b}:i===second.pair?{...p,[second.role]:a}:p);
}

export function safeKnockoutFallback(qualifiers,seedOrder){
  let pairs=createKnockoutPairs(qualifiers,seedOrder);
  for(let turn=0;turn<2;turn++){
    if(!knockoutDraftErrors(pairs,qualifiers,seedOrder).length)return pairs;
    const forbidden=forbiddenPairs(qualifiers,seedOrder);
    const bad=pairs.findIndex(p=>forbidden.has(pairKey(p.player1,p.player2)));
    if(bad<0)break;
    const other=pairs.findIndex((p,i)=>i!==bad&&!forbidden.has(pairKey(p.player1,p.player2)));
    if(other<0)break;
    pairs=swapKnockoutPlayers(pairs,{pair:bad,role:'player2'},{pair:other,role:'player2'});
  }
  if(knockoutDraftErrors(pairs,qualifiers,seedOrder).length)throw Error('Unable to build a valid fallback draw. Check the qualifier list.');
  return pairs;
}

// Candidate model for the 20-player rehearsal. Pair-match strength is kept
// separate from sporting merit. Search is deterministic and bounded to 8!.
export function suggestKnockout(qualifiers,seedOrder,rounds,results,weights){
  const players=knockoutCandidates(qualifiers,seedOrder,rounds,results,weights);
  const forbidden=forbiddenPairs(qualifiers,seedOrder);
  const edges=players.slice(0,8).map(a=>players.slice(8).map(b=>forbidden.has(pairKey(a.player,b.player))?null:{
    player1:a.player,player2:b.player,strength:.65*(a.rating+b.rating)/2+.35*Math.min(a.rating,b.rating),
    merit:(a.merit+b.merit)/2,index:a.index,
  }));
  let best=null, bestCost=Infinity;
  const chosen=[];
  function walk(mask){
    const i=chosen.length;
    if(i===8){
      const sorted=[...chosen].sort((a,b)=>b.strength-a.strength||b.merit-a.merit||a.index-b.index);
      const gaps=sorted.slice(0,4).map((p,j)=>p.strength-sorted[7-j].strength);
      const merit=sorted.slice(0,4).reduce((sum,p)=>sum+p.merit,0)/4;
      const cost=20*Math.max(0,Math.max(...gaps)-.22)+3*gaps.reduce((sum,g)=>sum+g*g,0)-.5*merit;
      if(cost<bestCost){bestCost=cost;best=sorted;}
      return;
    }
    for(let j=0;j<8;j++)if(!(mask&(1<<j))&&edges[i][j]){
      chosen.push(edges[i][j]);walk(mask|(1<<j));chosen.pop();
    }
  }
  walk(0);
  return best?best.map(({player1,player2},i)=>({player1,player2,seed:i+1})):safeKnockoutFallback(qualifiers,seedOrder);
}

export function buildKnockoutState(pairs,overrides=[],placement,playoffFormat='standard'){
  if(playoffFormat==='compass'&&pairs.length!==8)throw Error('Compass requires eight playoff pairs.');
  const base=createKnockoutBracket(pairs);
  const bySeed=new Map(pairs.map(p=>[p.seed,p]));
  let ordered=base;
  if(placement!=null){
    const labels=Array.isArray(placement)&&placement.flat();
    if(base.length!==4||!labels||placement.length!==4||!placement.every(row=>Array.isArray(row)&&row.length===2)||
       new Set(labels).size!==8||labels.some(seed=>!bySeed.has(seed)))throw Error('Each of the eight pairs must appear on exactly one quarter-final court.');
    ordered=placement.map(([a,b],i)=>({...base[i],pair1:bySeed.get(a),pair2:bySeed.get(b)}));
  }
  const bracket=ordered.map((m,i)=>({id:m.match+'_'+i,
    stage:m.match.startsWith('QF')?'QF':m.match.startsWith('SF')?'SF':m.match,
    label:'Match '+(i+1),pair1:m.pair1,pair2:m.pair2,result:null}));
  return {pairs,bracket,...(playoffFormat==='compass'?{playoffFormat}:{}),...(overrides.length?{tieOverrides:overrides}:{}),currentStage:bracket[0]?.stage||'Final'};
}
