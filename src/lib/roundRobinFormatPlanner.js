// Pure, advisory planning. No writes, no DUPR calls, no replacement of the host's selections.
import {estimateRoundRobinBooking} from './roundRobinCompetition.js';
const integer=(v,min,max)=>Number.isInteger(Number(v))&&Number(v)>=min&&Number(v)<=max;
const balanced=(n,k)=>Array.from({length:k},(_,i)=>Math.floor(n/k)+(i<n%k?1:0));
const rrRounds=n=>n%2?n:n-1;
const sum=xs=>xs.reduce((a,b)=>a+b,0);
function poolStats(sizes,courts){
 const max=Math.max(...sizes.map(rrRounds));
 const rounds=Array.from({length:max},(_,i)=>sum(sizes.map(n=>i<rrRounds(n)?Math.floor(n/2):0)));
 return {qualifyingMatches:sum(sizes.map(n=>n*(n-1)/2)),qualificationWaves:sum(rounds.map(n=>Math.ceil(n/courts))),minGames:Math.min(...sizes)-1,maxGames:Math.max(...sizes)-1};
}
// Cross-over semifinals, then gold + bronze. One court takes 4 slots;
// two or more courts take 2 slots because finals depend on semis.
function playoffsFor(sizes,courts,mode,playoffs){
 if(!playoffs)return {kind:'standings',matches:0,waves:0,available:true};
 if(mode==='Rotating Partners')return {kind:'rotating_placement',matches:0,waves:0,available:false};
 if((sizes.length===2&&sizes.every(n=>n>=2))||(sizes.length===1&&sizes[0]>=4)){
  return {kind:'semis_gold_bronze',matches:4,waves:2*Math.ceil(2/courts),available:true};
 }
 return {kind:'bracket_not_modelled',matches:0,waves:0,available:false};
}
export function recommendRoundRobinFormats({playerCount,courtCount,booking=90,setupTakedown=15,warmUp=5,changeover=2,minutesPerWave=14,finishBuffer=0,mode='Fixed Partners',playoffs=false,scoring='first_11_by1',duprRated=false}={}){
 const invalid=message=>({status:'invalid',message,options:[],recommended:null});
 if(!integer(playerCount,2,128)||!integer(courtCount,1,20)||!integer(booking,1,1440)||
 !integer(setupTakedown,0,1440)||!integer(warmUp,0,1440)||!integer(changeover,0,1440)||
 !integer(minutesPerWave,1,1440)||!integer(finishBuffer,0,1440))return invalid('Enter valid player, court and time numbers.');
 const n=Number(playerCount),c=Number(courtCount);
 if(!['Fixed Partners','Singles','Rotating Partners'].includes(mode))return invalid('Choose singles, fixed pairs or rotating partners.');
 if(mode==='Fixed Partners'&&(n<4||n%2))return invalid('Fixed doubles needs an even roster, with two players per pair.');
 if(mode==='Rotating Partners'&&(n<4||n%4))return invalid('The tested rotating format uses full groups of four; choose another format or review your roster.');
 if(duprRated&&!/^first_(11|15|21)_by[12]$/.test(scoring))return invalid('Use points scoring for the current DUPR review. Timed eligibility is not yet commissioned.');
 const options=[];
 function option({sizes,qualificationWaves,qualifyingMatches,minGames,maxGames,games,groupSize,key,engineReady}){
  const playoff=playoffsFor(sizes,c,mode,playoffs);
  if(!playoff.available)return;
  const totalWaves=qualificationWaves+playoff.waves;
  const timing=estimateRoundRobinBooking({booking:Number(booking),setupTakedown:Number(setupTakedown),warmUp:Number(warmUp),changeover:Number(changeover),minutesPerWave:Number(minutesPerWave),waves:totalWaves});
  if(!timing)return;
  const total=timing.total+Number(finishBuffer),spare=Number(booking)-total;
  options.push({key,mode,poolSizes:sizes,poolCount:sizes.length,groupSize,games,minGames,maxGames,qualifyingMatches,qualificationWaves,playoffKind:playoff.kind,playoffMatches:playoff.matches,playoffWaves:playoff.waves,totalMatches:qualifyingMatches+playoff.matches,totalWaves,totalMinutes:total,spareMinutes:spare,fit:spare>=0,engineReady:engineReady,advisories:[...(minGames!==maxGames?['Unequal pool sizes: use separate pool standings and agree qualification rules.']:[]),...(playoffs?['Pool qualifiers advance to cross-over semi-finals, then gold and bronze; unresolved ties require a host review.']:[]),...(!engineReady?['Planning only: draw size or grouping is not yet supported by the tested engine.']:[])]});
 }
 if(mode==='Rotating Partners'){
  for(const size of [4,8,16]){
   if(n%size)continue;
   const max=size===16?5:size-1;
   for(let games=2;games<=max;games++){
    const matches=n/4*games;
    option({sizes:Array(n/size).fill(size),qualificationWaves:games*Math.ceil(n/4/c),qualifyingMatches:matches,minGames:games,maxGames:games,games,groupSize:size,key:'rotate-'+size+'-'+games,engineReady:[4,8,16].includes(n)});
   }
  }
 }else{
  const entries=mode==='Fixed Partners'?n/2:n;
  for(let k=1;k<=Math.floor(entries/2);k++){
   const sizes=balanced(entries,k);
   option({sizes,...poolStats(sizes,c),key:'pool-'+k,engineReady:entries<=64&&Math.ceil(entries/k)<=24});
  }
 }
 // Prefer a complete, balanced round robin with at least three guaranteed games.
 // Rank feasible exact options first, then useful but not-yet-wired plans, then overruns.
 options.sort((a,b)=>Number(b.fit)-Number(a.fit)||Number(b.minGames>=3)-Number(a.minGames>=3)||
 Number(a.minGames!==a.maxGames)-Number(b.minGames!==b.maxGames)||
 (a.fit&&b.fit?b.minGames-a.minGames:a.totalMinutes-b.totalMinutes)||
 Number(b.engineReady)-Number(a.engineReady)||a.totalMinutes-b.totalMinutes||a.poolCount-b.poolCount||a.key.localeCompare(b.key));
 return {status:options.length?'ok':'unsupported',message:options.length?'':'No supported estimate for that playoff configuration. Use standings or choose fixed pairs/singles.',scoring,duprRated,options,recommended:options.find(o=>o.fit&&o.engineReady)||options.find(o=>o.fit)||null};
}
