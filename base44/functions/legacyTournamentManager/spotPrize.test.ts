import {nextPrize,prizePool} from './spotPrize.ts';
function check(value:unknown,message:string){if(!value)throw Error(message);}
const ids=Array.from({length:10},(_,i)=>'p'+i);
const start=()=>({actualStartedAt:'2026-12-10',status:'Group Complete',playerIds:ids,matches:[],spotPrize:{live:false,excluded:ids.slice(1),winners:[]}});
Deno.test('early prize survives later medals; new draws exclude medallists',()=>{
 const first=nextPrize(start(),{action:'draw',operationId:'first'});
 check(first.winners[0].playerId==='p0','Expected sole eligible early entrant');
 const pair=(a:number,b:number)=>({player1:{id:ids[a]},player2:{id:ids[b]}});
 const state={...start(),status:'Completed',spotPrize:{...first,excluded:[]},knockoutState:{bracket:[
  {stage:'Final',pair1:pair(0,1),pair2:pair(2,3),result:{winner:'A'}},
  {stage:'3rd',pair1:pair(4,5),pair2:pair(6,7),result:{winner:'A'}},
 ]}};
 const second=nextPrize(state,{action:'draw',operationId:'second'});
 check(second.winners.length===2&&second.winners[0].playerId==='p0','Early award was lost');
 check(!prizePool(state).medals.includes(second.winners[1].playerId),'Later draw included a medallist');
});
Deno.test('active play blocks new draws but never pause or idempotent recovery',()=>{
 const first=nextPrize(start(),{action:'draw',operationId:'first'});
 const state={...start(),spotPrize:first,matches:[{status:'playing',result:null}]};
 let blocked=false;
 try{nextPrize(state,{action:'draw',operationId:'other'})}catch{blocked=true;}
 check(blocked,'A draw was permitted during an active match');
 check(nextPrize(state,{action:'draw',operationId:'first'}).winners.length===1,'Retry awarded twice');
 check(!nextPrize(state,{action:'finish'}).live,'Host could not close the draw');
});
