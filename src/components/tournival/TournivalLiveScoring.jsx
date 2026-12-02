import TournivalMatchClock from './TournivalMatchClock';
import React,{useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {validateTournivalScore} from '@/lib/tournivalEngine';
import {indexTournivalMatches,scheduleTournivalCourts,recordTournivalResult,qualificationQueue,startTournivalMatch} from '@/lib/tournivalScheduler';

/**
 * Independent asynchronous Tournival court workflow.
 * All commands go through the enclosing authenticated version-checked host save.
 * No KOTC state or operations. The authoritative state is always the server reply.
 */
export default function TournivalLiveScoring({state,playerMap={},onSaveState,isAdmin}) {
 const busyRef=useRef(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [drafts,setDrafts]=useState({});
 const [editing,setEditing]=useState(null);
 const matches=state.matches||indexTournivalMatches(state.rounds||[]);
 const courtLimit=Number(state.numCourts||4);
 const active=matches.filter(m=>m.status==='playing').sort((a,b)=>a.court-b.court);
 const waiting=matches.filter(m=>m.status==='waiting');
 const complete=matches.filter(m=>m.status==='completed');
 const queue=qualificationQueue(matches,{unavailable:state.unavailablePlayerIds||[],restUntil:state.restUntil||{}});
 const recommended=queue.find(m=>m.ready);
 const format=state.matchFormat||'first_11_by1';
 const apply=async makeNext=>{
   if(busyRef.current)return;
   busyRef.current=true;setBusy(true);setError('');
   try{
     const next=makeNext();
     await onSaveState(next);
   }catch(e){setError(e?.message||'Save failed; refresh and check confirmed state.');}
   finally{busyRef.current=false;setBusy(false);}
 };
 const allocate=()=>apply(()=>{
   const scheduled=scheduleTournivalCourts(matches,{courts:courtLimit,
     unavailable:state.unavailablePlayerIds||[],restUntil:state.restUntil||{},paused:state.paused===true});
   if(!scheduled.assignments.length)throw Error('No eligible match can be assigned. Check holds, rest and player availability.');
   return {...state,matches:scheduled.matches};
 });
 const submit=match=>apply(()=>{
   if(match.calledAt!=null && match.actualMatchStartedAt==null)throw Error('Start the match before recording a score');
   const d=drafts[match.id]||{};
   const validated=validateTournivalScore(d.a,d.b,format);
   if(!validated.valid)throw Error(validated.error);
   const saved=recordTournivalResult(matches,{matchId:match.id,
     expectedRevision:match.revision,idempotencyKey:crypto.randomUUID(),scoreA:d.a,scoreB:d.b,matchFormat:format},validateTournivalScore);
   const scheduled=scheduleTournivalCourts(saved.matches,{courts:courtLimit,
     unavailable:state.unavailablePlayerIds||[],restUntil:state.restUntil||{},paused:state.paused===true});
   const results={...state.results};
   for(const m of scheduled.matches.filter(x=>x.status==='completed')){
     results[m.round]={...(results[m.round]||{}),[m.order+1]:m.result};
   }
   const allComplete=scheduled.matches.every(m=>m.status==='completed');
   const nextRound=allComplete?(state.rounds?.length||0)+1:Math.min(...scheduled.matches.filter(m=>m.status!=='completed').map(m=>m.round));
   return {...state,matches:scheduled.matches,results,currentRound:nextRound,status:allComplete?'Group Complete':'In Progress'};
 });
 const correct=match=>apply(()=>{
   if(state.knockoutState)throw Error('Qualification is locked after knockout creation');
   const d=drafts[match.id]||{};
   const validated=validateTournivalScore(d.a,d.b,format);
   if(!validated.valid)throw Error(validated.error);
   const reason=window.prompt('Reason for score correction (required):');
   if(!reason||reason.trim().length<6)throw Error('Correction cancelled: reason required');
   const result={scoreA:Number(d.a),scoreB:Number(d.b),winner:Number(d.a)>Number(d.b)?'A':'B'};
   const next={...state,matches:matches.map(m=>m.id===match.id?{...m,result,revision:m.revision+1}:m),results:{...state.results,[match.round]:{...state.results[match.round],[match.order+1]:result}}};
   return next;
 });
 const label=ids=>ids.map(id=>playerMap[id]||id).join(' & ');
 const missing=matches.length===0;
 return <section className="space-y-4">
  <div className="glass rounded-xl p-4"><h3 className="font-semibold">Continuous Tournival Court Control</h3>
   <p className="text-xs text-muted-foreground">{complete.length}/{matches.length} qualification matches confirmed · {active.length} active · {waiting.length} waiting · {courtLimit} courts</p>
  </div>
  {isAdmin&&<div className="flex gap-2">
    <Button onClick={allocate} disabled={busy||missing||state.paused===true||waiting.length===0||active.length>=courtLimit}>Allocate free courts</Button>
    <Button variant="outline" onClick={()=>apply(()=>({...state,paused:!state.paused}))} disabled={busy||missing}>{state.paused?'Resume allocations':'Pause allocations'}</Button>
   </div>}
  {state.paused&&<p className="text-xs text-amber-400">Court allocations paused. Existing matches remain visible.</p>}
  {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
  {missing&&<p role="alert">No fixture records found. Generate a draw in Setup.</p>}
  <div className="grid sm:grid-cols-2 gap-3">{active.map(match=>{
    const d=drafts[match.id]||{};
    return <article key={match.id} className={'rounded-xl border p-4 space-y-2 '+(match.actualMatchStartedAt!=null?'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30':'border-amber-500 bg-amber-50 dark:bg-amber-950/30')}>
      <h4 className="font-semibold text-sm text-green-600">Proceed to Court {match.court} · Round {match.round}, Match {match.order+1}</h4>
      <p className="font-bold text-sm">{match.actualMatchStartedAt!=null?'IN PLAY':'CALLED TO COURT — awaiting start'}</p>
      <TournivalMatchClock startedAt={match.actualMatchStartedAt}/>
      {isAdmin&&match.actualMatchStartedAt==null&&<Button disabled={busy} onClick={()=>apply(()=>({...state,matches:startTournivalMatch(matches,match.id)}))}>Start match</Button>}
      <p className="text-xs">{label(match.teamA)}</p>
      <p className="text-center">v</p>
      <p className="text-xs">{label(match.teamB)}</p>
      {isAdmin&&match.actualMatchStartedAt!=null&&<div className="flex flex-wrap items-center gap-2">
        <Input aria-label={`A score ${match.id}`} type="number" min="0" value={d.a??''} onChange={e=>setDrafts(prev=>({...prev,[match.id]:{...prev[match.id],a:e.target.value}}))}/>
        <span>–</span>
        <Input aria-label={`B score ${match.id}`} type="number" min="0" value={d.b??''} onChange={e=>setDrafts(prev=>({...prev,[match.id]:{...prev[match.id],b:e.target.value}}))}/>
        <Button onClick={()=>submit(match)} disabled={busy||match.actualMatchStartedAt==null}>Save Score &amp; End Match</Button>
      </div>}
    </article>;
  })}</div>
  {state.rehearsal&&isAdmin&&!state.knockoutState&&complete.length>0&&<details><summary>Correct completed scores</summary>{complete.map(m=><div key={m.id} className="border rounded p-2">
    <p>{label(m.teamA)} v {label(m.teamB)} · {m.result.scoreA}–{m.result.scoreB}</p>
    <Button onClick={()=>{setEditing(m.id);setDrafts(d=>({...d,[m.id]:{a:m.result.scoreA,b:m.result.scoreB}}))}}>Edit score {m.id}</Button>
    {editing===m.id&&<div className="flex gap-2"><Input aria-label="Corrected A score" type="number" value={drafts[m.id]?.a??''} onChange={e=>setDrafts(d=>({...d,[m.id]:{...d[m.id],a:e.target.value}}))}/><Input aria-label="Corrected B score" type="number" value={drafts[m.id]?.b??''} onChange={e=>setDrafts(d=>({...d,[m.id]:{...d[m.id],b:e.target.value}}))}/><Button disabled={busy} onClick={()=>correct(m)}>Confirm correction</Button></div>}
  </div>)}</details>}
  {queue.length>0&&<section aria-live="polite" className="space-y-2"><h3 className="font-semibold">Upcoming matches · {queue.filter(m=>m.ready).length} ready</h3>
   {queue.map(m=><div key={m.id} data-testid="upcoming-match" className={m.ready?'rounded-lg border border-green-500 bg-green-500/10 p-3':'rounded-lg border border-amber-500/40 p-3'}>
    <p className="font-semibold text-sm">Round {m.round} · Match {m.order+1}</p>
    <p className={m.ready?'text-green-600 font-bold text-sm':'text-amber-600 text-sm'}>{m.ready?(m.id===recommended?.id?'Recommended next — get ready':'All four players ready'):'Waiting for '+m.unavailableIds.length+' player(s)'}</p>
    <p className="text-sm">{label(m.teamA)} v {label(m.teamB)}</p>
    {!m.ready&&<p className="text-xs">Unavailable: {label(m.unavailableIds)}</p>}
   </div>)}</section>}
  {waiting.length>0&&<p className="text-xs text-muted-foreground">{waiting.length} waiting fixtures are allocated as courts and eligible players become free.</p>}
  {matches.length>0&&complete.length===matches.length&&<p role="status" className="font-semibold text-primary">Qualification complete. Review standings, then create the mandatory knockout and final.</p>}
 </section>;
}
