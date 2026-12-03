export function knockoutOperation(state:any,body:any,actor:string){
 const k=state.knockoutState;if(!k||state.status==='Completed')throw Error('No active knockout');
 const bracket=structuredClone(k.bracket),m=bracket.find((x:any)=>x.id===body.matchId);
 if(!m||m.result||!(m.stage===k.currentStage||(k.currentStage==='Final'&&m.stage==='3rd')))throw Error('Match not available');
 const now=Date.now();
 if(body.kind==='start'){
 const court=Number(body.court);if(!Number.isInteger(court)||court<1||court>state.numCourts||m.actualMatchStartedAt||bracket.some((x:any)=>x.id!==m.id&&!x.result&&x.court===court&&x.actualMatchStartedAt))throw Error('Court unavailable');
 m.court=court;m.actualMatchStartedAt=now;
 }else if(body.kind==='result'){
 if(!m.actualMatchStartedAt)throw Error('Start match first');
 const a=Number(body.scoreA),b=Number(body.scoreB);if(!Number.isInteger(a)||!Number.isInteger(b)||Math.min(a,b)<0||a===b)throw Error('Invalid score');
 m.result={scoreA:a,scoreB:b,winner:a>b?'A':'B'};m.finishedAt=now;
 }else throw Error('Unknown knockout operation');
 let stage=k.currentStage;
 const current=bracket.filter((x:any)=>x.stage===stage);
 if(current.length&&current.every((x:any)=>x.result)&&['QF','SF'].includes(stage)){
 const winners=current.map((x:any)=>x.result.winner==='A'?x.pair1:x.pair2);
 const next=stage==='QF'?'SF':'Final';
 for(let i=0;i<winners.length;i+=2)bracket.push({id:next+'_'+i/2,stage:next,label:next+' '+(i/2+1),pair1:winners[i],pair2:winners[i+1],result:null});
 if(next==='Final'&&current.length===2){const losers=current.map((x:any)=>x.result.winner==='A'?x.pair2:x.pair1);bracket.push({id:'3rd_0',stage:'3rd',label:'Bronze playoff',pair1:losers[0],pair2:losers[1],result:null});}
 stage=next;
 }
 return {...state,knockoutState:{...k,bracket,currentStage:stage},lastKnockoutActor:actor};
}
