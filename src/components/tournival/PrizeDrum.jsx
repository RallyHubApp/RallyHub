import React,{useEffect,useState} from 'react';
import {Button} from '@/components/ui/button';

export default function PrizeDrum({names=[],winner,number,spinning=false}){
 const [index,setIndex]=useState(0);
 useEffect(()=>{if(!spinning)return;const t=setInterval(()=>setIndex(i=>i+1),140);return()=>clearInterval(t)},[spinning]);
 return <section role="status" className="rounded-3xl border-2 border-amber-500/35 bg-amber-500/5 p-5 text-center"><p className="text-sm font-black uppercase tracking-widest">Names out of the hat · Prize {number}</p>{spinning?<><div className="relative mx-auto mt-4 h-64 w-64 rounded-full border-8 border-secondary bg-card grid place-items-center overflow-hidden"><div className="absolute inset-3 rounded-full border-4 border-dashed border-primary motion-safe:animate-spin"/><div className="absolute inset-9 rounded-full border bg-background grid place-items-center p-3"><p className="text-xl font-black break-words">{names.length?names[index%names.length]:'🎟'}</p></div></div><p className="mt-4 text-2xl font-black">Drum spinning…</p></>:<div className="py-6"><p className="text-4xl">🎉 🏆 🎉</p><p className="text-xl font-bold mt-2">Congratulations!</p><p className="text-4xl font-black mt-2">{winner}</p></div>}</section>
}

export function LivePrizeScreen({winners=[],names={},playerId,live=true,hall=false}){const latest=winners.at(-1),[now,setNow]=useState(Date.now);useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),200);return()=>clearInterval(t)},[]);const spinning=live&&!!latest&&Date.parse(latest.revealAt)>now;return <div className={hall?"flex-1 min-h-0 flex flex-col justify-center gap-3 text-center":"min-h-[65vh] flex flex-col justify-center gap-4"}><h1 className="text-center text-3xl font-black">{live?"Live Spot Prize Draw":"Spot Prize Winners"}</h1>{latest?<div className={hall?"hall-prize":""}><PrizeDrum spinning={spinning} number={winners.length} winner={names[latest.playerId]||'Player'}/></div>:<p className="text-center text-2xl">Waiting for the host to draw Prize 1</p>}{!spinning&&latest&&playerId&&latest.playerId===playerId&&<p className="text-center text-2xl font-bold">Congratulations! You've won a spot prize!</p>}<div className={hall?"grid grid-cols-3 gap-2 text-xl font-bold":"text-center"}>{winners.slice(0,spinning?-1:undefined).map((w,i)=><p key={w.playerId}>Prize {i+1}: {names[w.playerId]||'Player'}</p>)}</div></div>}

export function PrizeNotice({draw,playerMap,onOpen}){
 const winners=draw?.winners||[],latest=winners.at(-1),revealAt=Date.parse(latest?.revealAt||'');
 const [clock,setClock]=useState(Date.now);
 useEffect(()=>{
  if(!draw?.live||!Number.isFinite(revealAt))return;
  setClock(Date.now());
  const timer=setTimeout(()=>setClock(Date.now()),Math.max(0,revealAt-Date.now())+20);
  return()=>clearTimeout(timer);
 },[draw?.live,revealAt]);
 if(!draw?.live)return null;
 const revealed=latest&&(!Number.isFinite(revealAt)||clock>=revealAt);
 return <aside role="status" aria-label="Spot Prize update" className="flex flex-wrap items-baseline gap-x-3 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-amber-950">
  <strong>Spot Prize Draw</strong>
  <span>{revealed?'Prize '+winners.length+': '+(playerMap[latest.playerId]||'Winner announced'):latest?'Drawing Prize '+winners.length+'…':'Draw in progress'}</span>
  {onOpen&&<Button size="sm" variant="outline" onClick={onOpen}>View prize draw</Button>}
 </aside>;
}

