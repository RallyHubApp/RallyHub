import {PRIZE_REVEAL_MS,currentPrizeRecord} from '../tournivalPlayerPortal/prizePresentation.ts';

export function prizePool(state:any){
 const bracket=state?.knockoutState?.bracket||[];
 const final=bracket.find((m:any)=>m.stage==='Final'), bronze=bracket.find((m:any)=>m.stage==='3rd');
 const hasMedals=['A','B'].includes(final?.result?.winner)&&['A','B'].includes(bronze?.result?.winner);
 if(state?.status==='Cancelled'||(!state?.actualStartedAt&&!hasMedals))throw Error('Commence the competition before running a spot prize draw');
 const ids=(p:any)=>[p?.player1?.id,p?.player2?.id].filter(Boolean);
 const medals=hasMedals?[...ids(final.pair1),...ids(final.pair2),...ids(bronze.result.winner==='A'?bronze.pair1:bronze.pair2)]:[];
 if(hasMedals&&new Set(medals).size!==6)throw Error('Medal roster requires reconciliation');
 const roster=[...new Set<string>(state.playerIds||[])].filter(id=>![...(state.unavailablePlayerIds||[]),...(state.withdrawnPlayerIds||[])].includes(id));
 return {roster,medals};
}
export function nextPrize(state:any,body:any){
 const {roster,medals}=prizePool(state);
 const old=state.spotPrize||{excluded:[],winners:[],absent:[]};
 const absent=Array.isArray(old.absent)?old.absent:[];
 const selecting=body.action==='draw'||body.action==='redraw';
 // A repeat of the same transaction must not draw another award.
 if(selecting&&body.operationId&&(old.winners.some((w:any)=>w.operationId===body.operationId)||absent.some((w:any)=>w.operationId===body.operationId)))return old;
 const inPlay=(state.matches||[]).some((m:any)=>m.status==='playing'&&!m.result)||
  (state.knockoutState?.bracket||[]).some((m:any)=>m.actualMatchStartedAt&&!m.result);
 if((body.action==='start'||selecting)&&inPlay)throw Error('Wait for a break in play before drawing a prize');
 if(body.action==='start'||body.action==='finish')return {...old,live:body.action==='start',currentPrizeOperation:null,spinIds:[]};
 if(body.action==='configure'&&!Array.isArray(body.excluded))throw Error('Invalid exclusions');
 if(body.action==='configure')return {...old,excluded:[...new Set<string>(body.excluded||[])].filter(id=>roster.includes(id)&&!medals.includes(id))};
 if(!selecting||!body.operationId)throw Error('Invalid draw request');
 const prizeNumber=old.winners.length+(body.action==='draw'?1:0);
 if(body.expectedPrizeNumber!=null&&Number(body.expectedPrizeNumber)!==prizeNumber)throw Error('The prize sequence changed; refresh before drawing');
 const previous=body.action==='redraw'?currentPrizeRecord(old):null;
 if(body.action==='redraw'&&(!previous||previous!==old.winners.at(-1)||body.expectedPrizeOperation!==(previous.operationId||previous.playerId)))throw Error('The active prize changed; refresh before redrawing');
 const pool=roster.filter(id=>!medals.includes(id)&&!old.excluded.includes(id)&&!old.winners.some((w:any)=>w.playerId===id)&&!absent.some((w:any)=>w.playerId===id));
 if(!pool.length)throw Error('No eligible players remain');
 const a=new Uint32Array(1),limit=Math.floor(4294967296/pool.length)*pool.length;
 do{crypto.getRandomValues(a)}while(a[0]>=limit);
 const award={playerId:pool[a[0]%pool.length],operationId:body.operationId,at:new Date().toISOString(),revealAt:new Date(Date.now()+PRIZE_REVEAL_MS).toISOString()};
 const winners=previous?old.winners.slice(0,-1):old.winners;
 return {...old,live:true,currentPrizeOperation:body.operationId,spinIds:pool,winners:[...winners,award],
  absent:previous?[...absent,{...previous,prizeNumber:old.winners.length,markedAbsentAt:new Date().toISOString()}]:absent};
}
