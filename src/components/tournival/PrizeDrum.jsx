import React,{useEffect,useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import {prizeRevealDuration} from '@/lib/tournivalPrizeView';
import {personDisplayName} from '@/lib/personDisplayName.mjs';

// Each screen replays the same ordered names from receipt, not from the host's clock.
export function prizeDrumTick(elapsed,duration){
 const remaining=duration-elapsed;
 return remaining>2800?140:remaining>1500?300:remaining>700?500:700;
}

function playDrumSound(audio,final=false){
 if(!audio||audio.state!=='running')return;
 const notes=final?[523,659,784]:[340];
 notes.forEach((hz,i)=>{
  const t=audio.currentTime+i*.09,voice=audio.createOscillator(),gain=audio.createGain();
  voice.type='sine';voice.frequency.value=hz;
  gain.gain.setValueAtTime(0.001,t);
  gain.gain.exponentialRampToValueAtTime(final ? .09 : .035,t+.016);
  gain.gain.exponentialRampToValueAtTime(.001,t+(final ? .21 : .07));
  voice.connect(gain);gain.connect(audio.destination);
  voice.start(t);voice.stop(t+(final ? .22 : .08));
 });
}

export function usePrizeSound(enabled,label){
 const [sound,setSound]=useState(false),audio=useRef(null),soundEnabled=useRef(false);
 useEffect(()=>()=>{const ctx=audio.current;audio.current=null;if(ctx)void ctx.close().catch(()=>{});},[]);
 async function toggleSound(){
  if(soundEnabled.current){soundEnabled.current=false;setSound(false);return;}
  const Context=window.AudioContext||window.webkitAudioContext;
  if(!Context)return;
  try{
   audio.current??=new Context();
   if(audio.current.state!=='running')await audio.current.resume();
   soundEnabled.current=true;setSound(true);
  }catch{soundEnabled.current=false;setSound(false);}
 }
 const control=enabled&&typeof window!=='undefined'&&(window.AudioContext||window.webkitAudioContext)
  ?<Button aria-pressed={sound} size="sm" variant="outline" type="button" className="self-center" onClick={toggleSound}>{sound?'Mute '+label+' sound':'Enable '+label+' sound'}</Button>:null;
 return {control,audio,soundEnabled};
}

export default function PrizeDrum({names=[],winner,number,spinning=false,compact=false,soundOutput,drawKey,duration=8000}){
 const [index,setIndex]=useState(0),wasSpinning=useRef(false);
 const {audio,soundEnabled}=soundOutput||{};
 useEffect(()=>{
  if(!spinning){
   if(wasSpinning.current&&soundEnabled?.current&&winner)playDrumSound(audio.current,true);
   wasSpinning.current=false;return;
  }
  wasSpinning.current=true;
 },[spinning,winner]);
 useEffect(()=>{
  if(!spinning)return;
  setIndex(0);
  const started=performance.now();
  let timer;
  function tick(){
   const remaining=duration-(performance.now()-started);
   if(remaining<=0)return;
   setIndex(i=>i+1);
   if(soundEnabled?.current)playDrumSound(audio.current);
   timer=setTimeout(tick,prizeDrumTick(duration-remaining,duration));
  }
  timer=setTimeout(tick,prizeDrumTick(0,duration));
  return()=>clearTimeout(timer);
 },[spinning,drawKey,duration]);
 return <section role="status" className={'rounded-3xl border-2 border-amber-500/45 bg-amber-500/5 text-center '+(compact?'p-2':'p-4 sm:p-6')}>
  <p className="text-sm font-black uppercase tracking-widest">Names out of the hat · Prize {number}</p>
  {spinning?<><div className={'relative mx-auto rounded-full border-secondary bg-card grid place-items-center overflow-hidden '+(compact?'mt-2 h-36 w-36 border-4':'mt-4 h-56 w-56 border-8 sm:h-72 sm:w-72')}>
   <div aria-hidden="true" className={'absolute rounded-full border-dashed border-primary motion-safe:animate-spin '+(compact?'inset-1 border-2':'inset-3 border-4')}/>
   <div className={'absolute rounded-full border bg-background grid place-items-center text-center '+(compact?'inset-3 px-2':'inset-7 px-3 sm:inset-9')}>
    <p data-testid="spot-prize-drum-name" aria-hidden="true" className={(compact?'text-base':'text-2xl sm:text-3xl')+' font-black leading-tight [overflow-wrap:anywhere]'}>{names.length?names[index%names.length]:'Drawing a name…'}</p>
   </div>
  </div><p className={(compact?'mt-1 text-sm':'mt-4 text-2xl')+' font-black'}>Drum spinning…</p></>:<div className={compact?'py-2':'py-6'}>
   <p className={compact?'text-xl':'text-4xl'} aria-hidden="true">🎉 🏆 🎉</p><p className="mt-1 text-sm font-bold uppercase tracking-wider">Prize winner</p><p className={(compact?'text-xl':'text-4xl sm:text-5xl')+' font-black mt-1 [overflow-wrap:anywhere]'} data-testid="spot-prize-winner">{winner}</p>
  </div>}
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
  if(observed.current?.key!==key)observed.current={key,until:Date.now()+(fresh?prizeRevealDuration(latest):0)};
  const remaining=observed.current.until-Date.now();
  setSpinKey(remaining>0?key:null);
  if(remaining>0){const stop=setTimeout(()=>setSpinKey(null),remaining);return()=>clearTimeout(stop);}
 },[key,hidden]);
 return !hidden&&!!key&&(spinKey===key||(observed.current?.key!==key&&fresh));
}
const drawNames=(ids,names)=>[...new Set((ids||[]).map(id=>personDisplayName(names?.[id]||'')).filter(Boolean))];
const drawKey=draw=>draw?String(draw.at||draw.revealAt||'')+':'+draw.playerId:undefined;
export function LivePrizeScreen({winners=[],names={},candidateIds=[],prizeNumber,playerId,live=true,hall=false}){
 const latest=winners.at(-1),spinning=useLocalPrizeReveal(latest,live),soundOutput=usePrizeSound(hall,'hall');
 if(!live)return null;
 return <div className={hall?'flex-1 min-h-0 flex flex-col justify-center gap-3 text-center':'min-h-[55vh] flex flex-col justify-center gap-4'}>
  <h1 className="text-center text-3xl font-black">Live Spot Prize Draw</h1>
  {soundOutput.control}
  {latest?<div className={hall?'hall-prize':''}><PrizeDrum spinning={spinning} names={drawNames(candidateIds,names)} number={prizeNumber||winners.length} winner={names[latest.playerId]||'Player'} soundOutput={hall?soundOutput:undefined} drawKey={drawKey(latest)} duration={prizeRevealDuration(latest)}/></div>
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
  {spinning&&<div className="mt-2"><PrizeDrum spinning compact names={drawNames(draw.candidateIds,playerMap)} number={number} drawKey={drawKey(latest)} duration={prizeRevealDuration(latest)}/></div>}
 </aside>;
}
