import PublicTournivalHost from './PublicTournivalHost';
import TournivalRefereeScorer from '@/components/tournival/TournivalRefereeScorer';
import TournivalKnockout from '@/components/tournival/TournivalKnockout';
import {hallScenario,hallScenarios} from '@/lib/tournivalHallScenarios';
import {replayFrames} from '@/lib/tournivalPlayerReplay';
import React,{useEffect,useState,useRef} from 'react';
import {useParams} from 'react-router-dom';
import {base44} from '@/api/base44Client';
import TournivalHall from '@/components/tournival/TournivalHall';
import PublicTournivalPlayer from './PublicTournivalPlayer';
export default function TournivalRehearsalPreview(){const {id,view}=useParams();return view==='host'||view==='referee'?<PublicTournivalHost rehearsalId={id}/>:view==='player-select'?<RehearsalPlayerSelector id={id}/>:<RehearsalSpectator/>;}
function RehearsalPlayerSelector({id}){
 const [players,P]=useState(null),[error,E]=useState('');
 useEffect(()=>{let active=true;base44.functions.invoke('legacyTournamentManager',{action:'rehearsal_preview',tournamentId:id,view:'player-select'}).then(r=>{if(!Array.isArray(r.data?.preview?.players))throw Error(r.data?.error||'Rehearsal unavailable');if(active)P(r.data.preview.players)}).catch(e=>{if(active)E(e.message)});return()=>{active=false}},[id]);
 return <main className="p-5 space-y-3"><h1 className="text-xl font-bold">My Tournival · Rehearsal only</h1>{error?<p role="alert">{error}</p>:players?<select aria-label="Select rehearsal player" className="border rounded p-2" value="" onChange={e=>{if(e.target.value)location.href='/tournival/rehearsal/'+encodeURIComponent(id)+'/player/'+encodeURIComponent(e.target.value)}}><option value="">Select a player…</option>{players.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>:<p>Loading rehearsal players…</p>}</main>;
}
function RehearsalSpectator(){
 const {id,view,playerId}=useParams(),[data,setData]=useState(null),[error,setError]=useState('');
 useEffect(()=>{
  let alive=true,timer,delay=12000,prizeLive=false,busy=false;
  async function load(){
   if(!alive||busy)return;
   busy=true;
   try{
    if(scoring.current){delay=12000;return;}
    const r=await base44.functions.invoke('legacyTournamentManager',{action:'rehearsal_preview',tournamentId:id,view,playerId});
    const preview=r.data?.preview;
    if(!preview)throw Error(r.data?.error||'Rehearsal unavailable');
    if(alive){
     setData(old=>old?.state?.revision>preview.state?.revision?old:preview);
     // Only the visible player screen speeds up while the host is drawing.
     // Idle rehearsals, hall previews and retry backoff keep the existing cadence.
     prizeLive=view==='player'&&preview.spotPrizeLive===true;
     delay=prizeLive?2500:12000;
     if(!pending.current)setStep(preview.replayStep??null);
     setError('');
    }
   }catch(e){
    if(alive){setError('Connection temporarily interrupted — retrying');delay=Math.min(60000,Math.max(15000,delay*2));}
   }finally{
    busy=false;
    const visibleDelay=delay+Math.floor(Math.random()*(prizeLive&&delay===2500?750:3000));
    if(alive)timer=setTimeout(load,document.hidden?Math.max(60000,visibleDelay):visibleDelay);
   }
  }
  const wake=()=>{if(!document.hidden&&!busy){clearTimeout(timer);load();}};
  document.addEventListener('visibilitychange',wake);
  load();
  return()=>{alive=false;clearTimeout(timer);document.removeEventListener('visibilitychange',wake)};
 },[id,view,playerId]);
 const scoring=useRef(false);
 const [scoreBusy,setScoreBusy]=useState(false);
 const acceptance=new URLSearchParams(location.search).get('acceptance')==='1';
 const controller=new URLSearchParams(window.location.search).get('controller')==='1';
 const key='tournival-player-replay:'+id+':'+playerId;
 const pending=useRef(false),sliderTimer=useRef(null);
 const [draft,setDraft]=useState(null);
 useEffect(()=>()=>clearTimeout(sliderTimer.current),[]);
 const [step,setStep]=useState(null),[auto,setAuto]=useState(false),[frames,setFrames]=useState(null);
 useEffect(()=>{if(view==='player'&&data?.finalised&&!frames){try{setFrames(replayFrames(data))}catch(e){setError(e.message)}}},[data,frames,view]);
 const go=async n=>{if(pending.current)return;pending.current=true;try{const r=await base44.functions.invoke('legacyTournamentManager',{action:'rehearsal_replay_step',tournamentId:id,step:n});if(!r.data?.success)throw Error(r.data?.error||'Replay save failed');setStep(n)}catch(e){setError(e.message);setAuto(false)}finally{pending.current=false;setDraft(null)}};
 useEffect(()=>{if(!controller||!auto||!frames)return;const t=setInterval(()=>{const n=(step??0)+1;if(n>=frames.length){setAuto(false);return}go(n)},5000);return()=>clearInterval(t)},[controller,auto,frames,step]);
 const replayFrame=frames&&step!==null?frames[Math.min(Math.max(0,step),frames.length-1)]:null;
 const shown=acceptance?data:data?.spotPrizeLive?data:replayFrame?((replayFrame.finalised||data?.spotPrizeWinners?.length)?{...replayFrame,spotPrizeLive:false,spotPrizeWinners:data?.spotPrizeWinners||[]}:replayFrame):data;
 const hallIndex=data?.hallScenario??null;
 const hallOrder=[0,8,1,2,3,4,5,6,7], hallPosition=hallOrder.indexOf(hallIndex);
 const hallStarted=React.useMemo(()=>Date.now(),[hallIndex]);
 const selectHall=async n=>{if(pending.current)return;pending.current=true;try{const r=await base44.functions.invoke('legacyTournamentManager',{action:'rehearsal_hall_scenario',tournamentId:id,step:n});if(!r.data?.success)throw Error('Scenario save failed');setData(d=>({...d,hallScenario:n}));}catch(e){setError(e.message)}finally{pending.current=false}};
 useEffect(()=>{if(view!=='hall'||!controller||!auto)return;const t=setInterval(()=>{if(hallPosition>=8)setAuto(false);else selectHall(hallOrder[hallPosition+1])},15000);return()=>clearInterval(t)},[view,controller,auto,hallIndex]);
 if(view==='referee'||view==='host'){
  const m=data?.state?.knockoutState?.bracket.find(x=>x.stage==='Final');
  if(!m)return <p>{error||'Start the Gold Final in the saved rehearsal first.'}</p>;
  if(view==='host')return <main className="p-3"><p className="font-bold text-amber-700">REHEARSAL ONLY — host view</p><TournivalKnockout tournament={data.tournament} knockoutState={data.state.knockoutState} isAdmin={false} matchFormat={data.state.matchFormat}/></main>;
  return <><p className="text-center font-bold bg-amber-100 text-amber-950">REHEARSAL ONLY — Gold Final</p><TournivalRefereeScorer match={m} busy={scoreBusy} error={error} onExit={()=>location.href='/tournival/rehearsal/'+id+'/host'} defaultFormat={data.state.knockoutMatchFormat||data.state.matchFormat} onAction={async(kind,side,matchFormat,matchRevision)=>{scoring.current=true;setScoreBusy(true);try{const r=await base44.functions.invoke('legacyTournamentManager',{action:'rehearsal_referee',tournamentId:id,matchId:m.id,kind,side:kind==='confirm'?undefined:side,servingSideAtHorn:kind==='confirm'?side:undefined,matchFormat,matchRevision,operationId:crypto.randomUUID()});if(!r.data?.success)throw Error(r.data?.error||'Score save failed');setData(old=>({...old,state:r.data.state}));setError('');return r.data.state?.knockoutState?.bracket?.find(match=>match.id===m.id)}finally{scoring.current=false;setScoreBusy(false)}}}/></>;
 }
 if(view==='hall')return controller?<main className="p-6 space-y-4"><h1 className="text-2xl font-bold">Hall scenario controller</h1><a target="_blank" rel="noreferrer" href={window.location.pathname}>Open spectator screen</a><div className="flex gap-2"><button onClick={()=>selectHall(hallOrder[Math.max(0,hallPosition-1)])}>Previous</button><button onClick={()=>selectHall(hallOrder[Math.min(8,hallPosition+1)])}>Next</button><button onClick={()=>setAuto(v=>!v)}>{auto?"Pause":"Auto play"}</button></div><div className="flex flex-wrap gap-2">{hallOrder.map((i,pos)=><button key={i} className={'border rounded p-3 '+(hallIndex===i?'bg-blue-700 text-white':'')} onClick={()=>selectHall(i)}>{pos+1}. {hallScenarios[i]}</button>)}</div>{error&&<p role="alert">{error}</p>}</main>:data?<><div className="bg-amber-100 text-amber-950 text-center font-bold">REHEARSAL ONLY — Hall display</div><TournivalHall {...data} standalone scenario={acceptance?null:hallIndex} state={acceptance?data.state:hallScenario(data.state,hallIndex,hallStarted)}/></>:<p>{error||'Loading rehearsal…'}</p>;
 return <main className="p-3"><p className="bg-amber-100 text-amber-950 font-bold p-3">REHEARSAL ONLY — authorised host preview, not a live participant link</p>{view==='player'&&!acceptance&&frames&&<section className="rounded border p-3 space-y-2"><p>Player journey replay · {shown?.label||'Completed rehearsal'}</p>{controller?<><button onClick={()=>go(0)}>Restart</button> · <button onClick={()=>go(Math.max(0,(step??0)-1))}>Previous</button> · <button onClick={()=>go(Math.min(frames.length-1,(step??-1)+1))}>Next</button> · <button onClick={()=>setAuto(v=>!v)}>{auto?'Pause':'Auto play'}</button><input aria-label="Replay step" type="range" min="0" max={frames.length-1} value={draft??step??frames.length-1} onChange={e=>{const n=Number(e.target.value);setAuto(false);setDraft(n);clearTimeout(sliderTimer.current);sliderTimer.current=setTimeout(()=>go(n),700);}}/><p>{(step??frames.length-1)+1} / {frames.length}</p></>:<a className="underline" href={window.location.pathname+'?controller=1'} target="_blank" rel="noreferrer">Open player journey controller on desktop</a>}</section>}{!shown?<p>Loading rehearsal…</p>:view==='hall'?<TournivalHall {...shown}/>:<PublicTournivalPlayer previewData={shown}/>}</main>;
}
