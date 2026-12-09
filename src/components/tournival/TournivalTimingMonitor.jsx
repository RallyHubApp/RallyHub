import React,{useState,useEffect} from 'react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {forecastTournivalProgress,tournivalBookingClock,tournivalForecastDuration,adaptiveTournivalForecast} from '@/lib/tournivalTiming';
import {tournivalStageTiming} from '@/lib/tournivalStatistics';
import {indexTournivalMatches} from '@/lib/tournivalScheduler';

export default function TournivalTimingMonitor({state,onSaveState,isAdmin,compact=false,tournament,rehearsal=false}) {
 const [editing,setEditing]=useState(false);
 const [venueEnd,setVenueEnd]=useState(state?.venueEndAt||'');
 const [failure,setFailure]=useState(''),[saving,setSaving]=useState(false);
 const [wallNow,setNow]=useState(Date.now);
 useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer)},[]);
 const matches=state?.matches||indexTournivalMatches(state?.rounds||[]);
 const {minutes:average,timed,actual}=tournivalForecastDuration(state,matches);
 const {now,deadline,bookedStart,bookedEnd}=tournivalBookingClock(tournament,state,wallNow,rehearsal);
 const clockText=ms=>new Date(ms).toLocaleTimeString('en-IE',{timeZone:'Europe/Dublin',hour:'2-digit',minute:'2-digit'});
 let timing;
 try{timing=forecastTournivalProgress({matches,courts:state?.numCourts||4,
    minutesPerMatch:average,timed,wallNow,changeoverMinutes:state?.changeoverMinutes??3,
    venueEndAt:deadline,now,actualStartedAt:rehearsal&&bookedStart!==null&&state?.actualStartedAt?new Date(bookedStart).toISOString():state?.actualStartedAt||'',
    paused:state?.paused===true});}
 catch(e){return <p role="alert" className="text-xs text-destructive">{e.message}</p>;}
 const stageTiming=tournivalStageTiming(state);
 const adaptive=adaptiveTournivalForecast({...state,matches,rehearsal:rehearsal||state?.rehearsal},wallNow,average,state?.changeoverMinutes??3,timed);
 const forecastBase=Math.max(now,bookedStart??now);
 const projected=forecastBase+adaptive.expectedMinutes*60000;
 const conservative=forecastBase+adaptive.conservativeMinutes*60000;
 const safeSpare=deadline?Math.floor((Date.parse(deadline)-conservative)/60000)-10:null;
 const extraWaves=safeSpare===null?null:Math.max(0,Math.floor(safeSpare/Math.max(1,adaptive.average+adaptive.change+2)));
 const forecastDetails=<div className="text-sm space-y-1"><p>Changeover: {adaptive.change.toFixed(1)} min ({adaptive.changeSamples?adaptive.changeSamples+' observed':'estimated'}) · Match samples: {adaptive.matchSamples}</p><p>Conservative finish: <strong>{clockText(conservative)}</strong> · {safeSpare===null?'No deadline':Math.max(0,safeSpare)+' min spare after 10 min closing allowance'}</p><p>{extraWaves===null?'':extraWaves>0?'Optional extra games: up to '+extraWaves+' court waves (subject to availability).':'No safe extra-game allowance yet.'}</p></div>;
 const buffer=deadline?Math.floor((Date.parse(deadline)-projected)/60000):null;
 const status=buffer===null?'Deadline not set':buffer<0?'Behind schedule':safeSpare<0?'At risk':safeSpare>=adaptive.average+adaptive.change?'Ahead of schedule':'On track';
 const overview=<div className="space-y-3">
  <div className="flex flex-wrap items-center justify-between gap-2 text-base"><strong>Tournament Time Tracker · {rehearsal?'Simulated clock':'Live clock'} {clockText(now)} · Venue closes {deadline?clockText(Date.parse(deadline)):'—'}</strong><strong className={buffer===null?'text-muted-foreground':buffer<0?'text-red-700':buffer<=10?'text-amber-700':'text-green-700'}>● {status}</strong></div>
  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 text-sm">
   <div>Venue remaining<strong className="block text-2xl font-bold tabular-nums leading-tight">{deadline?Math.max(0,Math.ceil((Date.parse(deadline)-Math.max(now,bookedStart??now))/60000))+' min':'—'}</strong></div>
   <div>Projected finish<strong className="block text-2xl font-bold tabular-nums leading-tight">{clockText(projected)}</strong></div>
   <div>Time buffer<strong className="block text-2xl font-bold tabular-nums leading-tight">{buffer===null?'—':buffer+' min'}</strong></div>
   <div>{timed?'Fixed round duration':'Average match'}<strong className="block text-2xl font-bold tabular-nums leading-tight">{average.toFixed(1)} min <span className="text-sm font-medium">{timed?'fixed':actual?'actual':'estimated'}</span></strong></div>
  </div>
  {forecastDetails}
  <p className="text-sm">Elapsed {timing.elapsedMinutes??0} min · Qualification {timing.completed}/{timing.total} · {timing.active} active courts</p>
 </div>;
 if(compact==='summary')return <details className="rounded-lg border px-3 py-2" aria-label="Tournament Time Tracker">
  <summary className="cursor-pointer text-sm">
   <strong>Tournament Time Tracker</strong> · {rehearsal?'Simulated':'Live'} {clockText(now)} · {deadline?'Closes '+clockText(Date.parse(deadline)):'No closing time'} · Finish {clockText(projected)} · <strong className={buffer===null?'text-muted-foreground':buffer<0?'text-red-700':buffer<=10?'text-amber-700':'text-green-700'}>{status}</strong>
  </summary>
  <div className="mt-3 border-t pt-3">{overview}</div>
 </details>;
 if(compact)return <section className="rounded-lg border p-4" aria-label="Tournament Time Tracker">{overview}</section>;
 const saveDeadline=async()=>{
  if(!isAdmin||saving)return;
  setSaving(true);setFailure('');
  try{
   const stamp=venueEnd?new Date(venueEnd).toISOString():'';
   await onSaveState({...state,venueEndAt:stamp});
   setEditing(false);
  }catch(e){setFailure(e.message||'Unable to save venue deadline');}
  finally{setSaving(false);}
 };
 return <section className="glass rounded-xl p-4 space-y-3">
  <div><h3 className="font-semibold">Live Schedule Monitor</h3>
    <p className="text-xs text-muted-foreground">Interclub-style operational forecast; warnings only. Never silently changes scoring rules or fixtures.</p></div>
  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
   <div className="rounded border border-border p-2"><strong className="block text-lg">{timing.completed}/{timing.total}</strong>Completed</div>
   <div className="rounded border border-border p-2"><strong className="block text-lg">{timing.active}</strong>Active courts</div>
   <div className="rounded border border-border p-2"><strong className="block text-lg">{timing.waiting}</strong>Waiting</div>
   <div className="rounded border border-border p-2"><strong className="block text-lg">{timing.estimatedRemainingMinutes}m</strong>Estimated remaining</div>
  </div>
  <p className="text-xs">Current court utilisation: {timing.courtUtilisationPercent}% · Projected qualification completion: {new Date(timing.projectedEndAt).toLocaleString('en-IE')}</p>
  {timing.projectedOverrunMinutes>0&&<div role="alert" className="space-y-1">
   <p className="font-semibold text-amber-400">Projected venue overrun: {timing.projectedOverrunMinutes} minutes</p>
   {timing.recoveries.map(item=><p className="text-xs" key={item}>{item}</p>)}
  </div>}
  {forecastDetails}
  <div className="overflow-x-auto"><p className="font-semibold text-sm">Stage timing {rehearsal?"— rehearsal only, excluded from live statistics":""}</p><table className="w-full text-xs"><thead><tr><th>Stage</th><th>Timed matches</th><th>Average minutes</th><th>Elapsed minutes</th></tr></thead><tbody>{stageTiming.map(x=><tr key={x.stage}><td>{x.stage}</td><td>{x.count}</td><td>{x.averageMinutes?.toFixed(1)??"—"}</td><td>{x.elapsedMinutes?.toFixed(1)??"—"}</td></tr>)}</tbody></table></div>
  {!deadline&&<p className="text-xs text-amber-400">Set the venue deadline to enable overrun warnings.</p>}
  {isAdmin&&bookedEnd===null&&<div className="space-y-2">
    <Button variant="outline" size="sm" onClick={()=>setEditing(x=>!x)}>{editing?'Cancel':'Set venue deadline'}</Button>
    {editing&&<div className="flex gap-2">
      <Input aria-label="Venue closing date and time" type="datetime-local" value={venueEnd?new Date(venueEnd).toISOString().slice(0,16):''} onChange={e=>setVenueEnd(e.target.value)}/>
      <Button size="sm" disabled={saving} onClick={saveDeadline}>Save</Button>
    </div>}
  </div>}
  {failure&&<p role="alert" className="text-xs text-destructive">{failure}</p>}
 </section>;
}
