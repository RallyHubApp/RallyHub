import {persistMatchCommand} from '@/lib/tournivalMatchCommand';
import TournivalRefereeScorer from '@/components/tournival/TournivalRefereeScorer';
import ParticipantContacts from '@/components/tournival/ParticipantContacts';
import SafetyHostPanel from '@/components/safety/SafetyHostPanel';
import TournivalKnockout from '@/components/tournival/TournivalKnockout';
import {reliableTournivalSave} from '@/lib/tournivalReliableSave';
import React,{useCallback,useEffect,useRef,useState} from 'react';
import {useParams} from 'react-router-dom';
import {base44} from '@/api/base44Client';
import {Button} from '@/components/ui/button';
import TournivalLiveScoring from '@/components/tournival/TournivalLiveScoring';
import TournivalTimingMonitor from '@/components/tournival/TournivalTimingMonitor';
import TournivalAnnouncements from '@/components/tournival/TournivalAnnouncements';
import BrandedHostFrame from '@/components/sporting/BrandedHostFrame';
import TournivalHall from '@/components/tournival/TournivalHall';
import TournivalPrintPack from '@/components/tournival/TournivalPrintPack';

/**
 * Delegated bearer link. Never asks a host to sign in as Super Admin.
 * Role is restricted by the backend: match scoring, court scheduling, timing
 * and in-app hall announcements, no payments, entity access or configuration.
 */
export default function PublicTournivalHost({rehearsalId=null}={}){
 const {token,view}=useParams(),[snapshot,setSnapshot]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[tab,setTab]=useState('scores');
 const snapshotRef=useRef(null),busyRef=useRef(false),readSequence=useRef(0);
 const invoke=useCallback(async(payload)=>{
  if(rehearsalId){if(!['get','knockout'].includes(payload.action))throw Error('This rehearsal supports medal scoring only');const res=await base44.functions.invoke('legacyTournamentManager',{...payload,action:payload.action==='get'?'rehearsal_preview':'rehearsal_referee',tournamentId:rehearsalId,view:'host'});if(res.data?.error)throw Error(res.data.error);return payload.action==='get'?{...res.data.preview,event:res.data.preview.tournament,hostName:'Rehearsal host'}:res.data;}
  const res=await base44.functions.invoke('tournivalHostAccess',{token,...payload});
  if(res.data?.error)throw Error(res.data.error);
  return res.data||{};
 },[token,rehearsalId]);
 const refresh=useCallback(async()=>{
  const sequence=++readSequence.current;
  const data=await invoke({action:'get'});
  if(sequence===readSequence.current&&Number(data.state?.revision||0)>=Number(snapshotRef.current?.state?.revision||0)){setSnapshot(data);snapshotRef.current=data;setError('');}
  return data;
 },[invoke]);
 useEffect(()=>{
  let active=true,timer;
  async function poll(){let delay=7000;try{if(!busyRef.current&&!document.hidden)await refresh();}catch(e){delay=30000;if(active)setError(e.message||'Host link unavailable');}finally{if(active)timer=setTimeout(poll,delay);}}
  poll();return()=>{active=false;clearTimeout(timer);};
 },[refresh]);
 const saveState=async(next,{correctionReason=''}={})=>{
  if(busyRef.current)throw Error('A host change is already saving; check confirmed state before retrying.');
  busyRef.current=true;setBusy(true);setError('');
  try{
   const current=snapshotRef.current?.state;
   if(!current)throw Error('Tournament state not loaded');
   if(Number(next.revision||0)!==Number(current.revision||0))throw Error('Scores changed on another host device. Review the refreshed scores before saving.');
   const operationId=crypto.randomUUID();
   await reliableTournivalSave(payload=>invoke(payload),{action:'save',expectedRevision:current.revision||0,operationId,
    stateJson:JSON.stringify(next),correctionReason});
   await refresh(); // reconcile true committed state after save
  }catch(e){
   await refresh().catch(()=>{});
   setError(e.message||'Host save not confirmed; check latest state before retrying.');
   throw e;
  }finally{busyRef.current=false;setBusy(false);}
 };
 const matchCommand=async command=>{if(rehearsalId){let record;await persistMatchCommand(command,{read:async()=>{const r=await base44.functions.invoke('legacyTournamentManager',{action:'rehearsal_load',tournamentId:rehearsalId});record=r.data?.record;if(!record)throw Error('Rehearsal unavailable');return JSON.parse(record.payload_json).state;},save:(next,rev,operationId)=>reliableTournivalSave(body=>base44.functions.invoke('legacyTournamentManager',body),{action:'rehearsal_save',tournamentId:rehearsalId,expectedRevision:record.revision,operationId,kind:'match:'+command.kind,payload:{...JSON.parse(record.payload_json),state:{...next,revision:rev+1,rehearsal:true,duprEnabled:false}}})});await refresh();return;}await persistMatchCommand(command,{read:async()=> (await refresh()).state,save:(next,expectedRevision,operationId)=>reliableTournivalSave(invoke,{action:'save',expectedRevision,operationId,stateJson:JSON.stringify(next)})});await refresh();};
 const state=snapshot?.state,playerMap=snapshot?.playerMap||{},event=snapshot?.event||{};
 const knockout=async(kind,matchId,details)=>{
 if(busyRef.current)throw Error('Save in progress');busyRef.current=true;setBusy(true);
 const operationId=crypto.randomUUID();
 try{
 for(let attempt=0;attempt<5;attempt++){
 const current=snapshotRef.current.state;
 try{await reliableTournivalSave(invoke,{action:'knockout',kind,matchId,...details,expectedRevision:current.revision||0,operationId});await refresh();return;}
 catch(e){const status=e.response?.status||e.status;const latest=await refresh();const m=latest.state.knockoutState?.bracket.find(x=>x.id===matchId);
 if(latest.state.lastOperationId===operationId||latest.state.refereeOperations?.includes(operationId))return;
 if(status!==409||!['claim','release','point','minus','undo','confirm'].includes(kind)||!m||m.result||(m.refereeScore?.revision||0)!==details.matchRevision||attempt===4)throw e;
 }
 }
 }finally{busyRef.current=false;setBusy(false);}
 };

 const [refereeId,setRefereeId]=useState(()=>new URLSearchParams(location.search).get('referee')||'');
 const effectiveRefereeId=refereeId||(rehearsalId&&view==='referee'?state?.knockoutState?.bracket.find(m=>m.stage==='Final')?.id:'');
 const refereeMatch=state?.knockoutState?.bracket.find(m=>m.id===effectiveRefereeId);
 if(effectiveRefereeId&&refereeMatch)return <TournivalRefereeScorer match={refereeMatch} busy={busy} error={error} onExit={()=>{if(rehearsalId&&view==='referee'){location.href='/tournival/rehearsal/'+rehearsalId+'/host';return;}setRefereeId('');setTab('knockout')}} defaultFormat={state.knockoutMatchFormat||state.matchFormat} onAction={(kind,side,matchFormat)=>knockout(kind,effectiveRefereeId,{side,matchFormat,matchRevision:refereeMatch.refereeScore?.revision||0})}/>;
 const views=rehearsalId?[['scores','Courts & Scores'],...(state?.knockoutState?[['knockout','Knockout']]:[])]:[
  ['scores','Courts & Scores'],...(state?.knockoutState?[['knockout','Knockout']]:[]),['timing','Schedule'],['announcements','Announcements'],
  ['hall','Hall View'],['print','Print Pack']
 ];
 return <BrandedHostFrame tenantId="6a9b7790bc4a8d299938bda9" clubName="Clare Pickleball" title="Christmas Tournival 🎄" subtitle={event.name||"Tournival"} hostName={snapshot?.hostName} activeTab={tab} onTab={setTab} hostTabs={views.map(([key,label])=>({key,label}))}>
  <div className="space-y-4">{rehearsalId&&<p className="bg-amber-100 text-amber-950 p-2 font-bold">REHEARSAL ONLY — sporting controls</p>}
   <div className="glass rounded-xl p-4">
    <h1 className="font-bold text-lg">{event.name||'Tournival — delegated host'}</h1>
    <p className="font-semibold">{snapshot?.hostName}</p><p className="text-xs">Limited host link: scores, court allocations, timing and hall announcements. No financial, DUPR or tournament configuration privileges.</p>
    <div className="flex gap-2 mt-2"><Button size="sm" variant="outline" onClick={()=>refresh().catch(e=>setError(e.message))} disabled={busy}>Refresh authoritative scores</Button>
     {!rehearsalId&&event.id&&<Button size="sm" variant="outline" onClick={async()=>{try{await navigator.clipboard.writeText(location.origin+"/tournival/player/event_"+event.id);setError("");}catch{setError("Unable to copy link");}}}>Copy My Tournival Link</Button>}<span className="text-xs">Revision {state?.revision||0}</span>
    </div>
   </div>
   {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
   {snapshot&&!rehearsalId&&<><Button onClick={()=>setTab('contacts')}>Participant Contacts</Button> <Button onClick={()=>setTab('safety')}>Health & Safety</Button>{tab==='contacts'&&<ParticipantContacts load={()=>invoke({action:'contacts'})}/ >}{tab==='safety'&&<SafetyHostPanel safetyContext={{source:'tournival',token}} sessionLabel={event.name} venueLabel={event.location}/>}</>}{!state?<p>{snapshot?'Sporting fixtures not yet released.':'Loading secure host control…'}</p>:<>
    {state.drawPreparedAt&&!state.actualStartedAt&&<p role="status" className="rounded-xl border bg-amber-100 text-amber-950 p-4 font-semibold">Waiting for the organiser to commence play</p>}

    {tab==='scores'&&<TournivalLiveScoring state={state} playerMap={playerMap} onMatchCommand={matchCommand} onSaveState={saveState} isAdmin={!busy&&!(state.drawPreparedAt&&!state.actualStartedAt)}/>}
    {tab==='knockout'&&<TournivalKnockout tournament={event} knockoutState={state.knockoutState} isAdmin={!busy&&state.status!=='Completed'} allowCorrections={false} onReferee={setRefereeId} matchFormat={state.knockoutMatchFormat||state.matchFormat} onStartMatch={(id,court)=>knockout('start',id,{court})} onSaveResult={(id,result)=>knockout('result',id,result)}/>}

    {tab==='timing'&&<TournivalTimingMonitor tournament={event} state={state} onSaveState={saveState} isAdmin={!busy&&!(state.drawPreparedAt&&!state.actualStartedAt)}/>}
    {tab==='announcements'&&<TournivalAnnouncements state={state} playerMap={playerMap} tournament={event} onSaveState={saveState} isAdmin={!busy&&!(state.drawPreparedAt&&!state.actualStartedAt)}/>}
    {tab==='hall'&&<TournivalHall state={state} tournament={event} playerMap={playerMap}/>}
    {tab==='print'&&<TournivalPrintPack state={state} tournament={event} playerMap={playerMap} currentRevision={state.revision}/>}
   </>}
  </div>
 </BrandedHostFrame>;
}
