import React,{useRef,useState} from 'react';
import {Play,Check} from 'lucide-react';
import RoundTimer from '@/components/kotc/RoundTimer';
import {Button} from '@/components/ui/button';
import {knockoutRecoveryWindows} from '@/lib/tournivalRecovery';
import {startTimedWave,timedWave} from '../../../base44/shared/tournivalTimedWave.js';

export default function YellowTournivalRoundClock({state,visible=true,onSaveState,allowStart=true}){
 const busy=useRef(false);
 const [pending,setPending]=useState(false),[confirmed,setConfirmed]=useState(''),[error,setError]=useState('');
 const wave=timedWave(state);
 if(!wave)return null;
 const {key,stage,round,minutes,ready,active,started,canStart}=wave;
 const heading=stage==='QF'?'Quarter-finals':stage==='SF'?'Semi-finals':stage==='Final'?'Finals & playoffs':'Qualification · Round '+round;
 const begin=async unlockAudio=>{
  if(busy.current||confirmed===key)return;
  if(stage){
   const rest=knockoutRecoveryWindows(state,state.knockoutState.bracket);
   const recovering=ready.some(({match})=>[match.pair1,match.pair2].some(pair=>[pair?.player1?.id,pair?.player2?.id].some(id=>(rest[id]||0)>Date.now())));
   if(recovering&&!window.confirm('Some players are still on their break. Start the round anyway?'))return;
  }
  busy.current=true;setPending(true);setError('');
  // Unlock from this device's tap, but don't sound until the match start is saved.
  void unlockAudio().catch(()=>null);
  try{
   await onSaveState(startTimedWave(state));
   setConfirmed(key);
  }catch(e){
   const status=e?.response?.status??e?.status;
   setError(status===409?'The round changed on another screen. Check the court status before trying again.':'Could not confirm the round start. Check your connection and try again.');
  }
  finally{busy.current=false;setPending(false);}
 };
 return <section hidden={!visible} aria-label="Tournival round timer">
  <p className="text-sm font-bold">{heading} · Round timer</p>
  <p className="mb-1 text-xs text-muted-foreground">Start the round on the device connected to the hall speaker. The horn asks for scores; save them on the court cards.</p>
  {(started||confirmed===key)&&<p role="status" className="mb-2 rounded-lg bg-emerald-100 p-2 text-sm font-bold text-emerald-950">
    <Check size={18} className="mr-1 inline"/> Round started{active?' · '+active+' courts in play':''}
  </p>}
  {error&&<p role="alert" className="mb-2 text-sm text-destructive">{error}</p>}
  <RoundTimer key={key} localClock adjustable sharedStartCue playMinutes={minutes} restMinutes={0}
    autoStart={confirmed===key} autoStartKey={confirmed===key?key:null}
    renderFreshStart={unlockAudio=>allowStart&&onSaveState&&!(started||confirmed===key)?<Button type="button" aria-busy={pending}
      data-testid="tournival-start-round" className="min-h-12 flex-1 gap-2 bg-emerald-700 font-bold text-white hover:bg-emerald-800"
      disabled={pending||!canStart||!ready.length} onClick={()=>begin(unlockAudio)}>
      <Play size={18}/>{pending?'Starting round…':'Start Timer'+(ready.length?' · '+ready.length+' courts':'')}
    </Button>:null}/>
 </section>;
}
