import DelegatedHostHelp from '@/components/tournival/DelegatedHostHelp';
import {LivePrizeScreen,PrizeNotice} from '@/components/tournival/PrizeDrum';
import {publicPrizePresentation} from '@/lib/tournivalPrizeView';
import {persistMatchCommand} from '@/lib/tournivalMatchCommand';
import TournivalRefereeScorer from '@/components/tournival/TournivalRefereeScorer';
import ParticipantContacts from '@/components/tournival/ParticipantContacts';
import SafetyHostPanel from '@/components/safety/SafetyHostPanel';
import TournivalKnockout from '@/components/tournival/TournivalKnockout';
import {compassKnockoutComplete} from '@/lib/tournivalCompass';
import {rearrangeUnstartedKnockoutCourts} from '@/lib/tournivalKnockoutCourts';
import TournivalMatchHistory from '@/components/tournival/TournivalMatchHistory';
import {reliableTournivalSave} from '@/lib/tournivalReliableSave';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {useLocation,useParams} from 'react-router-dom';
import {base44} from '@/api/base44Client';
import {Button} from '@/components/ui/button';
import TournivalLiveScoring from '@/components/tournival/TournivalLiveScoring';
import TournivalTimingMonitor from '@/components/tournival/TournivalTimingMonitor';
import TournivalAnnouncements from '@/components/tournival/TournivalAnnouncements';
import TournivalRoundClock from '@/components/tournival/TournivalRoundClock';
import YellowTournivalRoundClock from '@/components/tournival/YellowTournivalRoundClock';
import {isYellowMatchday} from '@/lib/tournivalYellowMatchday';
import {tournivalHttpStatus,yellowRetryAt,yellowBusyError} from '@/lib/tournivalYellowRateLimit';
import {canRetryTournivalKnockoutResult} from '@/lib/tournivalKnockoutResultRetry';
import {timedWave} from '../../base44/shared/tournivalTimedWave.js';
import BrandedHostFrame from '@/components/sporting/BrandedHostFrame';
import TournivalHall from '@/components/tournival/TournivalHall';
import TournivalPrintPack from '@/components/tournival/TournivalPrintPack';

/**
 * Delegated bearer link. Never asks a host to sign in as Super Admin.
 * Role is restricted by the backend: match scoring, court scheduling, timing
 * and in-app hall announcements, no payments, entity access or configuration.
 */
export default function PublicTournivalHost({rehearsalId=null}={}){
 const {token,view}=useParams(),[snapshot,setSnapshot]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[manualTab,setManualTab]=useState(null);
 const route=useLocation();
 const returnParams=new URLSearchParams(route.search);
 const previewOnly=returnParams.get('preview')==='1';
 const accountLink=!rehearsalId&&!!token?.startsWith('event_');
 const [accessIssue,setAccessIssue]=useState(null);
 const continuation=new URLSearchParams();
 for(const key of ['referee','preview'])if(returnParams.has(key))continuation.set(key,returnParams.get(key));
 const loginUrl='/login?returnTo='+encodeURIComponent(route.pathname+(continuation.size?'?'+continuation.toString():''));
 const reportLoadError=useCallback(e=>{
  const http=Number(e?.response?.status||e?.status||String(e?.message||'').match(/status(?: code)? (401|403)\b/i)?.[1]);
  const issue=accountLink&&(http===401||http===403)?http:null;
  setAccessIssue(issue);
  setError(issue?'':e?.message||'Host link unavailable');
  return issue;
 },[accountLink]);
 const snapshotRef=useRef(null),busyRef=useRef(false),readSequence=useRef(0),rehearsalBackoff=useRef(0);
 const invoke=useCallback(async(payload)=>{
  if(previewOnly&&payload.action!=='get')throw Error('Host link preview is read-only');
  if(previewOnly&&!rehearsalId&&token?.startsWith('event_')){
   const response=await base44.functions.invoke('legacyTournamentManager',{action:'get_state',tournamentId:token.slice(6)});
   const data=response.data;
   if(!data?.success||!data.tournament)throw Error(data?.error||'Host preview unavailable');
   const {id,name,location,start_date,status,tournival_state}=data.tournament;
   const state=typeof tournival_state==='string'?JSON.parse(tournival_state):tournival_state;
   return {event:{id,name,location,start_date,status},state,hostName:'Organiser preview',playerMap:Object.fromEntries((data.players||[]).map(p=>[p.id,p.full_name]))};
  }
  if(rehearsalId&&payload.action==='contacts'){
   const res=await base44.functions.invoke('legacyTournamentManager',{action:'rehearsal_preview',tournamentId:rehearsalId,view:'contacts'});
   if(res.data?.error)throw Error(res.data.error);
   return res.data;
  }
  if(rehearsalId){
   if(Date.now()<rehearsalBackoff.current)throw yellowBusyError(rehearsalBackoff.current);
   if(!['get','knockout','save'].includes(payload.action))throw Error('Unsupported rehearsal host operation');
   try{
    const res=await base44.functions.invoke('legacyTournamentManager',{...payload,action:payload.action==='get'?'rehearsal_preview':payload.action==='save'?'rehearsal_host_save':'rehearsal_referee',tournamentId:rehearsalId,view:'host'});
    if(res.data?.error)throw Object.assign(Error(res.data.error),{status:res.status||res.data.status});
    return payload.action==='get'?{...res.data.preview,event:res.data.preview.tournament,hostName:'Rehearsal host'}:res.data;
   }catch(e){if(tournivalHttpStatus(e)===429){rehearsalBackoff.current=yellowRetryAt(e);throw yellowBusyError(rehearsalBackoff.current);}throw e;}
  }
  const res=await base44.functions.invoke('tournivalHostAccess',{token,...payload});
  if(res.data?.error)throw Error(res.data.error);
  return res.data||{};
 },[token,rehearsalId,previewOnly]);
 const applySnapshot=useCallback(data=>{
  const previous=snapshotRef.current;
  if(Number(data.state?.revision||0)>=Number(previous?.state?.revision||0)){
   snapshotRef.current=data;setSnapshot(data);setAccessIssue(null);setError('');return data;
  }
  return previous;
 },[]);
 const refresh=useCallback(async()=>{
  const sequence=++readSequence.current;
  const data=await invoke({action:'get'});
  return sequence===readSequence.current?applySnapshot(data):(snapshotRef.current||data);
 },[invoke,applySnapshot]);
 useEffect(()=>{
  let active=true,timer;
  const medalInPlay=()=>snapshotRef.current?.state?.knockoutState?.bracket?.some(m=>['Final','3rd'].includes(m.stage)&&m.actualMatchStartedAt&&!m.result);
  async function poll(){let failed=false;polling=true;try{if(!busyRef.current&&!document.hidden)await refresh();}catch(e){failed=true;if(active)reportLoadError(e);}finally{polling=false;if(active&&!previewOnly)timer=setTimeout(poll,failed?(rehearsalId&&rehearsalBackoff.current>Date.now()?Math.max(1000,rehearsalBackoff.current-Date.now())+1500:30000):medalInPlay()?3500:7000);}}
  const resumeYellow=()=>{
   if(!rehearsalId||!active||previewOnly||busyRef.current||document.hidden)return;
   // Refresh once when returning to a Yellow host screen, without waiting
   // another full cycle. Prevent double focus/online events from bursting.
   if(Date.now()-lastResume<900)return;
   lastResume=Date.now();clearTimeout(timer);
   if(!polling)void poll();
  };
  let polling=false,lastResume=0;
  if(rehearsalId){document.addEventListener('visibilitychange',resumeYellow);window.addEventListener('online',resumeYellow);}
  poll();return()=>{active=false;clearTimeout(timer);if(rehearsalId){document.removeEventListener('visibilitychange',resumeYellow);window.removeEventListener('online',resumeYellow);}};
 },[refresh,previewOnly,reportLoadError,rehearsalId]);
 const saveState=async(next,{correctionReason=''}={})=>{
  if(busyRef.current)throw Error('A host change is already saving; check confirmed state before retrying.');
  busyRef.current=true;setBusy(true);setError('');
  try{
   const current=snapshotRef.current?.state;
   if(!current)throw Error('Tournament state not loaded');
   if(Number(next.revision||0)!==Number(current.revision||0))throw Error('Scores changed on another host device. Review the refreshed scores before saving.');
   const operationId=crypto.randomUUID();
   const receipt=await reliableTournivalSave(payload=>invoke(payload),{action:'save',expectedRevision:current.revision||0,operationId,
    stateJson:JSON.stringify(next),correctionReason},{retryRateLimit:!rehearsalId});
   if(!isYellowMatchday(rehearsalId,current)){await refresh();return;}
   if(receipt?.duplicate){await refresh();return;}
   if(!receipt?.success||!Number.isInteger(receipt.revision))throw Error('Host save not confirmed; check the latest state before retrying.');
   if(!receipt.duplicate&&receipt.revision===Number(current.revision||0)+1){
    ++readSequence.current;
    applySnapshot({...snapshotRef.current,state:{...next,revision:receipt.revision,lastOperationId:operationId}});
   }
   void refresh().catch(()=>{}); // a follow-up read cannot invalidate the write receipt
  }catch(e){
   if(!rehearsalId||tournivalHttpStatus(e)!==429)await refresh().catch(()=>{});
   setError(e.message||'Host save not confirmed; check latest state before retrying.');
   throw e;
  }finally{busyRef.current=false;setBusy(false);}
 };
 const matchCommand=async command=>{
  const yellow=isYellowMatchday(rehearsalId,snapshotRef.current?.state);
  let cached=yellow?snapshotRef.current.state:null;
  try{
   await persistMatchCommand(command,{read:async()=>{if(cached){const state=cached;cached=null;return state;}return (await refresh()).state;},
    save:(next,expectedRevision,operationId)=>reliableTournivalSave(invoke,{action:'save',expectedRevision,operationId,stateJson:JSON.stringify(next)},{retryRateLimit:!yellow}),maxAttempts:yellow?3:5});
  }catch(e){if(yellow&&tournivalHttpStatus(e)===409)throw Error('Another host updated the courts. Your score is still here. Check the latest court result before retrying.');throw e;}
  if(yellow)void refresh().catch(()=>{});else await refresh();
 };
 const state=snapshot?.state,playerMap=snapshot?.playerMap||{},event=snapshot?.event||{};
 const MatchdayClock=isYellowMatchday(rehearsalId,state)?YellowTournivalRoundClock:TournivalRoundClock;
 // Follow the current scoring phase by default, including when a fresh poll brings
 // the organiser's locked draw. Keep a tab the host intentionally opened.
 const hasKnockout=Boolean(state?.knockoutState?.bracket?.length);
 const tab=manualTab||(hasKnockout?'knockout':'scores');
 const prizes=publicPrizePresentation(state?.spotPrize);
 const medalsComplete=(state?.knockoutState?.playoffFormat!=='compass'||compassKnockoutComplete(state.knockoutState))&&['Final','3rd'].every(stage=>state?.knockoutState?.bracket?.some(match=>match.stage===stage&&match.result));
 const prizePresentation=prizes.live&&medalsComplete&&['scores','knockout'].includes(tab);

 const setTab=key=>setManualTab(key==='knockout'||(key==='scores'&&!hasKnockout)?null:key);
 const knockout=async(kind,matchId,details)=>{
  if(busyRef.current)throw Error('Save already in progress');
  busyRef.current=true;setBusy(true);setError('');
  const operationId=crypto.randomUUID();
  const targetMatch=state=>state?.knockoutState?.bracket.find(m=>m.id===matchId);
  try{
   for(let attempt=0;attempt<5;attempt++){
    const current=snapshotRef.current.state;
    const previous=targetMatch(current);
    if(details.matchRevision!=null&&(previous?.refereeScore?.revision||0)!==details.matchRevision)throw Error('Referee score changed. Review the confirmed score before adding another point.');
    try{
     const committed=await reliableTournivalSave(invoke,{action:'knockout',kind,matchId,...details,expectedRevision:current.revision||0,operationId});
     if(committed.state){
      // A save receipt can race a public read; keep the newest confirmed state.
      ++readSequence.current;
      return targetMatch(applySnapshot({...snapshotRef.current,state:committed.state}).state);
     }
     return targetMatch((await refresh()).state);
    }catch(e){
     const status=e.response?.status||e.status;
     const latest=await refresh().catch(()=>null);
     const match=targetMatch(latest?.state);
     if(latest?.state?.lastOperationId===operationId||latest?.state?.refereeOperations?.includes(operationId))return match;
     const refereeRetry=!!match&&status===409&&['claim','release','point','minus','undo','confirm'].includes(kind)&&!match.result&&(match.refereeScore?.revision||0)===details.matchRevision;
     const otherCourtSaved=isYellowMatchday(rehearsalId,current)&&kind==='result'&&canRetryTournivalKnockoutResult(current,latest?.state,matchId,status);
     if(attempt===4||(!refereeRetry&&!otherCourtSaved)){
      if(isYellowMatchday(rehearsalId,current)&&kind==='result'&&Number(status)===409&&match?.result)e.message='This court already has a confirmed score. Check the recorded result.';
      if(match)e.authoritativeMatch=match;
      throw e;
     }
    }
   }
  }finally{busyRef.current=false;setBusy(false);}
 };

 const arrangeCourts=async(from,to)=>{
  const latest=snapshotRef.current?.state,current=latest?.knockoutState;
  if(previewOnly||!current||latest.status==='Completed'||latest.status==='Cancelled')throw Error('Court changes are not available.');
  if(Number(latest.revision||0)!==Number(state.revision||0))throw Error('Matches changed on another host device. Review before moving courts.');
  const bracket=rearrangeUnstartedKnockoutCourts(current.bracket,current.currentStage,Number(latest.numCourts),from,to);
  if(bracket===current.bracket)throw Error('Only unstarted matches on free courts can be moved.');
  await saveState({...latest,knockoutState:{...current,bracket}});
 };
 const [refereeId,setRefereeId]=useState(()=>new URLSearchParams(location.search).get('referee')||'');
 const effectiveRefereeId=previewOnly?'':refereeId||(rehearsalId&&view==='referee'?state?.knockoutState?.bracket.find(m=>m.stage==='Final')?.id:'');
 const refereeMatch=state?.knockoutState?.bracket.find(m=>m.id===effectiveRefereeId);
 const returnFromReferee=async()=>{
  // Reconcile before leaving: the other court can finish while this phone scores.
  await refresh();
  if(rehearsalId&&view==='referee'){location.href='/tournival/rehearsal/'+rehearsalId+'/host';return;}
  const currentUrl=new URL(location.href);
  if(currentUrl.searchParams.has('referee')){
   currentUrl.searchParams.delete('referee');
   window.history.replaceState(window.history.state,'',currentUrl);
  }
  setRefereeId('');setTab('knockout');
 };
 const helpMode=format=>String(format||'').startsWith('timed')?'timed':format==='first_11_by1'?'points':undefined;
 if(effectiveRefereeId&&refereeMatch)return <>{!accessIssue&&<DelegatedHostHelp mode={helpMode(state.knockoutMatchFormat||state.matchFormat)} rehearsal={!!rehearsalId} controls={{scorer:true}}/>}<TournivalRefereeScorer key={refereeMatch.id} match={refereeMatch} busy={busy} error={error} onExit={returnFromReferee} defaultFormat={state.knockoutMatchFormat||state.matchFormat} onAction={(kind,side,matchFormat,matchRevision)=>knockout(kind,effectiveRefereeId,{side:kind==='confirm'?undefined:side,servingSideAtHorn:kind==='confirm'?side:undefined,matchFormat,matchRevision})}/></>;
 const activeHelpFormat=hasKnockout?(state?.knockoutMatchFormat||state?.matchFormat):state?.matchFormat;
 const views=[
  ['match-history','Match History'],
  ['scores','Courts & Scores'],...(hasKnockout?[['knockout','Knockout']]:[]),['timing','Schedule'],['announcements','Announcements'],
  ['hall','Hall View'],['print','Print Pack']
 ];
 return <BrandedHostFrame tenantId="6a9b7790bc4a8d299938bda9" clubName="Clare Pickleball" title="Christmas Tournival 🎄" subtitle={event.name||"Tournival"} hostName={snapshot?.hostName} activeTab={tab} onTab={setTab} hostTabs={views.map(([key,label])=>({key,label}))}>
  <div className="space-y-4">{rehearsalId&&<p className="bg-amber-100 text-amber-950 p-2 font-bold">REHEARSAL ONLY — sporting controls</p>}
   {previewOnly&&<p role="status" className="rounded-lg border p-3 font-semibold">Host Link Preview · Read-only. No event changes can be made here.</p>}
   {snapshot&&!accessIssue&&!previewOnly&&<DelegatedHostHelp mode={helpMode(activeHelpFormat)} rehearsal={!!rehearsalId} controls={{sharedTimer:!!timedWave(state||{}),servingTie:helpMode(activeHelpFormat)==='timed',referee:hasKnockout&&(state?.knockoutMatchFormat||state?.matchFormat)==='first_11_by1',playerLink:!!(rehearsalId||event.id),refreshLabel:'Refresh authoritative scores'}}/>}
   {!prizePresentation&&<PrizeNotice draw={prizes} playerMap={playerMap}/>}
   <div className="glass rounded-xl p-4">
    <h1 className="font-bold text-lg">{event.name||'Tournival — delegated host'}</h1>
    <p className="font-semibold">{snapshot?.hostName}</p><p className="text-xs">Limited host link: scores, court allocations, timing and hall announcements. No financial, DUPR or tournament configuration privileges.</p>
    <div className="flex gap-2 mt-2"><Button size="sm" variant="outline" onClick={()=>refresh().catch(reportLoadError)} disabled={busy}>Refresh authoritative scores</Button>
     {(rehearsalId||event.id)&&<Button size="sm" variant="outline" onClick={async()=>{try{await navigator.clipboard.writeText(location.origin+(rehearsalId?"/tournival/rehearsal/"+rehearsalId+"/player-select":"/tournival/player/event_"+event.id));setError("");}catch{setError("Unable to copy link");}}}>Copy My Tournival Link</Button>}<span className="text-xs">Revision {state?.revision||0}</span>
    </div>
   </div>
   {accessIssue&&<section aria-label="Host link access" className="space-y-2 rounded-xl border p-4">
     <p role="alert" className="font-semibold">{accessIssue===401?'Sign in to open this host link':'This RallyHub account is not appointed for this event'}</p>
     <p className="text-sm">{accessIssue===401?'Use your own RallyHub account. We’ll take you back to this host link after sign-in.':'Ask the organiser to appoint your account under Manage Hosts, or sign in with the account they appointed.'}</p>
     <Button asChild><a href={loginUrl}>{accessIssue===401?'Sign in to RallyHub':'Sign in with the appointed account'}</a></Button>
   </section>}
   {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
   {snapshot&&!previewOnly&&<><Button onClick={()=>setTab('contacts')}>Participant Contacts</Button> <Button onClick={()=>setTab('safety')}>Health & Safety</Button>{tab==='contacts'&&<ParticipantContacts rehearsal={!!rehearsalId} load={()=>invoke({action:'contacts'})}/ >}{tab==='safety'&&<SafetyHostPanel safetyContext={rehearsalId?null:{source:'tournival',token}} rehearsal={!!rehearsalId} sessionLabel={event.name} venueLabel={event.location}/>}</>}{!state?(!accessIssue&&<p>{snapshot?'Sporting fixtures not yet released.':'Loading secure host control…'}</p>):<>
    {state.drawPreparedAt&&!state.actualStartedAt&&<p role="status" className="rounded-xl border bg-amber-100 text-amber-950 p-4 font-semibold">Waiting for the organiser to commence play</p>}

    {prizePresentation&&<LivePrizeScreen {...prizes} names={playerMap}/>}
    {!previewOnly&&<MatchdayClock state={state} onSaveState={saveState} visible={!prizePresentation&&['scores','knockout','timing'].includes(tab)}/>}
    {!prizePresentation&&tab==='scores'&&hasKnockout&&<div role="status" className="flex flex-wrap items-center gap-3 rounded-xl border p-3"><strong>Knockout matches are ready.</strong><Button size="sm" onClick={()=>setTab('knockout')}>Open knockout matches</Button></div>}
    {!prizePresentation&&tab==='scores'&&<TournivalLiveScoring groupStart={!(timedWave(state)?.started) && !!timedWave(state)} compact={!!state.actualStartedAt} state={state} playerMap={playerMap} onMatchCommand={matchCommand} onSaveState={saveState} isAdmin={!previewOnly&&!busy&&!(state.drawPreparedAt&&!state.actualStartedAt)}/>}
    {!prizePresentation&&tab==='knockout'&&<TournivalKnockout groupStart={!(timedWave(state)?.started) && !!timedWave(state)} tournament={event} knockoutState={state.knockoutState} recoveryState={state} isAdmin={!previewOnly&&!busy&&state.status!=='Completed'} allowCorrections={false} onArrangeCourts={arrangeCourts} onReferee={setRefereeId} matchFormat={state.knockoutMatchFormat||state.matchFormat} onStartMatch={(id,court)=>knockout('start',id,{court})} onSaveResult={(id,result)=>knockout('result',id,result)}/>}

    {tab==='match-history'&&<TournivalMatchHistory state={state} event={event} playerMap={playerMap}/>}
    {tab==='timing'&&<TournivalTimingMonitor tournament={event} rehearsal={!!rehearsalId} state={state} onSaveState={saveState} isAdmin={!previewOnly&&!busy&&!(state.drawPreparedAt&&!state.actualStartedAt)}/>}
    {tab==='announcements'&&<TournivalAnnouncements state={state} playerMap={playerMap} tournament={event} onSaveState={saveState} isAdmin={!previewOnly&&!busy&&!(state.drawPreparedAt&&!state.actualStartedAt)}/>}
    {tab==='hall'&&<TournivalHall state={state} tournament={event} playerMap={playerMap}/>}
    {tab==='print'&&<TournivalPrintPack state={state} tournament={event} playerMap={playerMap} currentRevision={state.revision}/>}
   </>}
  </div>
 </BrandedHostFrame>;
}
