import React,{useRef,useState} from 'react';
import {Play,Check} from 'lucide-react';
import RoundTimer from '@/components/kotc/RoundTimer';
import {Button} from '@/components/ui/button';
import {unlockRallyHubAudio} from '@/lib/rallyHubHallAudio';
import {knockoutRecoveryWindows} from '@/lib/tournivalRecovery';
import {startTimedWave,timedWave} from '../../../base44/shared/tournivalTimedWave.js';

export default function TournivalRoundClock({state,visible=true,onSaveState,allowStart=true}){
 const busy=useRef(false);
 const [pending,setPending]=useState(false),[confirmed,setConfirmed]=useState(''),[error,setError]=useState('');
 const wave=timedWave(state);
 if(!wave)return null;
 const {key,stage,round,minutes,ready,active,started,canStart}=wave;
 const heading=stage==='QF'?'Quarter-finals':stage==='SF'?'Semi-finals':stage==='Final'?'Finals & playoffs':'Qualification · Round '+round;
 const begin=async()=>{
  if(busy.current||confirmed===key)return;
  if(stage){
   const rest=knockoutRecoveryWindows(state,state.knockoutState.bracket);
   const recovering=ready.some(({match})=>[match.pair1,match.pair2].some(pair=>[pair?.player1?.id,pair?.player2?.id].some(id=>(rest[id]||0)>Date.now())));
   if(recovering&&!window.confirm('Some players are still on their break. Start the round anyway?'))return;
  }
  busy.current=true;setPending(true);setError('');
  // Unlock from this device's tap, but don't sound until the match start is saved.
  const audio=unlockRallyHubAudio().catch(()=>null);
  try{
   await onSaveState(startTimedWave(state));
   await audio;
   setConfirmed(key);
  }catch(e){setError(e.message||'Round start was not confirmed. Check the courts before retrying.');}
  finally{busy.current=false;setPending(false);}
 };
 return <section hidden={!visible} aria-label="Tournival round timer">
  <p className="text-sm font-bold">{heading} · Round timer</p>
  <p className="mb-1 text-xs text-muted-foreground">Start the round on the device connected to the hall speaker. The horn asks for scores; save them on the court cards.</p>
  {allowStart&&onSaveState&&<div className="mb-2">
   <Button type="button" aria-busy={pending} data-testid="tournival-start-round"
     className={'min-h-12 w-full gap-2 font-bold '+((started||confirmed===key)?'bg-emerald-100 text-emerald-950 disabled:opacity-100':'')}
     disabled={pending||!canStart||!ready.length||started||confirmed===key} onClick={begin}>
    {started||confirmed===key?<><Check size={18}/> Round started{active?' · '+active+' courts in play':''}</>:<><Play size={18}/>{pending?'Starting round…':'Start Round'+(ready.length?' · '+ready.length+' courts':'')}</>}
   </Button>
   {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
  </div>}
  <RoundTimer key={key} localClock adjustable playMinutes={minutes} restMinutes={0}
    autoStart={confirmed===key} autoStartKey={key}/>
 </section>;
}
