import React,{useEffect,useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import {PRIZE_REVEAL_MS} from '../../../base44/functions/tournivalPlayerPortal/prizePresentation.ts';

export default function PrizeDrum({names=[],winner,number,spinning=false,compact=false}){
 const [index,setIndex]=useState(0);
 useEffect(()=>{if(!spinning)return;const t=setInterval(()=>setIndex(i=>i+1),140);return()=>clearInterval(t)},[spinning]);
 return <section role="status" className={'rounded-3xl border-2 border-amber-500/35 bg-amber-500/5 text-center '+(compact?'p-2':'p-5')}>
  <p className="text-sm font-black uppercase tracking-widest">Names out of the hat · Prize {number}</p>
  {spinning?<><div className={'relative mx-auto rounded-full border-secondary bg-card grid place-items-center overflow-hidden '+(compact?'mt-2 h-28 w-28 border-4':'mt-4 h-64 w-64 border-8')}>
   <div className={'absolute rounded-full border-dashed border-primary motion-safe:animate-spin '+(compact?'inset-1 border-2':'inset-3 border-4')}/>
   <div className={'absolute rounded-full border bg-background grid place-items-center text-center '+(compact?'inset-4 p-1.5':'inset-9 p-3')}>
    <p className={(compact?'text-xs':'text-xl')+' font-black break-words'}>{names.length?names[index%names.length]:'🎟'}</p>
   </div>
  </div><p className={(compact?'mt-1 text-sm':'mt-4 text-2xl')+' font-black'}>Drum spinning…</p></>:<div className={compact?'py-2':'py-6'}><p className={compact?'text-xl':'text-4xl'} aria-hidden="true">🎉 🏆 🎉</p><p className={(compact?'text-base':'text-4xl')+' font-black mt-1'}>{winner}</p></div>}
 </section>;
}

// Each visible screen gets a full reveal from when it receives the draw. The
// server clock is only a freshness guard, not the viewer's animation deadline.
function useLocalPrizeReveal(latest,live){
 const [hidden,setHidden]=useState(()=>document.hidden);
 const [spinKey,setSpinKey]=useState(null);
 const observed=useRef(null);
 const key=live&&latest?String(latest.revealAt||latest.at||'')+':'+latest.playerId:null;
 const stamp=Date.parse(latest?.at||latest?.revealAt||'');
 const fresh=Number.isFinite(stamp)&&Date.now()-stamp<90000;
 useEffect(()=>{
  const wake=()=>setHidden(document.hidden);
  document.addEventListener('visibilitychange',wake);
  return()=>document.removeEventListener('visibilitychange',wake);
 },[]);
 useEffect(()=>{
  if(!key||hidden){setSpinKey(null);return;}
  if(observed.current?.key!==key)observed.current={key,until:Date.now()+(fresh?PRIZE_REVEAL_MS:0)};
  const remaining=observed.current.until-Date.now();
  setSpinKey(remaining>0?key:null);
  if(remaining>0){const stop=setTimeout(()=>setSpinKey(null),remaining);return()=>clearTimeout(stop);}
 },[key,hidden]);
 return !hidden&&!!key&&(spinKey===key||(observed.current?.key!==key&&fresh));
}
const drawNames=(ids,names)=>(ids||[]).map(id=>names?.[id]).filter(Boolean);
export function LivePrizeScreen({winners=[],names={},candidateIds=[],prizeNumber,playerId,live=true,hall=false}){
 const latest=winners.at(-1),spinning=useLocalPrizeReveal(latest,live);
 if(!live)return null;
 return <div className={hall?'flex-1 min-h-0 flex flex-col justify-center gap-3 text-center':'min-h-[55vh] flex flex-col justify-center gap-4'}>
  <h1 className="text-center text-3xl font-black">Live Spot Prize Draw</h1>
  {latest?<div className={hall?'hall-prize':''}><PrizeDrum spinning={spinning} names={drawNames(candidateIds,names)} number={prizeNumber||winners.length} winner={names[latest.playerId]||'Player'}/></div>
   :<p className="text-center text-2xl">Waiting for the host to draw the next prize</p>}
  {!spinning&&latest&&playerId&&latest.playerId===playerId&&<p className="text-center text-2xl font-bold">Congratulations! You've won a spot prize!</p>}
 </div>;
}

export function PrizeNotice({draw,playerMap,onOpen}){
 const winners=draw?.winners||[],latest=winners.at(-1),spinning=useLocalPrizeReveal(latest,draw?.live);
 const number=draw?.prizeNumber||winners.length;
 if(!draw?.live)return null;
 return <aside aria-label="Spot Prize update" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950">
  <div className="flex flex-wrap items-baseline gap-x-3">
   <strong>Spot Prize Draw</strong>
   <span role="status">{spinning?'Drawing Prize '+number+'…':latest?'Prize '+number+': '+(playerMap[latest.playerId]||'Winner announced'):'Draw in progress'}</span>
   {onOpen&&<Button size="sm" variant="outline" onClick={onOpen}>View prize draw</Button>}
  </div>
  {spinning&&<div className="mt-2"><PrizeDrum spinning compact names={drawNames(draw.candidateIds,playerMap)} number={number}/></div>}
 </aside>;
}
