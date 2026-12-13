import {isServingSide,isTournivalTimedMode,resolveTournivalResult} from './tournivalServingAtHorn.js';
import {advanceTournivalCompass,isTournivalKnockoutStageMatch} from '../../shared/tournivalCompass.js';
export function knockoutOperation(state:any,body:any,actor:string){
 const k=state.knockoutState;if(!k||state.status==='Completed')throw Error('No active knockout');
 const bracket=structuredClone(k.bracket),m=bracket.find((x:any)=>x.id===body.matchId);
 if(!m||m.result||!isTournivalKnockoutStageMatch(m,k.currentStage))throw Error('Match not available');
 const now=Date.now();
 let format=m.matchFormat||state.knockoutMatchFormat||state.matchFormat||'first_11_by1';
 const winning=(a:number,b:number)=>{const f=/^first_(11|15|21)_by([12])$/.exec(format);if(!f)return false;const hi=Math.max(a,b),lo=Math.min(a,b),target=Number(f[1]),margin=Number(f[2]);return margin===1?hi===target&&lo<target:hi>=target&&hi-lo>=2&&(hi===target||hi-lo===2);};
 if(body.kind==='start'){
 const court=Number(body.court);if(!Number.isInteger(court)||court<1||court>state.numCourts||m.actualMatchStartedAt||bracket.some((x:any)=>x.id!==m.id&&!x.result&&x.court===court&&x.actualMatchStartedAt))throw Error('Court unavailable');
 m.court=court;m.actualMatchStartedAt=now;
 }else if(['claim','release','point','minus','undo','confirm'].includes(body.kind)){
 if(body.kind==='claim'&&body.matchFormat){if(isTournivalTimedMode(format)?body.matchFormat!==format:!/^first_(11|15|21)_by[12]$/.test(body.matchFormat))throw Error('Invalid match format');if(m.refereeScore?.history?.length||m.refereeScore?.actor){if(body.matchFormat!==format)throw Error('Match format locked');}else{format=body.matchFormat;m.matchFormat=format;}}
 const timed=isTournivalTimedMode(format);
 if(!timed&&!/^first_(11|15|21)_by[12]$/.test(format))throw Error('Invalid referee match format');
 if(!['Final','3rd'].includes(m.stage)||!m.actualMatchStartedAt)throw Error('Start medal match first');
 const r=m.refereeScore||{scoreA:0,scoreB:0,revision:0,history:[]};
 if(Number(body.matchRevision)!==r.revision)throw Error('Referee score changed; refresh');
 if(r.submittedAt)throw Error('Submitted for organiser review');
 if(body.kind==='claim'){if(r.actor&&r.actor!==actor)throw Error('Another referee is assigned');r.actor=actor;}
 else {
 if(r.actor!==actor)throw Error('Claim referee duty first');
 if(body.kind==='release')r.actor=null;
 if(body.kind==='point'){if(!['A','B'].includes(body.side))throw Error('Invalid side');if(winning(r.scoreA,r.scoreB))throw Error('Winning score reached; confirm or undo');r.history.push(body.side);r['score'+body.side]++;}
 if(body.kind==='minus'){const side=body.side;if(!['A','B'].includes(side)||r['score'+side]<=0)throw Error('No point to subtract');const i=r.history.lastIndexOf(side);if(i<0)throw Error('Point history unavailable');r.history.splice(i,1);r['score'+side]--;}
 if(body.kind==='undo'){const side=r.history.pop();if(!side)throw Error('No point to undo');r['score'+side]--;}
 if(body.kind==='confirm'){
   if(!timed&&!winning(r.scoreA,r.scoreB))throw Error('Winning score not reached');
   if(timed&&r.scoreA===r.scoreB&&!isServingSide(body.servingSideAtHorn))throw Error('Choose which team was serving at the horn.');
   const result=resolveTournivalResult(r.scoreA,r.scoreB,format,body.servingSideAtHorn);
   if(!result)throw Error('Invalid score for match format');
   r.submittedAt=now;m.result=result;m.finishedAt=now;
 }
 }
 r.revision++;m.refereeScore=r;
 }else if(body.kind==='result'){
 if(m.refereeScore?.actor||m.refereeScore?.history?.length)throw Error('Confirm referee score or undo points before manual entry');

 if(!m.actualMatchStartedAt)throw Error('Start match first');
 const a=Number(body.scoreA),b=Number(body.scoreB);if(body.scoreA==null||body.scoreB==null||body.scoreA===''||body.scoreB===''||!Number.isInteger(a)||!Number.isInteger(b)||Math.min(a,b)<0||(!format.startsWith('timed_')&&!winning(a,b)))throw Error('Invalid score for match format');
 if(isTournivalTimedMode(format)&&a===b&&!isServingSide(body.servingSideAtHorn))throw Error('Choose which team was serving at the horn.');
 const result=resolveTournivalResult(a,b,format,body.servingSideAtHorn);
 if(!result)throw Error('Invalid score for match format');
 m.result=result;m.finishedAt=now;
 }else throw Error('Unknown knockout operation');
 if(k.playoffFormat==='compass')return {...state,knockoutState:advanceTournivalCompass(k,bracket),lastKnockoutActor:actor};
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
