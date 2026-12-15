import {isYellowFixedWave,yellowFixedWavePlan,yellowRecoveryMinutes} from '@/lib/tournivalYellowFixedWave';
import {callTournivalRecoveryMatch,changeQualificationAvailability,DEFAULT_TOURNIVAL_RECOVERY_MINUTES} from '@/lib/tournivalScheduler';
import {tournivalRecoveryMinutes,tournivalUnavailableIds} from '@/lib/tournivalRecovery';
import TournivalRecoveryNotice from './TournivalRecoveryNotice';
import {Trophy,CheckCircle} from 'lucide-react';
import TournivalCourtGrid from './TournivalCourtGrid';
import {KotcLiveCourtEditorToggle} from '@/components/sporting/KotcCourtLayoutEditor';
import TournivalLiveCourtEditor from './TournivalLiveCourtEditor';
import {QUALIFICATION_COURT_EDIT_REASON} from '@/lib/tournivalLiveCourtEditor';
import TournivalMatchClock from './TournivalMatchClock';
import React,{useRef,useState,useEffect} from 'react';
import {Button} from '@/components/ui/button';
import TournivalScoreField,{acceptsTournivalScoreDraft} from './TournivalScoreField';
import {Input} from '@/components/ui/input';
import {buildTournivalResult,validateTournivalScore} from '@/lib/tournivalEngine';
import {needsTournivalTieDecision,TournivalTieAtHorn,TournivalTieDecision} from './TournivalTieAtHorn';
import {indexTournivalMatches,scheduleTournivalCourts,recordTournivalResult,qualificationQueue,startTournivalMatch,adjustOpeningMatches,moveUnstartedMatch} from '@/lib/tournivalScheduler';

/**
 * Independent asynchronous Tournival court workflow.
 * All commands go through the enclosing authenticated version-checked host save.
 * No KOTC state or operations. The authoritative state is always the server reply.
 */
export default function TournivalLiveScoring({state,playerMap={},onSaveState,onMatchCommand,isAdmin,compact=false,hostJourney=null,groupStart=false,yellowAllocationOwner=false}) {
 const busyRef=useRef(false);
 const [busy,setBusy]=useState(false);
 const [now,setNow]=useState(Date.now());useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer)},[]);
 const recoveryAllocationRef=useRef(null);
 const pendingRef=useRef(new Set());const [pending,setPending]=useState([]);
 const command=async(match,kind,details={})=>{if(pendingRef.current.has(match.id))return;pendingRef.current.add(match.id);setPending([...pendingRef.current]);setError('');try{await onMatchCommand({kind,matchId:match.id,matchRevision:match.revision,operationId:crypto.randomUUID(),...details});}catch(e){setError(e.message||'Match save not confirmed');}finally{pendingRef.current.delete(match.id);setPending([...pendingRef.current]);}};
 const [error,setError]=useState('');
 const [drafts,setDrafts]=useState({});
 const [editing,setEditing]=useState(null);
 const [delayedPlayer,setDelayedPlayer]=useState('');
 const [openingMatch,setOpeningMatch]=useState('');
 const [liveEditorOpen,setLiveEditorOpen]=useState(false);
 const matches=state.matches||indexTournivalMatches(state.rounds||[]);
 const fixedWave=isYellowFixedWave(state);
 const fixedPlan=fixedWave?yellowFixedWavePlan(state,now):null;
 const courtLimit=Number(state.numCourts||4);
 const currentWavePlayers=new Set(matches.filter(m=>m.round===(fixedPlan?.round??state.currentRound)).flatMap(m=>[...m.teamA,...m.teamB]));
 const sitOut=fixedWave&&fixedPlan?(state.playerIds||[]).filter(id=>!currentWavePlayers.has(id)&&!tournivalUnavailableIds(state).includes(id)).map(id=>playerMap[id]).filter(Boolean):[];

 const active=matches.filter(m=>m.status==='playing').sort((a,b)=>a.court-b.court);
 const waiting=matches.filter(m=>m.status==='waiting');
 const complete=matches.filter(m=>m.status==='completed');
 const queue=qualificationQueue(matches,{unavailable:tournivalUnavailableIds(state),restUntil:(fixedWave?yellowRecoveryMinutes(state):tournivalRecoveryMinutes(state.restMinutes))?state.restUntil||{}:{},at:now});
 const recommended=queue.find(m=>m.ready);
 const upcoming=[...queue.filter(m=>m.ready),...queue.filter(m=>!m.ready).sort((a,b)=>a.unavailableIds.length-b.unavailableIds.length||a.round-b.round)].slice(0,4);
 const remaining=queue.filter(m=>!upcoming.some(u=>u.id===m.id));
 const nextBlocked=upcoming.find(m=>!m.ready);
 const blockedIds=nextBlocked?.unavailableIds||[];
 const otherCourts=[...new Set(active.filter(m=>[...m.teamA,...m.teamB].some(id=>blockedIds.includes(id))).map(m=>m.court))];
 const absent=blockedIds.some(id=>state.unavailablePlayerIds?.includes(id));
 const inRecovery=blockedIds.some(id=>(state.restUntil?.[id]||0)>now);
 const nextOnWait=nextBlocked?'R'+nextBlocked.round+' M'+(nextBlocked.order+1)+': ':'';
 const waitingDetails=state.paused?'Resume allocations when play can continue.'
   : !waiting.length?'All remaining fixtures are already assigned or completed.'
   : recommended?'Round '+recommended.round+' · Match '+(recommended.order+1)+' is ready to call.'
   : absent?nextOnWait+'Waiting for a late or unavailable player.'
   : inRecovery?nextOnWait+'Waiting for player recovery to finish.'
   : otherCourts.length?nextOnWait+'Waiting for players on '+(otherCourts.length===1?'Court ':'Courts ')+otherCourts.join(', ')+'.'
   :'No waiting fixture has four eligible players yet.';
 const durationSince=at=>{
   const seconds=Math.max(0,Math.floor((now-Number(at))/1000));
   return String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
 };
 const format=state.matchFormat||'first_11_by1';
 const maxDraftScore=format==='first_11_by1'?11:99;
 const acceptScore=value=>acceptsTournivalScoreDraft(value,maxDraftScore);
 const apply=async (makeNext,options={})=>{
   if(busyRef.current)return;
   busyRef.current=true;setBusy(true);setError('');
   try{
     const next=makeNext();
     await onSaveState(next,options);
     return true;
   }catch(e){setError(e?.message||'Save failed; refresh and check confirmed state.');}
   finally{busyRef.current=false;setBusy(false);}
 };
 const allocate=()=>apply(()=>{
   const scheduled=fixedWave?yellowFixedWavePlan(state):scheduleTournivalCourts(matches,{courts:courtLimit,
     unavailable:state.unavailablePlayerIds||[],restUntil:state.restUntil||{},paused:state.paused===true});
   if(!scheduled?.assignments.length)throw Error('No eligible match can be assigned. Check holds, rest and player availability.');
   return {...state,matches:scheduled.matches};
 });
 useEffect(()=>{
   if(fixedWave){
    if(!yellowAllocationOwner||!isAdmin||!state.actualStartedAt||!fixedPlan?.assignments.length||busyRef.current)return;
    const key='fixed:'+String(state.revision??0)+':'+fixedPlan.round;
    if(recoveryAllocationRef.current===key)return;
    recoveryAllocationRef.current=key;
    void allocate();
    return;
   }
   if(!isAdmin||!state.actualStartedAt||state.knockoutState||state.paused||busyRef.current||!recommended||active.length>=courtLimit)return;
   if(!Object.values(state.restUntil||{}).some(until=>until>0&&until<=now))return;
   const key=String(state.revision??0)+':'+recommended.id;
   if(recoveryAllocationRef.current===key)return;
   recoveryAllocationRef.current=key;
   void allocate();
 },[now,state.revision,state.actualStartedAt,state.knockoutState,state.paused,isAdmin,recommended?.id,active.length,courtLimit,fixedWave,yellowAllocationOwner,fixedPlan?.assignments.length]);
 const submit=match=>onMatchCommand?command(match,'score',{scoreA:drafts[match.id]?.a,scoreB:drafts[match.id]?.b,servingSideAtHorn:drafts[match.id]?.serving}):apply(()=>{
   if(match.calledAt!=null && match.actualMatchStartedAt==null)throw Error('Start the match before recording a score');
   const d=drafts[match.id]||{};
   const validated=validateTournivalScore(d.a,d.b,format,d.serving);
   if(!validated.valid)throw Error(validated.error);
   const saved=recordTournivalResult(matches,{matchId:match.id,
     expectedRevision:match.revision,idempotencyKey:crypto.randomUUID(),scoreA:d.a,scoreB:d.b,matchFormat:format,servingSideAtHorn:d.serving},validateTournivalScore);
   const scheduled=fixedWave?yellowFixedWavePlan({...state,matches:saved.matches})||saved:scheduleTournivalCourts(saved.matches,{courts:courtLimit,preferredCourt:match.court,
     unavailable:state.unavailablePlayerIds||[],restUntil:state.restUntil||{},paused:state.paused===true});
   const results={...state.results};
   for(const m of scheduled.matches.filter(x=>x.status==='completed')){
     results[m.round]={...(results[m.round]||{}),[m.order+1]:m.result};
   }
   const allComplete=scheduled.matches.every(m=>m.status==='completed');
   const nextRound=allComplete?(state.rounds?.length||0)+1:Math.min(...scheduled.matches.filter(m=>m.status!=='completed').map(m=>m.round));
   return {...state,matches:scheduled.matches,results,currentRound:nextRound,status:allComplete?'Group Complete':'In Progress'};
 });
 const correct=async match=>{
 const reason=window.prompt("Reason for score correction (required):");
 if(!reason||reason.trim().length<6)return;
 const ok=await apply(()=>{
   if(state.knockoutState)throw Error('Qualification is locked after knockout creation');
   const d=drafts[match.id]||{};
   const validated=validateTournivalScore(d.a,d.b,format,d.serving);
   if(!validated.valid)throw Error(validated.error);
   const result=buildTournivalResult(d.a,d.b,format,d.serving);
   const next={...state,matches:matches.map(m=>m.id===match.id?{...m,result,revision:m.revision+1}:m),results:{...state.results,[match.round]:{...state.results[match.round],[match.order+1]:result}}};
   return next;
 },{correctionReason:reason});if(ok)setEditing(null);};
 const label=ids=>ids.map(id=>playerMap[id]||id).join(' & ');
 const playerBreak=m=><>
  <TournivalRecoveryNotice endsAt={m.recoveryEndsAt} now={now} players={m.restingIds.map(id=>playerMap[id]||'Player')}/>
  {isAdmin&&m.canOverrideRecovery&&!state.paused&&active.length<courtLimit&&state.actualStartedAt&&
    <Button variant="outline" className="min-h-11" disabled={busy} onClick={()=>apply(()=>callTournivalRecoveryMatch(state,m.id))}>Call now (override break)</Button>}
 </>;
 const chooseServing=(id,serving)=>setDrafts(prev=>({...prev,[id]:{...prev[id],serving}}));
 const tieControl=(m,d,disabled)=>needsTournivalTieDecision(format,d.a,d.b)&&<TournivalTieAtHorn selected={d.serving} disabled={disabled} onSelect={side=>chooseServing(m.id,side)} names={{A:label(m.teamA),B:label(m.teamB)}}/>;
 const movable=m=>isAdmin&&!state.knockoutState&&!busy&&m?.status!=='completed'&&m?.actualMatchStartedAt==null;
 const move=async(id,court)=>{if(id&&await apply(()=>moveUnstartedMatch(state,id,court)))setOpeningMatch('');};
 const drag=m=>movable(m)?{draggable:true,onDragStart:e=>{e.dataTransfer.setData('text/plain',m.id);setOpeningMatch(m.id);}}:{};
 const drop=(court,m)=>isAdmin&&!state.knockoutState&&!busy&&m?.actualMatchStartedAt==null?{onDragOver:e=>e.preventDefault(),onDrop:e=>{e.preventDefault();move(e.dataTransfer.getData('text/plain'),court);}}:{};
 const selectMatch=m=>movable(m)&&<Button variant="outline" aria-pressed={openingMatch===m.id} onClick={()=>setOpeningMatch(m.id)}>Select match R{m.round} M{m.order+1}</Button>;
 const destination=(court,m)=>isAdmin&&!state.knockoutState&&m?.actualMatchStartedAt==null&&<Button variant="outline" disabled={busy||!openingMatch||openingMatch===m?.id} onClick={()=>move(openingMatch,court)}>Move here — Court {court}</Button>;
 const missing=matches.length===0;
 const courtTools=(<>
  {isAdmin&&!state.knockoutState&&matches.some(m=>m.round<=2&&m.status!=='completed')&&<details className="rounded-xl border p-3 space-y-3"><summary className="font-semibold cursor-pointer">Adjust opening matches</summary>
   <p className="text-sm">Move whole matches only. Started matches and the draw remain unchanged.</p>
   <select aria-label="Opening match" className="w-full border rounded p-2 bg-background" value={openingMatch} onChange={e=>setOpeningMatch(e.target.value)}><option value="">Select unstarted match</option>{matches.filter(m=>m.round<=2&&m.status!=='completed'&&m.actualMatchStartedAt==null).map(m=><option key={m.id} value={m.id}>R{m.round} M{m.order+1} · {label(m.teamA)} v {label(m.teamB)}</option>)}</select>
   <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy||!openingMatch} onClick={()=>apply(()=>adjustOpeningMatches(state,{kind:'defer',matchId:openingMatch}))}>Defer match</Button><Button variant="outline" disabled={busy||!waiting.some(m=>m.id===openingMatch)} onClick={()=>apply(()=>adjustOpeningMatches(state,{kind:'advance',matchId:openingMatch}))}>Bring forward</Button>{Array.from({length:courtLimit},(_,i)=>i+1).map(court=><Button key={court} variant="outline" disabled={busy||!active.some(m=>m.id===openingMatch&&m.court!==court)} onClick={()=>apply(()=>adjustOpeningMatches(state,{kind:'move',matchId:openingMatch,court}))}>Move to court {court}</Button>)}</div>
   <select aria-label="Delayed player" className="w-full border rounded p-2 bg-background" value={delayedPlayer} onChange={e=>setDelayedPlayer(e.target.value)}><option value="">Select delayed player</option>{(state.playerIds||[]).filter(id=>!(state.unavailablePlayerIds||[]).includes(id)).map(id=><option key={id} value={id}>{playerMap[id]||id}</option>)}</select>
   <Button disabled={busy||!delayedPlayer} onClick={()=>apply(()=>changeQualificationAvailability(state,delayedPlayer,'late'))}>Mark delayed</Button>
   {(state.delayedPlayerIds||[]).map(id=><Button key={id} variant="outline" disabled={busy} onClick={()=>apply(()=>changeQualificationAvailability(state,id,'reinstate'))}>{playerMap[id]||id} arrived</Button>)}
   <p className="text-xs">Free courts refill automatically after an adjustment when eligible players are ready.</p>
  </details>}
  {isAdmin&&!state.knockoutState&&<p className="text-sm">Drag an unstarted match onto a court, or tap Select match then Move here. An unstarted occupant is swapped back; started matches are protected.</p>}
  {isAdmin&&!state.knockoutState&&<details className="rounded-xl border p-3 space-y-2"><summary>Late arrivals</summary>
   <select aria-label="Delayed player" className="w-full border rounded p-2 bg-background" value={delayedPlayer} onChange={e=>setDelayedPlayer(e.target.value)}><option value="">Select delayed player</option>{(state.playerIds||[]).filter(id=>!(state.unavailablePlayerIds||[]).includes(id)).map(id=><option key={id} value={id}>{playerMap[id]||id}</option>)}</select>
   <Button disabled={busy||!delayedPlayer} onClick={()=>apply(()=>changeQualificationAvailability(state,delayedPlayer,'late'))}>Mark delayed</Button>
   {(state.delayedPlayerIds||[]).map(id=><Button key={id} variant="outline" disabled={busy} onClick={()=>apply(()=>changeQualificationAvailability(state,id,'reinstate'))}>{playerMap[id]||id} arrived</Button>)}
   <p className="text-xs">Free courts refill automatically after an adjustment when eligible players are ready.</p>
  </details>}
  {isAdmin&&<div className="rounded-xl border p-3 space-y-2"><label className="flex items-center justify-between gap-2">Player recovery target <select aria-label="Recovery minutes" className="border rounded p-2 bg-background" value={state.restMinutes??(fixedWave?0:DEFAULT_TOURNIVAL_RECOVERY_MINUTES)} disabled={busy} onChange={e=>apply(()=>({...state,restMinutes:Number(e.target.value),...(Number(e.target.value)===0?{restUntil:{}}:{})}))}>{[0,1,2,3,4,5].map(n=><option key={n} value={n}>{n===0?'Off':n+' min'}</option>)}</select></label>{Object.entries(state.restUntil||{}).filter(([,until])=>until>now).map(([id,until])=><div key={id} className="flex justify-between text-sm"><span>{playerMap[id]||id}</span><strong>{Math.ceil((until-now)/1000)}s remaining</strong></div>)}<p className="text-xs">Use Move or swap whole matches to override recovery when players are ready. Player and court clashes remain protected.</p></div>}
 </>);
 return <section className="space-y-4">
  <div className="flex flex-col gap-2 lg:flex-row lg:items-stretch">
    <div className={'min-w-0 flex-1 rounded-xl bg-[#0C3048] text-white '+(compact?'px-3 py-2':'p-4')}>
      <h3 className="font-bold text-lg">Continuous Tournival Court Control</h3>
      <p className="text-sm text-slate-200">{complete.length}/{matches.length} qualification matches confirmed · {active.length} active · {waiting.length} waiting · {courtLimit} courts</p>
    </div>
  </div>
  {isAdmin&&<div className="flex flex-wrap gap-2">
    {fixedWave?(yellowAllocationOwner&&!!fixedPlan?.assignments.length&&<Button onClick={allocate} disabled={busy||missing}>Prepare full timed round</Button>):<Button onClick={allocate} disabled={busy||missing||state.paused===true||!recommended||active.length>=courtLimit}>Retry automatic allocation</Button>}
    <Button variant="outline" onClick={()=>apply(()=>({...state,paused:!state.paused,matches:state.paused&&!fixedWave?scheduleTournivalCourts(matches,{courts:courtLimit,unavailable:state.unavailablePlayerIds||[],restUntil:state.restUntil||{}}).matches:matches}))} disabled={busy||missing}>{state.paused?'Resume allocations':'Pause allocations'}</Button>
   </div>}
  {compact&&isAdmin?<details className="rounded-lg border px-3 py-2" data-testid="secondary-court-tools">
    <summary className="cursor-pointer text-sm font-semibold">Court tools <span className="font-normal text-muted-foreground">· Move matches, late arrivals and recovery</span></summary>
    <div className="mt-2 space-y-3">{courtTools}</div>
  </details>:courtTools}
  {!!sitOut.length&&<p data-testid="yellow-timed-sit-outs" className="rounded-xl border p-3 text-sm"><strong>Sitting out this round:</strong> {sitOut.join(', ')}</p>}
  {state.paused&&<p className="text-xs text-amber-400">Court allocations paused. Existing matches remain visible.</p>}
  {error&&<p role="alert" className="text-xs text-destructive">{error}</p>}
  {missing&&<p role="alert">No fixture records found. Generate a draw in Setup.</p>}
  {hostJourney}
  {isAdmin&&state.actualStartedAt&&!state.knockoutState&&active.length>0&&<>
    <KotcLiveCourtEditorToggle open={liveEditorOpen} onToggle={()=>setLiveEditorOpen(open=>!open)} testId="tournival-live-player-editor-toggle"/>
    {liveEditorOpen&&<TournivalLiveCourtEditor state={state} playerMap={playerMap} pending={pending} saving={busy}
     onSave={next=>apply(()=>next,{correctionReason:QUALIFICATION_COURT_EDIT_REASON})}/>}
  </>}
  <TournivalCourtGrid numCourts={courtLimit}>{Array.from({length:courtLimit},(_,i)=>{
    const court=i+1;
    const match=active.find(m=>m.court===court);
    if(!match){
      const lastResult=Math.max(0,...complete.filter(m=>m.completedCourt===court).map(m=>Number(m.finishedAt)||0));
      return <article key={court} data-testid={"court-"+court} {...drop(court,match)} className="bg-card shadow-sm rounded-2xl overflow-hidden border border-blue-400">
        <div className="bg-blue-700 text-white p-3 flex justify-between items-center"><h4 className="font-bold text-base">Court {court}</h4><span className="text-xs font-bold">{state.paused?'PAUSED':recommended?'READY TO CALL':'AVAILABLE'}</span></div>
        <div className="p-3 space-y-2">
          <p className="font-semibold">{state.paused?'Allocations paused':!waiting.length?'No matches waiting':recommended?'Ready for allocation':'Waiting for eligible players'}</p>
          <p className="text-sm text-muted-foreground">{waitingDetails}</p>
          {lastResult>0&&waiting.length>0&&<p className="text-xs text-muted-foreground">Since last confirmed score: <span className="tabular-nums">{durationSince(lastResult)}</span></p>}
          {destination(court,match)}
        </div>
      </article>;
    }
    const d=drafts[match.id]||{};
    const started=match.actualMatchStartedAt!=null;
    const savedDraft=buildTournivalResult(d.a,d.b,format,d.serving);
    const valid=!!savedDraft,winner=savedDraft?.winner;
    return <article key={court} data-testid={"court-"+court} {...drop(court,match)} className={'bg-card shadow-sm rounded-2xl overflow-hidden border space-y-0 '+(started?'border-emerald-500':'border-amber-500')}>
      <div {...drag(match)} className={'p-3 text-white '+(started?'bg-emerald-700':'bg-amber-700')}>
        <div className="flex items-center justify-between gap-2"><h4 className="font-bold text-base">Court {match.court}</h4><span className="text-xs font-bold">{started?'IN PLAY':'AWAITING START'}</span></div>
        <div className="flex items-center justify-between gap-2"><span className="text-xs">Round {match.round} · Match {match.order+1}</span>{started?<span className="rounded bg-white px-2 py-1"><TournivalMatchClock startedAt={match.actualMatchStartedAt}/></span>:match.calledAt>0?<span className="text-xs tabular-nums">Called {durationSince(match.calledAt)} ago</span>:null}</div>
      </div>
      <div className="p-3 space-y-2">
      {['A','B'].map(side=>{const key=side.toLowerCase(),wins=winner===side;return <div key={side} className={'grid grid-cols-[minmax(0,1fr)_72px] gap-3 items-center rounded-lg p-2 border '+(wins?'border-green-500/50 bg-green-500/10':'border-transparent')}>
        <div><p className="text-xs uppercase text-muted-foreground flex items-center gap-1">{wins&&<Trophy className="w-4 h-4 text-green-700"/>}Team {side}{wins?' — WINNERS':''}</p>{match['team'+side].map(id=><p key={id} className={'text-base font-bold break-words '+(wins?'text-green-700 dark:text-green-300':'')}>{playerMap[id]||id}</p>)}</div>
        {isAdmin&&started&&<TournivalScoreField aria-label={side+' score '+match.id} className="h-12 text-center text-lg font-bold border-2" maxScore={maxDraftScore} value={d[key]??''} disabled={busy||pending.includes(match.id)} onScoreChange={value=>setDrafts(prev=>({...prev,[match.id]:{...prev[match.id],[key]:value,serving:undefined}}))}/>}
      </div>})}
      {selectMatch(match)}{destination(court,match)}
      {isAdmin&&started&&tieControl(match,d,busy||pending.includes(match.id))}
      {winner&&<div className="rounded-lg bg-green-500/10 border border-green-500/30 p-2 text-center text-sm font-bold text-green-700 dark:text-green-300">Winner preview · {label(match['team'+winner])} win {Math.max(Number(d.a),Number(d.b))}–{Math.min(Number(d.a),Number(d.b))}{savedDraft?.method?' · serving at horn':''}</div>}
      {isAdmin&&(started?<Button className="w-full min-h-12 whitespace-normal" onClick={()=>submit(match)} disabled={busy||pending.includes(match.id)||!valid}>Save Score &amp; End Match</Button>:groupStart&&Number(match.round)===Number(state.currentRound)?null:<Button className="w-full min-h-12" disabled={busy||pending.includes(match.id)} onClick={()=>onMatchCommand?command(match,'start'):apply(()=>({...state,matches:startTournivalMatch(matches,match.id)}))}>Start Match</Button>)}
      </div>
    </article>;
  })}</TournivalCourtGrid>
  {queue.length>0&&<section aria-live="polite" className="space-y-2"><h3 className="font-semibold">Upcoming matches · {queue.filter(m=>m.ready).length} ready</h3>
   {upcoming.map(m=><div key={m.id} data-testid="upcoming-match" {...drag(m)} className={m.ready?'rounded-lg border border-green-500 bg-green-500/10 p-3':'rounded-lg border border-amber-500/40 p-3'}>
    <p className="font-semibold text-sm">Round {m.round} · Match {m.order+1}</p>
    <p className={m.ready?'text-green-600 font-bold text-sm':'text-amber-600 text-sm'}>{m.ready?(m.id===recommended?.id?'Recommended next — get ready':'All four players ready'):'Waiting for '+m.unavailableIds.length+' player(s)'}</p>
    <p className="text-sm">{label(m.teamA)} v {label(m.teamB)}</p>
    {!m.ready&&!m.canOverrideRecovery&&<p className="text-xs">Unavailable: {label(m.unavailableIds)}</p>}{playerBreak(m)}{selectMatch(m)}
   </div>)}</section>}
  {remaining.length>0&&<details className="rounded-lg border p-3"><summary className="font-semibold cursor-pointer">Waiting matches · {remaining.length}</summary>{remaining.map(m=><div key={m.id} {...drag(m)} className="border-b py-2 text-sm"><p className="font-semibold">Round {m.round} · Match {m.order+1}</p><p>{label(m.teamA)} v {label(m.teamB)}</p><p className="text-muted-foreground">{m.ready?"Ready for allocation":m.canOverrideRecovery?"Player break":"Unavailable: "+label(m.unavailableIds)}</p>{playerBreak(m)}{selectMatch(m)}</div>)}</details>}
  {complete.length>0&&<section className="space-y-2"><h3 className="font-semibold">Completed results · {complete.length}</h3>{[...complete].sort((a,b)=>(b.finishedAt||0)-(a.finishedAt||0)).map(m=><article key={m.id} className="rounded-lg border border-green-500/40 bg-green-500/10 p-3 space-y-2">
    <div className="flex items-center justify-between gap-2"><p className="font-bold flex items-center gap-2"><CheckCircle className="w-4 h-4 text-green-700"/>Result saved — Court {m.completedCourt||'—'} · Round {m.round} · Match {m.order+1}</p>{isAdmin&&!state.knockoutState&&editing!==m.id&&<Button variant="outline" disabled={busy} onClick={()=>{setEditing(m.id);setDrafts(d=>({...d,[m.id]:{a:String(m.result.scoreA),b:String(m.result.scoreB),serving:m.result.servingSideAtHorn}}))}}>Edit Score</Button>}</div>
    {['A','B'].map(side=><div key={side} className="flex justify-between gap-3 items-center"><span className={m.result.winner===side?'font-bold':''}>{label(m['team'+side])}</span>{editing===m.id?<Input aria-label={'Corrected '+side+' score'} className="w-20 text-center" inputMode="numeric" maxLength={2} disabled={busy} value={drafts[m.id]?.[side.toLowerCase()]??''} onChange={e=>acceptScore(e.target.value)&&setDrafts(d=>({...d,[m.id]:{...d[m.id],[side.toLowerCase()]:e.target.value,serving:undefined}}))}/>:<strong className="text-lg tabular-nums">{m.result['score'+side]}</strong>}</div>)}
    {editing===m.id?tieControl(m,drafts[m.id]||{},busy):<TournivalTieDecision result={m.result}/>}
    {editing===m.id&&<div className="flex gap-2 justify-end"><Button variant="outline" disabled={busy} onClick={()=>setEditing(null)}>Cancel</Button><Button disabled={busy||!validateTournivalScore(drafts[m.id]?.a,drafts[m.id]?.b,format,drafts[m.id]?.serving).valid} onClick={()=>correct(m)}>Save Correction</Button></div>}
  </article>)}</section>}
  {matches.length>0&&complete.length===matches.length&&<p role="status" className="font-semibold text-primary">Qualification complete. Review standings, then create the mandatory knockout and final.</p>}
 </section>;
}
