import {yellowFixedWavePlan} from '@/lib/tournivalYellowFixedWave';
import React,{useEffect,useRef,useState} from 'react';
import {Play,Check} from 'lucide-react';
import RoundTimer,{YellowTournivalSoundCheck} from '@/components/kotc/RoundTimer';
import {Button} from '@/components/ui/button';
import {knockoutRecoveryWindows} from '@/lib/tournivalRecovery';
import {startTimedWave,timedWave} from '../../../base44/shared/tournivalTimedWave.js';
import {yellowFollowerDeadline,remainingYellowSeconds} from '@/lib/tournivalYellowFollowerClock';

function YellowFollowerClock({deadline,slim=false}) {
 const [now,setNow]=useState(Date.now);
 useEffect(()=>{
   const tick=()=>setNow(Date.now());
   tick();
   const interval=window.setInterval(tick,250);
   document.addEventListener('visibilitychange',tick);
   window.addEventListener('online',tick);
   return ()=>{window.clearInterval(interval);document.removeEventListener('visibilitychange',tick);window.removeEventListener('online',tick);};
 },[deadline]);
 const seconds=remainingYellowSeconds(deadline,now);
 const display=String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
 if(slim)return <output role="timer" aria-label="Round time remaining" data-testid="tournival-follower-timer" className="text-xl font-bold tabular-nums">{display}</output>;
 return <div className="rounded-xl border bg-card p-4 text-center"><p className="font-semibold">{seconds?'Live round clock · sound from the starting device':'Round time elapsed · enter court scores'}</p><p role="timer" aria-label="Round time remaining" data-testid="tournival-follower-timer" className="text-5xl font-bold tabular-nums">{display}</p></div>;
}


export default function YellowTournivalRoundClock({state,visible=true,onSaveState,allowStart=true}){
 const busy=useRef(false);
 const [pending,setPending]=useState(false),[confirmed,setConfirmed]=useState(''),[error,setError]=useState('');
 const [expandedKey,setExpandedKey]=useState(null);
 const [confirmedStartAt,setConfirmedStartAt]=useState(null);
 const wave=timedWave(state);
 if(!wave)return state?.status==='Completed'?<section hidden={!visible}><YellowTournivalSoundCheck/></section>:null;
 const {key,stage,round,minutes,ready,active,started,canStart}=wave;
 const clockRunning=started||confirmed===key;
 const slim=clockRunning&&expandedKey!==key;
 const fixed=yellowFixedWavePlan(state);
 const fullReady=stage||!fixed||fixed.canStart;
 const sportingDeadline=yellowFollowerDeadline(state,wave);
 const followerDeadline=confirmed!==key&&!pending?sportingDeadline:null;
 const initiatingStartAt=confirmed===key?(sportingDeadline?sportingDeadline-minutes*60_000:confirmedStartAt):null;
 const heading=stage==='QF'?'Quarter-finals':stage==='SF'?'Semi-finals':stage==='Final'?'Finals & playoffs':'Qualification · Round '+round;
 const begin=async unlockAudio=>{
  if(busy.current||confirmed===key||!fullReady)return;
  if(stage){
   const rest=knockoutRecoveryWindows(state,state.knockoutState.bracket);
   const recovering=ready.some(({match})=>[match.pair1,match.pair2].some(pair=>[pair?.player1?.id,pair?.player2?.id].some(id=>(rest[id]||0)>Date.now())));
   if(recovering&&!window.confirm('Some players are still on their break. Start the round anyway?'))return;
  }
  busy.current=true;setPending(true);setError('');
  // Unlock from this device's tap, but don't sound until the match start is saved.
  void unlockAudio().catch(()=>null);
  try{
   const at=Date.now();
   await onSaveState(startTimedWave(state,at));
   setConfirmedStartAt(at);setConfirmed(key);
  }catch(e){
   const status=e?.response?.status??e?.status;
   setError(status===409?'The round changed on another screen. Check the court status before trying again.':'Could not confirm the round start. Check your connection and try again.');
  }
  finally{busy.current=false;setPending(false);}
 };
 return <section hidden={!visible} aria-label="Tournival round timer">
  {!slim&&<p className="text-sm font-bold">{heading} · Round timer</p>}
  {!clockRunning&&<p className="mb-1 text-xs text-muted-foreground">Start the round on the device connected to the hall speaker. The horn asks for scores; save them on the court cards.</p>}
  <div className={slim?'flex items-center justify-between gap-2 rounded-lg bg-emerald-100 px-3 py-1 text-emerald-950':''} data-testid={slim?'yellow-slim-round-timer':undefined}>
  {clockRunning&&<p role="status" className={slim?'text-xs font-bold sm:text-sm':'mb-2 rounded-lg bg-emerald-100 p-2 text-sm font-bold text-emerald-950'}>
    <Check size={18} className="mr-1 inline"/> Round started{active?' · '+active+' courts in play':''}
  </p>}
  {!started&&fixed&&!fixed.canStart&&<p role="status" className="mb-2 rounded-lg bg-amber-100 p-2 text-sm text-amber-950">Waiting for the whole round · {fixed.allocated}/{fixed.expected} courts assigned{fixed.block?' · '+fixed.block:''}. The timer won’t start a partial round.</p>}
  {error&&<p role="alert" className="mb-2 text-sm text-destructive">{error}</p>}
  {followerDeadline!==null?<YellowFollowerClock key={key} deadline={followerDeadline} slim={slim}/>:<RoundTimer key={key} slim={slim} localClock adjustable sharedStartCue preferFemaleEnglish recordedSharedStartAt={initiatingStartAt} playMinutes={minutes} restMinutes={0}
    autoStart={confirmed===key} autoStartKey={confirmed===key?key:null}
    renderFreshStart={unlockAudio=>allowStart&&onSaveState&&!(started||confirmed===key)?<Button type="button" aria-busy={pending}
      data-testid="tournival-start-round" className="min-h-12 flex-1 gap-2 bg-emerald-700 font-bold text-white hover:bg-emerald-800"
      disabled={pending||!canStart||!ready.length||!fullReady} onClick={()=>begin(unlockAudio)}>
      <Play size={18}/>{pending?'Starting round…':(!fullReady?'Waiting for full round':'Start Timer'+(ready.length?' · '+ready.length+' courts':''))}
    </Button>:null}/>}
  {!slim&&confirmed===key&&<p className="text-xs text-muted-foreground">Pause and any timer adjustments apply to this device’s clock and speaker only. Other screens show the configured shared round time.</p>}
  {clockRunning&&<Button type="button" size="sm" variant="outline" aria-expanded={!slim} onClick={()=>setExpandedKey(slim?key:null)}>{slim?'Expand timer':'Collapse timer'}</Button>}
  </div>
 </section>;
}
