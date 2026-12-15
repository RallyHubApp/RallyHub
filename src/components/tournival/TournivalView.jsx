import {attendanceReadiness} from '@/lib/tournivalAttendance.mjs';
import {eventDetailsPath,tournivalSetupEntry} from '@/lib/tournivalSetupHandoff.mjs';
import {operationalRequest} from '@/lib/tournivalOperationalAdapter.mjs';
import {nextPlayerStage} from '@/lib/tournivalPlayerProgress';
import TournivalKnockoutDraft from './TournivalKnockoutDraft';
import {buildKnockoutState,knockoutDraftErrors} from '@/lib/tournivalKnockoutDraft';
import {tournivalHostNames} from '@/lib/tournivalHostNames.mjs';
import TournivalDrawEditor from './TournivalDrawEditor';
import {isUnplayedPreparedDraw} from '../../../base44/shared/tournivalDraftEditing.mjs';
import {validateDraw} from '@/lib/tournivalDrawEditor';
import {persistMatchCommand} from '@/lib/tournivalMatchCommand';
import TournivalRosterManagement from './TournivalRosterManagement';
import TournivalHostManagement from './TournivalHostManagement';
import {copyTournivalHostLink,tournivalHostPath} from '@/lib/tournivalHostLinks.mjs';
import SafetyPrintableReport from '@/components/safety/SafetyPrintableReport';
import ParticipantContacts from './ParticipantContacts';
import {personDisplayName,displayNameMap} from '@/lib/personDisplayName.mjs';
import TournivalSpotPrize from './TournivalSpotPrize';
import {reliableTournivalSave} from '@/lib/tournivalReliableSave';
import {activeQualificationLeaderboard,reviewQualification,effectiveSeedOrder,resolveQualificationTies} from '@/lib/tournivalQualificationReview';
import { replaceRehearsalPlayer } from '@/lib/tournivalRosterRehearsal';
import SafetyHostPanel from '@/components/safety/SafetyHostPanel';
import React, { useState, useMemo, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { base44 } from '@/api/base44Client';
import { toast } from 'sonner';
import { Zap, Users, UserPlus, X, List, BarChart2, Trophy, ClipboardList, Link2, Check, FileSpreadsheet } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  generateGroupFixtures, generateQualificationFixtures,
  checkFairness,
  createKnockoutPairs,
  createKnockoutBracket,
} from '@/lib/tournivalEngine';
import TournivalSetup from './TournivalSetup';
import TournivalFixtures, { FairnessAlert } from './TournivalFixtures';
import TournivalScoring from './TournivalScoring';
import TournivalLeaderboard from './TournivalLeaderboard';
import TournivalCompletedReplay from './TournivalCompletedReplay';
import {advanceTournivalCompass,compassKnockoutComplete,isTournivalKnockoutStageMatch,tournivalCompassSetupError} from '@/lib/tournivalCompass';
import TournivalKnockout from './TournivalKnockout';
import {rearrangeUnstartedKnockoutCourts} from '@/lib/tournivalKnockoutCourts';
import TournivalMatchHistory from './TournivalMatchHistory';
import TournivalRehearsal from './TournivalRehearsal';
import TournivalPrintPack from './TournivalPrintPack';
import TournivalHall from './TournivalHall';
import TournivalLiveScoring from './TournivalLiveScoring';
import TournivalRegistrations from './TournivalRegistrations';
import TournivalAddPlayer from './TournivalAddPlayer';
import TournivalAudiencePanel from '@/components/communications/TournivalAudiencePanel.jsx';
import TournivalDuprReview from './TournivalDuprReview';
import TournivalAnnouncements from './TournivalAnnouncements';
import TournivalRoundClock from './TournivalRoundClock';
import {timedWave} from '../../../base44/shared/tournivalTimedWave.js';
import TournivalTimingMonitor from './TournivalTimingMonitor';
import TournivalHostJourney from './TournivalHostJourney';
import {tournivalHostJourney} from '@/lib/tournivalHostJourney.mjs';
import TournivalStatistics from './TournivalStatistics';
import { indexTournivalMatches, scheduleTournivalCourts } from '@/lib/tournivalScheduler';
import SpondXlsxImportModal from '@/components/spond/SpondXlsxImportModal';
import TournivalSpondImport from './TournivalSpondImport';
import {addSpondRehearsalRows} from '@/lib/tournivalSpondRehearsal.mjs';
import {seedOrderMatchesRoster,readTournamentSeedDraft,parseTournivalSetupState,hasRehearsalDraw,liveSeedSource,reconcileRehearsalSeeds,inheritRehearsalSeeds,orderRehearsalRows} from '@/lib/tournivalSeedHandoff.mjs';

const TABS = [
  { id: 'setup', label: 'Setup', icon: Zap },
  { id: 'fixtures', label: 'Draw & Courts', icon: List },
  { id: 'scores', label: 'Live Scoring', icon: ClipboardList },
  { id: 'standings', label: 'Standings', icon: BarChart2 },
  { id: 'knockout', label: 'Knockout', icon: Trophy },
  { id: 'rehearsal', label: 'Developer Testing', icon: Zap },
  { id: 'hall', label: 'Hall Display', icon: Trophy },
  { id: 'print', label: 'Print Packs', icon: List },
  { id: 'registrations', label: 'Check-in', icon: Users },
  { id: 'communications', label: 'Player Communications', icon: Users },
  { id: 'dupr', label: 'DUPR', icon: Trophy },
  { id: 'announcements', label: 'Announcements', icon: Zap },
  { id: 'timing', label: 'Schedule', icon: Zap },
  { id: 'statistics', label: 'Statistics', icon: BarChart2 },
  { id: 'match-history', label: 'Match History', icon: ClipboardList },
];

// ── Player Entry Panel ────────────────────────────────────────────────────────
function PlayerPanel({ players, tournament, isAdmin, onRemovePlayer, onImportXlsx }) {
  const [linkCopied, setLinkCopied] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [hostCopied, setHostCopied] = useState(false);
  const handleCopyLink = async () => {
    try {
      if (!isAdmin) throw new Error('Only organisers can issue registration links.');
      const response = await base44.functions.invoke('legacyTournamentManager', {
        tournamentId:tournament.id,action:'create_tournival_registration_link'
      });
      const data=response?.data||{};
      if(!data.success || !data.path)throw new Error(data.error||'Could not issue registration link.');
      await navigator.clipboard.writeText(`${window.location.origin}${data.path}`);
      setLinkCopied(true);
      toast.success('Secure Tournival registration link copied');
      setTimeout(()=>setLinkCopied(false),2000);
    }catch(e){toast.error(e?.message||'Unable to copy registration link');}
  };
  const handleCopyShare = () => {
    const url = `${window.location.origin}/tournival/live/${tournament.id}`;
    navigator.clipboard.writeText(url).then(() => {
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 2000);
    });
  };

  return (
    <div className="space-y-4">

      {/* Stats */}
      <div className="glass rounded-xl p-4">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-muted-foreground" />
            <span className="text-sm font-semibold text-foreground">Players ({players.length})</span>
          </div>
          <div className="flex gap-1.5">
            <Button variant="outline" size="sm" disabled={!isAdmin} className={cn('text-xs gap-1', linkCopied && 'text-primary border-primary/40')} onClick={handleCopyLink}>
              {linkCopied ? <><Check className="w-3 h-3" /> Copied!</> : <><Link2 className="w-3 h-3" /> Reg Link</>}
            </Button>
            <Button variant="outline" size="sm" className={cn('text-xs gap-1', shareCopied && 'text-accent border-accent/40')} onClick={handleCopyShare}>
              {shareCopied ? <><Check className="w-3 h-3" /> Copied!</> : <><Link2 className="w-3 h-3" /> Live View</>}
            </Button>

          </div>
        </div>

        {isAdmin && (
          <div className="flex gap-2 mb-2">
            <Button variant="outline" size="sm" className="text-xs gap-1 h-8" onClick={onImportXlsx}>
              <FileSpreadsheet className="w-3 h-3" /> Import XLSX
            </Button>
          </div>
        )}

        {isAdmin&&<TournivalAddPlayer tournament={tournament}/>}

        {players.length > 0 ? (
          <div className="space-y-1 max-h-72 overflow-auto">
            {players.map((p, i) => (
              <div key={p.id} className="flex items-center gap-2 p-1.5 rounded-lg hover:bg-secondary transition-colors">
                <span className="text-xs text-muted-foreground w-5 text-center shrink-0">{i + 1}</span>
                <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center text-[10px] font-bold text-primary shrink-0">
                  {(p.full_name || '?')[0]}
                </div>
                <span className="text-xs text-foreground flex-1 truncate">{personDisplayName(p.full_name)}</span>
                {isAdmin && (
                  <Button size="sm" variant="ghost"
                    className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0"
                    onClick={() => onRemovePlayer(p.id)}>
                    <X className="w-3 h-3" />
                  </Button>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground text-center py-4">No players yet</p>
        )}
      </div>
    </div>
  );
}

// ── Main Orchestrator ─────────────────────────────────────────────────────────
export default function TournivalView(props) {
  const [roster,setRoster]=useState(null);
  const [rehearsalRecord,setRehearsalRecord]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const load=async()=>{
    if(!props.isAdmin)return;
    setBusy(true);setError('');
    try {
      const response=await base44.functions.invoke('legacyTournamentManager',{action:'tournival_registrations',tournamentId:props.tournament.id});
      if(response?.data?.error || !Array.isArray(response?.data?.registrations)) throw Error(response?.data?.error || 'Roster unavailable');
      const persisted=await base44.functions.invoke('legacyTournamentManager',{action:'rehearsal_load',tournamentId:props.tournament.id});
      if(persisted.data?.error)throw Error(persisted.data.error);
      setRehearsalRecord(persisted.data.record||null);
      setRoster(response.data.registrations.filter(r=>['confirmed','pending_payment','waitlisted'].includes(r.status)).map(r=>({id:r.id,playerId:r.playerId,name:r.name,status:r.status,paymentStatus:r.paymentStatus,checkedIn:!!r.checkedIn})));
    } catch(e){setError(e.message);} finally{setBusy(false);}
  };
  if(roster) return <RosterRehearsal key={props.tournament.id} {...props} snapshot={roster} persistedRecord={rehearsalRecord} onExit={()=>setRoster(null)}/>;
  return <TournivalHostView {...props} onRehearse={load} rosterBusy={busy} rosterError={error}/>;
}
function RosterRehearsal({snapshot,persistedRecord,onExit,...props}){
  const saved=parseTournivalSetupState(props.tournament);
  const [seedSource]=useState(()=>liveSeedSource(saved,readTournamentSeedDraft(window.localStorage,props.tournament)));
  const [seedHandoffId]=useState(()=>crypto.randomUUID());
  const initialRows=()=>{
    const rank=new Map((saved?.seedOrder||[]).map((id,i)=>[id,i]));
    return snapshot.map(r=>({...r,checkedIn:r.checkedIn||(saved?.seedOrderConfirmed===true&&rank.has(r.playerId)&&r.status==='confirmed'&&['paid','not_required','simulated'].includes(r.paymentStatus))})).sort((a,b)=>(rank.get(a.playerId)??Infinity)-(rank.get(b.playerId)??Infinity));
  };
  const progressKey='rallyhub:progress:rehearsal:'+props.tournament.id;
  const [resume,setResume]=useState(()=>{try{return persistedRecord?JSON.parse(persistedRecord.payload_json):JSON.parse(sessionStorage.getItem(progressKey))}catch{return null}});
  const [rows,setRows]=useState(()=>{
    const initial=resume?.rows||initialRows();
    return hasRehearsalDraw(resume?.state)?initial:orderRehearsalRows(initial,seedSource);
  });
  const [started,setStarted]=useState(()=>{
    if(resume?.state)return true;
    const active=rows.filter(r=>r.playerId&&r.status==='confirmed'&&['paid','not_required','simulated'].includes(r.paymentStatus));
    return saved?.seedOrderConfirmed===true&&active.length>=4&&active.length===saved.seedOrder?.length&&active.every(r=>r.checkedIn&&saved.seedOrder.includes(r.playerId));
  });
  const [version,setVersion]=useState(0);
  const recordRef=useRef(persistedRecord);
  const writeRef=useRef(false);
  const [diagnosticError,setDiagnosticError]=useState('');
  const [rehearsalSaving,setRehearsalSaving]=useState(false);
  const [diagnostics,setDiagnostics]=useState(false);
  const [guide,setGuide]=useState(false);
  const [checks,setChecks]=useState(resume?.checks||{});
  const [notes,setNotes]=useState('');
  const observingMedals=resume?.state?.knockoutState?.currentStage==='Final'&&
    !!resume?.state?.knockoutState?.bracket?.some(match=>['Final','3rd'].includes(match.stage)&&!match.result);
  React.useEffect(()=>{
    if(!started)return;
    let alive=true,timer,running=false,delay=12000;
    const inMedals=()=>{try{
      const k=JSON.parse(recordRef.current?.payload_json||'{}').state?.knockoutState;
      return k?.currentStage==='Final'&&k.bracket.some(match=>['Final','3rd'].includes(match.stage)&&!match.result);
    }catch{return false}};
    if(inMedals())delay=4000;
    async function sync(){
      if(!alive||running)return;
      running=true;
      try{
        if(document.hidden||writeRef.current)return;
        const r=await base44.functions.invoke('legacyTournamentManager',{action:'rehearsal_load',tournamentId:props.tournament.id});
        const record=r.data?.record;
        if(!record||r.data?.error)throw Error('Rehearsal update unavailable');
        if(alive&&!writeRef.current&&record.revision>(recordRef.current?.revision||0)){
          const payload=JSON.parse(record.payload_json);
          recordRef.current=record;setRows(payload.rows);setResume(payload);sessionStorage.setItem(progressKey,JSON.stringify(payload));
        }
        delay=inMedals()?4000:12000;
      }catch{delay=Math.min(60000,Math.max(12000,delay*2))}
      finally{running=false;if(alive)timer=setTimeout(sync,delay+Math.random()*(delay===4000?550:2000))}
    }
    const resumeVisible=()=>{if(!document.hidden&&!running){clearTimeout(timer);sync()}};
    document.addEventListener('visibilitychange',resumeVisible);
    timer=setTimeout(sync,delay);
    return()=>{alive=false;clearTimeout(timer);document.removeEventListener('visibilitychange',resumeVisible)};
  },[started,props.tournament.id,observingMedals]);

  const steps=[
    ['setup','Confirm roster, seed order, four courts and match format'],
    ['draw_editor','Preview the qualification draw, swap, undo, restore, validate and save; verify publication locks it'],
    ['match_movement','Move whole unstarted matches by drag-and-drop or tap; verify no change to the draw'],
    ['attendance_readiness','Check in two players independently, test a late arrival and an explicit attendance override'],
    ['roster_substitution','Replace an eligible member without a redraw; confirm the saved player link and preserved results'],
    ['knockout_presets','Compare the three knockout presets and custom weights, then preview, swap, undo and lock'],
    ['rehearsal_isolation','Confirm host, player and hall controls while keeping payments, messages and results separate'],
    ['allocation','Check initial court calls, eligible players and available courts'],
    ['qualification','Start matches, reject invalid scores, save results and check replacement courts'],
    ['recovery','Refresh and reopen rehearsal; compare scores and revision'],
    ['standings','Validate all qualification results and independently compare rankings'],
    ['knockout','Confirm pairs, quarter-finals, semi-finals, final and bronze play-off'],
    ['podium','Check gold centre, silver left and bronze right'],
    ['hall','Compare spectator display against confirmed host state'],
    ['player','Check personalised player view on mobile and desktop'],
    ['print','Review A4 fixtures, standings, knockout results and medal winners'],
    ['timing','Confirm timestamps and exclusion of functional rehearsal durations'],
    ['concurrent','Four simultaneous court starts and score saves; confirm no lost scores or duplicate allocations'],
    ['quota','Simulate interrupted connection and quota cooldown; retain score drafts and reconcile confirmed results'],
    ['ties','Verify tied standings resolve automatically using seed order'],
    ['prizes','Draw prizes, recover interrupted draw, return all player views to medal-first results'],
    ['hosts','Check authorised host and referee links on separate devices; reject unauthorised access'],
    ['isolation','Confirm no live scores, payments, messages or DUPR changes']
  ];
  const recordCheck=async(id,status)=>{
    const next={...checks,[id]:{status,notes,at:new Date().toISOString()}};
    try{const current=recordRef.current?JSON.parse(recordRef.current.payload_json):{rows,state:resume?.state||null};await persist({...current,checks:next},'acceptance:'+id);setChecks(next);setNotes('')}catch(e){setDiagnosticError(e?.message||'Checkpoint save failed')}
  };
  const persist=async(payload,kind='state',correctionReason='')=>{
    payload={checks,...payload};
    if(writeRef.current)throw Error('Rehearsal save in progress');
    writeRef.current=true;setRehearsalSaving(true);setDiagnosticError('');
    try{
      const latest=await base44.functions.invoke('legacyTournamentManager',{action:'rehearsal_load',tournamentId:props.tournament.id});
      if(latest.data?.record){const current=JSON.parse(latest.data.record.payload_json);if(Number(current.state?.revision||0)>Number(payload.state?.revision||0))throw Error('Rehearsal changed; reopen before saving');if(kind==='state'&&current.rows)payload={...payload,rows:current.rows,checks:current.checks||payload.checks};recordRef.current=latest.data.record;}
      const response=await base44.functions.invoke('legacyTournamentManager',{action:'rehearsal_save',tournamentId:props.tournament.id,expectedRevision:recordRef.current?.revision||0,operationId:crypto.randomUUID(),kind,payload,correctionReason});
      if(response.data?.error||!response.data?.record)throw Error(response.data?.error||'Rehearsal save failed');
      recordRef.current=response.data.record;
      sessionStorage.setItem(progressKey,JSON.stringify(payload));
    }catch(e){setDiagnosticError(e.message);throw e;}finally{writeRef.current=false;setRehearsalSaving(false);}
  };
  const remove=async(exit)=>{
    if(writeRef.current||!window.confirm('Delete saved rehearsal and diagnostic history?'))return;
    writeRef.current=true;
    try{
      const response=await base44.functions.invoke('legacyTournamentManager',{action:'rehearsal_delete',tournamentId:props.tournament.id});
      if(response.data?.error||!response.data?.success)throw Error(response.data?.error||'Delete failed');
      recordRef.current=null;setResume(null);sessionStorage.removeItem(progressKey);
      if(exit){onExit();return;}
      setRows(initialRows());setStarted(false);setVersion(v=>v+1);setDiagnostics(false);setChecks({});
    }catch(e){setDiagnosticError(e.message);}finally{writeRef.current=false;setRehearsalSaving(false);}
  };

  const eligible=r=>r.status==='confirmed'&&['paid','not_required','simulated'].includes(r.paymentStatus);
  const selected=rows.filter(r=>eligible(r)&&r.checkedIn&&r.playerId);
  const players=(started?rows.filter(r=>resume?.state?.playerIds?.includes(r.playerId)||selected.includes(r)):selected).map(r=>({id:r.playerId,full_name:personDisplayName(r.name)}));
  const change=(id,patch)=>setRows(old=>old.map(r=>r.id===id?{...r,...patch}:r));
  const rosterSeedOrder=reconcileRehearsalSeeds(seedSource,rows.map(r=>r.playerId))?.seedOrder||saved?.seedOrder;
  return <div className="space-y-3">
    <section className="relative z-10 bg-amber-100 text-amber-950 border border-amber-500 rounded-lg p-3">
      <strong>REHEARSAL — NOT LIVE</strong><p>No live changes, messages, payments or player links. Ranked confirmed players are selected for simulated attendance.</p>
      {started&&<div className="flex flex-wrap gap-2 mt-2"><a className="underline" target="_blank" rel="noreferrer" href={'/tournival/rehearsal/'+props.tournament.id+'/hall'}>Open rehearsal spectator display</a><a className="underline" target="_blank" rel="noreferrer" href={'/tournival/rehearsal/'+props.tournament.id+'/host'}>Open rehearsal host link</a><select aria-label="Open rehearsal player preview" value="" onChange={e=>{if(e.target.value)window.open('/tournival/rehearsal/'+props.tournament.id+'/player/'+encodeURIComponent(e.target.value),'_blank','noopener,noreferrer')}}><option value="">Open rehearsal player link…</option>{players.map(p=><option key={p.id} value={p.id}>{personDisplayName(p.full_name)}</option>)}</select></div>}
      <details key={started?'running':'preparing'} open={!started||undefined} className="mt-2 rounded-lg border border-amber-400 px-3 py-2" data-testid="rehearsal-tools">
        <summary className="cursor-pointer text-sm font-semibold">Rehearsal tools</summary>
        <div className="flex flex-wrap gap-2 py-2">
      <Button variant="outline" onClick={()=>remove(false)}>Reset rehearsal</Button>{' '}
      <Button variant="outline" onClick={()=>remove(true)}>Delete rehearsal</Button>{' '}
      <Button variant="outline" onClick={()=>{setDiagnostics(v=>!v);setGuide(false)}}>{diagnostics?"Hide diagnostics":"Review diagnostics"}</Button>
      <Button variant="outline" onClick={()=>{setGuide(v=>!v);setDiagnostics(false)}}>{guide?"Collapse acceptance journey":"Expand acceptance journey · "+steps.filter(([id])=>checks[id]?.status==="pass").length+"/"+steps.length+" passed"}</Button>
          <Button size="sm" variant="outline" onClick={onExit}>Exit rehearsal</Button>
        </div>
      {started&&<details className="rounded-xl border p-4 space-y-3"><summary className="font-bold cursor-pointer">Specialist diagnostics and Gold Final test</summary><a className="underline" target="_blank" rel="noreferrer" href={'/tournival/rehearsal/'+props.tournament.id+'/hall?controller=1'}>Hall scenario controller</a><p>Normal rehearsal does not require these controls.</p><Button onClick={async()=>{if(!window.confirm('Prepare a simulated Gold Final at 0–0? This replaces the current rehearsal knockout bracket only.'))return;try{const r=await base44.functions.invoke('legacyTournamentManager',{action:'rehearsal_prepare_gold',tournamentId:props.tournament.id});if(!r.data?.success)throw Error(r.data?.error||'Preparation failed');const loaded=await base44.functions.invoke('legacyTournamentManager',{action:'rehearsal_load',tournamentId:props.tournament.id});if(!loaded.data?.record)throw Error('Prepared rehearsal could not be reloaded');recordRef.current=loaded.data.record;const payload=JSON.parse(loaded.data.record.payload_json);sessionStorage.setItem(progressKey,JSON.stringify(payload));setResume(payload);setVersion(v=>v+1);toast.success('Gold Final ready at 0–0')}catch(e){toast.error(e.message)}}}>Prepare Gold Final Test — 0–0</Button><p className="text-sm">Rehearsal only. Prepare the Gold Final above, then open these four views. Sign in on each device.</p><div className="grid sm:grid-cols-2 gap-2">{[['hall','Hall Display'],['host','Host View'],['referee','Referee Scoring']].map(([view,label])=><a key={view} className="border rounded-lg p-3 font-semibold" target="_blank" rel="noreferrer" href={'/tournival/rehearsal/'+props.tournament.id+'/'+view+'?acceptance=1'}>{label} ↗</a>)}<select className="border rounded-lg p-3" aria-label="Gold acceptance player link" value="" onChange={e=>{if(e.target.value)window.open('/tournival/rehearsal/'+props.tournament.id+'/player/'+encodeURIComponent(e.target.value)+'?acceptance=1','_blank','noopener,noreferrer')}}><option value="">Player Link — select player</option>{players.map(p=><option key={p.id} value={p.id}>{personDisplayName(p.full_name)}</option>)}</select></div></details>}
      </details>
      {guide&&<section className="bg-white text-slate-900 rounded-lg p-3 space-y-2"><h3 className="font-bold text-lg">Acceptance journey · {steps.filter(([id])=>checks[id]?.status==='pass').length}/{steps.length} passed</h3>
      {steps.map(([id,label],i)=><div key={id} className={"rounded border p-3 "+(checks[id]?.status==="pass"?"bg-green-100 border-green-400":checks[id]?.status==="fail"?"bg-red-100 border-red-400":"bg-white border-slate-200")}><p className="font-semibold">{i+1}. {label}</p><p className="text-sm font-bold">{checks[id]?.status==="pass"?"✓ PASSED":checks[id]?.status==="fail"?"✗ FAILED":"Not tested"} {checks[id]?.notes||""}</p><div className="flex gap-2"><Button size="sm" disabled={rehearsalSaving} onClick={()=>recordCheck(id,'pass')}>Pass</Button><Button size="sm" disabled={rehearsalSaving} variant="outline" onClick={()=>recordCheck(id,'fail')}>Fail</Button></div></div>)}
      <label className="block text-sm">Evidence / issue for next recorded check<textarea className="block w-full border rounded p-2" value={notes} onChange={e=>setNotes(e.target.value)}/></label><Button onClick={()=>setGuide(false)}>Collapse acceptance journey</Button></section>}{' '}
      {rehearsalSaving&&<p role="status">Saving rehearsal…</p>}{diagnosticError&&<p role="alert" className="bg-red-100 text-red-900 p-3 font-semibold">{diagnosticError}</p>}
      {diagnostics&&<section className="bg-white rounded p-3"><h3 className="font-bold">Rehearsal diagnostics · revision {recordRef.current?.revision||0}</h3><pre className="max-h-64 overflow-auto text-xs">{JSON.stringify(JSON.parse(recordRef.current?.history_json||'[]').map(({sequence,kind,at,payload})=>({sequence,kind,at,revision:payload.state?.revision,completed:payload.state?.completed??payload.state?.matches?.filter(m=>m.status==='completed').length,active:payload.state?.matches?.filter(m=>m.status==='playing').map(m=>({id:m.id,court:m.court}))})),null,2)}</pre><Button onClick={()=>setDiagnostics(false)}>Collapse diagnostics</Button></section>}
    </section>
    {!started&&<section className="space-y-2 border rounded-lg p-3">
      <h3 className="font-bold">Roster check-in · {selected.length} ready</h3>
      <details className="rounded-lg border p-3"><summary className="cursor-pointer font-semibold">People &amp; Access</summary><div className="pt-2"><TournivalSpondImport tournament={props.tournament} rehearsal onRehearsalImport={async imported=>{
        const next=addSpondRehearsalRows(rows,imported,Number(props.tournament.max_players||32));
        await persist({rows:next,state:null},'roster');
        setRows(next);
      }}/></div></details>
      <Button variant="outline" onClick={()=>setRows(old=>old.map(r=>eligible(r)?{...r,checkedIn:true}:r))}>Check in all eligible players</Button>
      {rows.map(r=><div key={r.id} className="flex flex-wrap gap-2 items-center border-b py-2"><span className="flex-1">{rosterSeedOrder?.includes(r.playerId)?(rosterSeedOrder.indexOf(r.playerId)+1)+". ":""}{r.name} · {r.status} · {r.paymentStatus}</span>
        {eligible(r)&&<Button size="sm" onClick={()=>change(r.id,{checkedIn:!r.checkedIn})}>{r.checkedIn?'Undo check-in':'Check in'}</Button>}
        {r.status==='pending_payment'&&r.playerId&&<Button size="sm" onClick={()=>change(r.id,{status:'confirmed',paymentStatus:'simulated',checkedIn:true})}>Include in rehearsal</Button>}
        {r.status==='waitlisted'&&<Button size="sm" disabled={rows.filter(x=>['confirmed','pending_payment'].includes(x.status)).length>=(props.tournament.max_players||24)} onClick={()=>change(r.id,{status:'confirmed',paymentStatus:'simulated',checkedIn:true})}>Simulate replacement</Button>}
        {r.status!=='withdrawn'&&<Button size="sm" variant="outline" onClick={()=>change(r.id,{status:'withdrawn',checkedIn:false})}>Withdraw</Button>}
      </div>)}
      <Button disabled={players.length<4||new Set(players.map(p=>p.id)).size!==players.length} onClick={async()=>{try{await persist({rows,state:null},'roster');setStarted(true)}catch{}}}>Open rehearsal host controls</Button>
    </section>}
    {started&&<TournivalHostView key={version} {...props} tournament={{...props.tournament,id:'REHEARSAL-LOCAL',rehearsalEventId:props.tournament.id,status:'Draft',tournival_state:props.tournament.tournival_state,kotc_state:props.tournament.kotc_state}} players={players} rehearsalRoster={rows} rehearsal liveRehearsalSeedSource={seedSource} seedHandoffId={seedHandoffId} onRehearsalReplace={async(outgoing,incoming)=>{const r=await base44.functions.invoke('legacyTournamentManager',operationalRequest({rehearsalEventId:props.tournament.id},{action:'tournival_roster_replace',outgoing,incoming,expectedRevision:recordRef.current?.revision}));if(!r.data?.success)throw Error(r.data?.error||'Replacement failed');const loaded=await base44.functions.invoke('legacyTournamentManager',{action:'rehearsal_load',tournamentId:props.tournament.id});if(!loaded.data?.record)throw Error('Replacement saved; refresh rehearsal');const record=loaded.data.record,payload=JSON.parse(record.payload_json);recordRef.current=record;setRows(payload.rows);setResume(payload);sessionStorage.setItem(progressKey,JSON.stringify(payload));}} resumeState={resume?.state||null} onRehearsalProgress={(state,options)=>persist({rows,state},'state',options?.correctionReason)}/>}
  </div>;
}
function TournivalHostView({ tournament, players, allPlayers, queryClient, isAdmin, rehearsal=false,rehearsalRoster=[],onRehearse,rosterBusy,rosterError,resumeState,onRehearsalProgress,onRehearsalReplace,liveRehearsalSeedSource,seedHandoffId }) {
  const [savedReplacementNames,setSavedReplacementNames]=useState({});
  const [localState,setLocalState]=useState(()=>rehearsal&&resumeState?inheritRehearsalSeeds(resumeState,liveRehearsalSeedSource,players.map(p=>p.id)):null);
  React.useEffect(()=>{if(rehearsal&&resumeState)setLocalState(old=>(resumeState.revision||0)>(old?.revision||0)?resumeState:old)},[rehearsal,resumeState]);
  const [outgoing,setOutgoing]=useState('');
  const [incoming,setIncoming]=useState('');
  const [replacementError,setReplacementError]=useState('');
  const [activeTab, setActiveTab] = useState('setup');
  const prizeOrigin=useRef('knockout');
  const courtControl = useRef(null);
  const [courtFocusRequest,setCourtFocusRequest]=useState(0);
  React.useEffect(()=>{
    if(activeTab!=='scores'||!courtFocusRequest||!courtControl.current)return;
    const target=courtControl.current;
    target.focus({preventScroll:true});
    target.scrollIntoView({block:'start'});
  },[activeTab,courtFocusRequest]);
  const [xlsxOpen, setXlsxOpen] = useState(false);
  const [utility, setUtility] = useState('');
  const [incidentReports,setIncidentReports]=useState([]),[incidentSelected,setIncidentSelected]=useState(null),[incidentError,setIncidentError]=useState('');

  // Parse state from tournament
  const liveState=useMemo(()=>parseTournivalSetupState(tournament),[tournament.kotc_state,tournament.tournival_state,tournament.format]);

  const rehearsalInitial = useMemo(()=>{
    if(!rehearsal)return null;
    let settings={};try{settings=JSON.parse(localStorage.getItem('rallyhub:setup:rehearsal:'+tournament.rehearsalEventId))||{}}catch{}
    const source={...liveState,...settings};
    const ids=players.map(p=>p.id);
    const seed=reconcileRehearsalSeeds(liveRehearsalSeedSource,ids)??reconcileRehearsalSeeds({ids:source.seedOrder,confirmed:source.seedOrderConfirmed},ids)??{seedOrder:ids,seedOrderConfirmed:false};
    return {...seed,seedOrderLocked:false,playerIds:ids,numCourts:source.numCourts,numRounds:source.qualificationGames||source.numRounds,qualificationGames:source.qualificationGames||source.numRounds,matchFormat:source.matchFormat,knockoutPairs:source.knockoutPairs,playoffFormat:source.playoffFormat,venueMinutes:source.venueMinutes,matchMinutes:source.matchMinutes,changeoverMinutes:source.changeoverMinutes,duprEnabled:false,rounds:[],results:{},currentRound:0,rehearsal:true};
  },[rehearsal,liveState,players,tournament.rehearsalEventId,liveRehearsalSeedSource]);
  const state = rehearsal ? (localState??rehearsalInitial) : liveState;
  const duprDisabled = rehearsal;
  const hasFixtures = !!state?.rounds?.length;
  const isStarted = hasFixtures;
  const hasScores = !!state && Object.values(state.results || {}).some(round => Object.keys(round || {}).length > 0);
  const seedOrderLocked = state?.seedOrderLocked === false ? false : (!!state?.seedOrderLocked || hasFixtures || hasScores);
  const groupStageComplete = hasFixtures && state.currentRound > (state.rounds?.length || 0);
  const hasKnockout = state?.knockoutState;

  const activeQualificationCount=(state?.playerIds||[]).filter(id=>!(state?.withdrawnPlayerIds||[]).includes(id)).length;
  const canPreviewKnockout=activeQualificationCount>=16&&Number(state?.knockoutPairs||8)===8;
  const autoKnockoutDraft=!!(isAdmin&&state?.actualStartedAt&&!hasKnockout&&groupStageComplete&&canPreviewKnockout&&state.status!=='Cancelled');

  // A new score or prize revision is not a change of match-day phase.
  const defaultSportTab=!hasFixtures?'setup':hasKnockout||autoKnockoutDraft?'knockout':groupStageComplete?'standings':
    state?.drawPreparedAt&&!state?.actualStartedAt?'fixtures':'scores';
  const setupEntry=(!rehearsal&&isAdmin)?tournivalSetupEntry(window.location.search,{
    ...(state||{}),status:state?.status||tournament.status}):{step:null,backToEvents:false};
  const resumedSetupStep=useRef(false);
  React.useEffect(() => {
    if(setupEntry.step&&!resumedSetupStep.current){
      resumedSetupStep.current=true;
      setActiveTab(setupEntry.step);
      return;
    }
    setActiveTab(current=>current==='spotprize'?current:defaultSportTab);
  }, [defaultSportTab,setupEntry.step]);

  const playerMap = tournivalHostNames({state,players,directory:allPlayers||[],
    official:rehearsal?[]:(tournament.tournivalDisplayPlayers||[]),
    recent:Object.values(savedReplacementNames[tournament.id]||{}),rehearsalRoster});

  const savingRef=useRef(false);
  const revisionRef=useRef(0);
  revisionRef.current=Number(state?.revision||0);
  const watchQualification=!!(!rehearsal&&isAdmin&&state?.actualStartedAt&&hasFixtures&&!groupStageComplete&&!hasKnockout&&!['Completed','Cancelled'].includes(state.status));
  React.useEffect(()=>{
    if(!watchQualification)return;
    let stopped=false,timer,failures=0;
    async function check(){
      if(stopped)return;
      try{
        if(!document.hidden&&!savingRef.current){
          const res=await base44.functions.invoke('legacyTournamentManager',{action:'get_state',tournamentId:tournament.id,sportingOnly:true,clientRevision:revisionRef.current});
          if(!res.data?.success)throw Error('Sporting state unavailable');
          const incoming=res.data.state;
          if(stopped||!incoming||savingRef.current||Number(incoming.revision)<=revisionRef.current)return;
          queryClient.setQueryData(['tournament',tournament.id],old=>{
            if(!old||Number(parseTournivalSetupState(old)?.revision||0)>=Number(incoming.revision))return old;
            return {...old,tournival_state:JSON.stringify(incoming)};
          });
        }
        failures=0;
      }catch{failures=Math.min(3,failures+1);}
      finally{if(!stopped)timer=setTimeout(check,(failures?Math.min(90000,15000*2**failures):12000)+Math.floor(Math.random()*2500));}
    }
    timer=setTimeout(check,12000);
    return ()=>{stopped=true;clearTimeout(timer);};
  },[watchQualification,tournament.id,queryClient]);
  const saveState = async (newState, {correctionReason='',replacementPlayer} = {}) => {
    const currentPlayerStage=(rehearsal?state?.playerPublicationStage:tournament.tournival_player_stage)||'registration';
    const nextStage=nextPlayerStage(currentPlayerStage,state,newState);
    if(duprDisabled)newState={...newState,duprEnabled:false};
    if(rehearsal&&nextStage)newState={...newState,playerPublicationStage:nextStage};
    if(rehearsal){
      if(!newState.rounds?.length){
        const {numCourts,numRounds,qualificationGames,matchFormat,knockoutPairs,playoffFormat,venueMinutes,matchMinutes,changeoverMinutes,seedOrder,seedOrderConfirmed}=newState;
        localStorage.setItem('rallyhub:setup:rehearsal:'+tournament.rehearsalEventId,JSON.stringify({numCourts,numRounds,qualificationGames,matchFormat,knockoutPairs,playoffFormat,venueMinutes,matchMinutes,changeoverMinutes,seedOrder,seedOrderConfirmed}));
      }
      const next={...newState,...(correctionReason?{scoreCorrections:[...(state?.scoreCorrections||[]),{reason:correctionReason,at:new Date().toISOString()}]}:{}),rehearsal:true,duprEnabled:false,revision:(state?.revision||0)+1};await onRehearsalProgress?.(next,{correctionReason});setLocalState(next);return;}
    const hasGeneratedFixtures = !!newState.rounds?.length;
    const tournamentStatus = newState.status === 'Completed'
      ? 'Completed'
      : hasGeneratedFixtures
        ? 'In Progress'
        : tournament.status;
    if(savingRef.current)throw Error('A save is already in progress.');
    savingRef.current=true;
    try {
    const response = await reliableTournivalSave(payload=>base44.functions.invoke('legacyTournamentManager',payload), {
      tournamentId: tournament.id, action: 'update_tournival',
      expectedRevision: state?.revision ?? 0, operationId: crypto.randomUUID(),
      correctionReason, tournival_state: JSON.stringify(newState), status: tournamentStatus,
    });
    if (response?.data?.error) throw new Error(response.data.error);
    if(replacementPlayer?.id&&replacementPlayer?.full_name&&newState.playerIds?.includes(replacementPlayer.id)){
      const {id,full_name}=replacementPlayer;
      setSavedReplacementNames(previous=>({...previous,[tournament.id]:{...previous[tournament.id],[id]:{id,full_name}}}));
    }
    if(nextStage){
      void base44.functions.invoke('legacyTournamentManager',{action:'set_tournival_player_publishing',tournamentId:tournament.id,stage:nextStage,stageOnly:true,confirmPublication:true}).then(async publication=>{
        if(!publication?.data?.success)throw Error('Player link update failed');
        await queryClient.invalidateQueries({queryKey:['tournament',tournament.id]});
      }).catch(()=>toast.info('Tournament saved. Use Next host action to update player links.'));
    }
    if(response?.data?.resultsNoticePending){
      const centre={action:{label:'Communications Centre',onClick:()=>{setActiveTab('communications');setUtility('')}}};
      const review=()=>toast.info('Results saved. Email status could not be verified.',centre);
      void base44.functions.invoke('legacyTournamentManager',{action:'tournival_results_notice',tournamentId:tournament.id,resultsRevision:response.data.revision}).then(r=>{
        const c=r?.data?.counts;
        if(!r?.data?.success||!c){review();return;}
        const details=[
          [c.accepted,'accepted by sender'],[c.alreadyAccepted,'already accepted'],
          [c.queued,'queued, not sent'],[c.review,'need review'],[c.notQueued,'not queued'],
          [c.failed,'rejected by sender'],[c.missingEmail,'missing email'],
          [c.ineligible,'not eligible'],[c.suppressed,'suppressed']
        ].filter(([n])=>n>0).map(([n,label])=>n+' '+label).join(', ');
        if(details)toast.info('Results saved. Email: '+details+'.',centre);
      }).catch(review);
    }
    await queryClient.invalidateQueries({ queryKey: ['tournament', tournament.id] });
    // The sporting-state save has finished. DUPR UAT is optional, asynchronous and
    // must never hold up results, the final standings or player links.
    if(isAdmin && newState.status==='Completed' && state?.status!=='Completed'
       && newState.duprEnabled===true && newState.rehearsal!==true){
      void base44.functions.invoke('duprIntegration',{
        action:'submit_tournival_uat',tournamentId:tournament.id,
        confirmUatTest:true,scoringType:'SIDEOUT'
      }).then(response=>{
        if(response?.data?.acknowledged)toast.success('Tournival results acknowledged by DUPR UAT');
        else toast.info('Tournival saved; DUPR UAT submission requires review in the DUPR tab');
      }).catch(()=>toast.info('Tournival saved; DUPR UAT reporting can be reviewed separately'));
    }
    } catch(e){await queryClient.invalidateQueries({queryKey:['tournament',tournament.id]});throw e;} finally{savingRef.current=false;}
  };

  const matchCommand=async command=>{
    if(rehearsal){
      const tournamentId=tournament.rehearsalEventId;
      const load=async()=>{const r=await base44.functions.invoke('legacyTournamentManager',{action:'rehearsal_load',tournamentId});if(!r.data?.record)throw Error('Rehearsal record unavailable');return r.data.record;};
      let record;
      await persistMatchCommand(command,{read:async()=>{record=await load();return JSON.parse(record.payload_json).state;},save:async(next,expectedRevision,operationId)=>{const payload=JSON.parse(record.payload_json);return reliableTournivalSave(body=>base44.functions.invoke('legacyTournamentManager',body),{action:'rehearsal_save',tournamentId,expectedRevision:record.revision,operationId,kind:'match:'+command.kind,payload:{...payload,state:{...next,revision:expectedRevision+1,rehearsal:true,duprEnabled:false}}});}});
      const latest=await load();setLocalState(prev=>Number(prev?.revision||0)>Number(JSON.parse(latest.payload_json).state.revision||0)?prev:JSON.parse(latest.payload_json).state);return;
    }
    await persistMatchCommand(command,{read:async()=>{const r=await base44.functions.invoke('legacyTournamentManager',{action:'get_state',tournamentId:tournament.id});if(!r.data?.success)throw Error('Cannot read confirmed state');return JSON.parse(r.data.tournament.tournival_state);},save:(next,expectedRevision,operationId)=>reliableTournivalSave(payload=>base44.functions.invoke('legacyTournamentManager',payload),{action:'update_tournival',tournamentId:tournament.id,expectedRevision,operationId,tournival_state:JSON.stringify(next),status:'In Progress'})});
    await queryClient.invalidateQueries({queryKey:['tournament',tournament.id]});
  };

  // ── Handlers ──────────────────────────────────────────────────────────────

  const handleStart = async ({ numCourts, numRounds, matchFormat, duprEnabled, knockoutPairs, playoffFormat, seedOrder, venueMinutes, matchMinutes, changeoverMinutes }) => {
    if (/doora[\s-]*barefield/i.test(tournament.location||'') && numCourts>4) throw Error('St Joseph’s Doora-Barefield has four courts maximum');
    const playerIds = seedOrder?.length ? seedOrder : players.map(p => p.id);
    const compassError=tournivalCompassSetupError({playoffFormat,numCourts,knockoutPairs,players:playerIds.length});
    if(compassError)throw Error(compassError);
    const rounds = generateQualificationFixtures(playerIds, numCourts, numRounds);
    const newState = {
      playerIds,
      seedOrder: playerIds,
      seedOrderConfirmed: true,
      seedOrderLocked: true,
      numCourts,
      numRounds: rounds.length,
      qualificationGames: numRounds,
      matchFormat,
      duprEnabled:duprEnabled===true,
      knockoutPairs,
      ...(playoffFormat==='compass'?{playoffFormat}:{}),
      venueMinutes, matchMinutes, changeoverMinutes,
      rounds,
      drawPreparedAt:new Date().toISOString(),
      matches: scheduleTournivalCourts(indexTournivalMatches(rounds),{courts:numCourts}).matches,
      results: {},
      currentRound: 1,
      status: 'In Progress',
    };
    await saveState(newState);
    toast.success('Fixtures generated! 🎾');
    setActiveTab('fixtures');
  };

  const handleReshuffle = async () => {
    if (!state) return;
    const seedOrder = state.seedOrder || state.playerIds;
    const rounds = state.qualificationGames ? generateQualificationFixtures(seedOrder,state.numCourts,state.qualificationGames) : generateGroupFixtures(seedOrder,state.numCourts,state.numRounds);
    await saveState({ ...state, playerIds: seedOrder, rounds, matches:indexTournivalMatches(rounds), results: {}, currentRound: 1, seedOrderLocked: true });
    toast.success('Fixtures reshuffled!');
  };

  const handleSaveResult = async (courtNumber, result) => {
    const newResults = {
      ...state.results,
      [state.currentRound]: {
        ...(state.results[state.currentRound] || {}),
        [courtNumber]: result,
      },
    };
    const old=state.results?.[state.currentRound]?.[courtNumber];
    const changed=old&&JSON.stringify(old)!==JSON.stringify(result);
    const correctionReason=changed?window.prompt('Reason for correcting the confirmed score (required):'):'';
    if(changed&&(!correctionReason||correctionReason.trim().length<6))throw Error('Score correction cancelled; a reason is required.');
    await saveState({ ...state, results: newResults },{correctionReason:correctionReason||''});
  };

  const handleCompleteRound = async () => {
    const nextRound = state.currentRound + 1;
    const isGroupComplete = nextRound > state.rounds.length;
    await saveState({
      ...state,
      currentRound: nextRound,
      status: isGroupComplete ? 'Group Complete' : 'In Progress',
    });
    if (isGroupComplete) {
      toast.success('Group stage complete! Create cup matches.');
      setActiveTab('standings');
    } else {
      toast.success(`Round ${nextRound} starting!`);
    }
  };

  const [knockoutDraft,setKnockoutDraft]=useState(null);
  const draftStorageKey='rallyhub:quarter-final-draft:'+(rehearsal?'yellow:'+tournament.rehearsalEventId:'live:'+tournament.id);
  const qualificationStamp=()=>JSON.stringify([state.playerIds,state.seedOrder,state.rounds,state.results,
    state.matches?.map(m=>[m.id,m.teamA,m.teamB,m.status,m.result]),state.currentRound,state.knockoutPairs,state.playoffFormat,state.withdrawnPlayerIds,state.matchFormat,state.qualificationGames]);
  const autoDraftStamp=autoKnockoutDraft?qualificationStamp():null;
  React.useEffect(()=>{
    if(!autoDraftStamp)return;
    const review=reviewQualification(state,playerMap);
    if(review.errors.length||review.ranked.slice(0,review.limit).length!==16)return;
    const seeds=effectiveSeedOrder(state);
    const mode=state.playoffFormat==='compass'&&seeds.length!==24?'seed-and-standings':'original-seeds-only';
    let saved;
    try{saved=JSON.parse(sessionStorage.getItem(draftStorageKey)||'null');}catch{}
    const restored=saved?.qualificationStamp===autoDraftStamp&&saved?.editorDraft?.byMode?.[saved.editorDraft.mode]?.current?saved.editorDraft:undefined;
    setKnockoutDraft(previous=>previous?.qualificationStamp===autoDraftStamp?previous:{
      ranked:resolveQualificationTies(review).ranked,overrides:[],seeds,qualificationStamp:autoDraftStamp,
      proposalMode:mode,playoffFormat:state.playoffFormat,numCourts:state.numCourts,editorDraft:restored
    });
  },[autoDraftStamp,draftStorageKey]);
  const updateKnockoutDraft=editorDraft=>{
    if(!knockoutDraft)return;
    try{sessionStorage.setItem(draftStorageKey,JSON.stringify({qualificationStamp:knockoutDraft.qualificationStamp,editorDraft}));}catch{}
    setKnockoutDraft(previous=>previous?{...previous,editorDraft}:previous);
  };
  const handleCreateKnockout = async (preferences={}) => {
    if(state.knockoutState)return;
    const review=reviewQualification(state,playerMap);
    if(review.errors.length){toast.error(review.errors.join("; "));return;}
    const resolved=resolveQualificationTies(review,preferences);
    const qualified=resolved.ranked.slice(0,review.limit);
    const seeds=effectiveSeedOrder(state);
    if(canPreviewKnockout&&qualified.length===16){
      const stamp=qualificationStamp();
      setKnockoutDraft(previous=>previous?.qualificationStamp===stamp&&JSON.stringify(previous.overrides)===JSON.stringify(resolved.overrides)
        ?previous:{ranked:resolved.ranked,overrides:resolved.overrides,seeds,qualificationStamp:stamp,proposalMode:state.playoffFormat==='compass'&&seeds.length!==24?'seed-and-standings':'original-seeds-only',playoffFormat:state.playoffFormat,numCourts:state.numCourts});
      if(autoKnockoutDraft)setActiveTab('knockout');
      return;
    }
    await commitKnockout(createKnockoutPairs(qualified,seeds),resolved.overrides);
  };

  const commitKnockout = async (pairs,overrides,placement) => {
    const knockoutState=buildKnockoutState(pairs,overrides,placement,state.playoffFormat);
    await saveState({ ...state, knockoutState });
    try{sessionStorage.removeItem(draftStorageKey);}catch{}
    setKnockoutDraft(null);
    toast.success(state.playoffFormat==='compass'?'Compass quarter-finals ready!':'Cup matches created!');
    setActiveTab('knockout');
  };

  const handleArrangeKnockoutCourts = async (from,to) => {
    if(!isAdmin||state?.status==='Completed'||state?.status==='Cancelled')throw Error('Court changes are not available.');
    const current=state.knockoutState;
    const bracket=rearrangeUnstartedKnockoutCourts(current.bracket,current.currentStage,Number(state.numCourts),from,to);
    if(bracket===current.bracket)throw Error('Only unstarted matches on free courts can be moved.');
    await saveState({...state,knockoutState:{...current,bracket}});
  };
  const handleKnockoutStart = async (matchId,court) => {
    const {bracket:current,currentStage}=state.knockoutState;
    const match=current.find(m=>m.id===matchId);
    if(!match||match.result||match.actualMatchStartedAt!=null||
      !isTournivalKnockoutStageMatch(match,currentStage))throw Error('Match not available');
    if(!Number.isInteger(court)||court<1||court>state.numCourts||
      current.some(m=>m.id!==matchId&&m.court===court&&m.actualMatchStartedAt!=null&&!m.result))throw Error('Court unavailable');
    const bracket=state.knockoutState.bracket.map(m=>m.id===matchId&&!m.result&&m.actualMatchStartedAt==null?{...m,court,actualMatchStartedAt:Date.now()}:m);
    await saveState({...state,knockoutState:{...state.knockoutState,bracket}});
  };
  const handleKnockoutResult = async (matchId, result) => {
    const prior=state.knockoutState.bracket.find(m=>m.id===matchId);
    if(!prior)throw Error('Match not found');
    if(!prior.result&&state.knockoutState.playoffFormat==='compass'&&(!isTournivalKnockoutStageMatch(prior,state.knockoutState.currentStage)||prior.actualMatchStartedAt==null))throw Error('Start the match in the current wave first.');
    if(!prior.result&&prior.refereeScore&&!prior.refereeScore.submittedAt)throw Error('Referee scoring is active');
    if(prior.result&&prior.result.winner!==result.winner&&['QF','SF'].includes(prior.stage)&&state.knockoutState.bracket.some(m=>prior.stage==='QF'?m.stage!=='QF':['Final','3rd'].includes(m.stage)))throw Error('Winner change would affect an already generated later stage. Host review required.');

    const bracket = state.knockoutState.bracket.map(m =>
      m.id === matchId ? { ...m, result, finishedAt:m.finishedAt??Date.now() } : m
    );
    // Auto-advance: check if stage is complete and generate next stage
    const currentStageMatches = bracket.filter(m => m.stage === state.knockoutState.currentStage);
    const stageComplete = currentStageMatches.every(m => m.result);
    let newKnockoutState = { ...state.knockoutState, bracket };

    if(newKnockoutState.playoffFormat==='compass'){
      newKnockoutState=advanceTournivalCompass(newKnockoutState);
    }else if (stageComplete && !prior.result) {
      const nextStage = { QF: 'SF', SF: 'Final' }[state.knockoutState.currentStage];
      if (nextStage) {
        // Generate next stage matches from winners
        const winners = currentStageMatches.map(m => {
          const bracketMatch = bracket.find(b => b.id === m.id);
          return bracketMatch.result.winner === 'A' ? bracketMatch.pair1 : bracketMatch.pair2;
        });
        const newBracket = createKnockoutBracket(winners, true);
        const newMatches = newBracket.map((m, i) => ({
          id: `${nextStage}_${i}`,
          stage: nextStage,
          label: `${nextStage === 'SF' ? 'Semi' : 'Final'} ${i + 1}`,
          pair1: m.pair1,
          pair2: m.pair2,
          result: null,
        }));

        // 3rd/4th playoff from SF losers
        if (nextStage === 'Final') {
          const sfMatches = bracket.filter(m => m.stage === 'SF');
          if (sfMatches.length === 2) {
            const loser1 = sfMatches[0].result.winner === 'A' ? sfMatches[0].pair2 : sfMatches[0].pair1;
            const loser2 = sfMatches[1].result.winner === 'A' ? sfMatches[1].pair2 : sfMatches[1].pair1;
            newMatches.push({
              id: '3rd_0',
              stage: '3rd',
              label: '3rd/4th Playoff',
              pair1: loser1,
              pair2: loser2,
              result: null,
            });
          }
        }

        newKnockoutState = {
          ...newKnockoutState,
          bracket: [...bracket, ...newMatches],
          currentStage: nextStage,
        };
        toast.success(`${STAGE_LABELS[nextStage] || nextStage} matches ready!`);
      }
    }

    const finalResult = newKnockoutState.bracket.find(m => m.stage === 'Final')?.result;
    const thirdPlace = newKnockoutState.bracket.find(m => m.stage === '3rd');
    const knockoutComplete = newKnockoutState.playoffFormat==='compass' ? compassKnockoutComplete(newKnockoutState) : !!finalResult && (!thirdPlace || !!thirdPlace.result);
    const oldMatch=state.knockoutState.bracket.find(m=>m.id===matchId);
    const knockoutChanged=oldMatch?.result&&JSON.stringify(oldMatch.result)!==JSON.stringify(result);
    const correctionReason=knockoutChanged?window.prompt('Reason for correcting confirmed knockout score (required):'):'';
    if(knockoutChanged&&(!correctionReason||correctionReason.trim().length<6))throw Error('Knockout correction cancelled; a reason is required.');
    await saveState({ ...state, knockoutState: newKnockoutState, status: knockoutComplete ? 'Completed' : state.status },{correctionReason:correctionReason||''});
    if (knockoutComplete) toast.success('Tournival complete! Final standings are now locked in.');
  };

  const STAGE_LABELS = { QF: 'Semi-Finals', SF: 'Finals', Final: 'Champion' };

  const handleRemovePlayer = async (playerId) => {
    const newIds = (tournament.player_ids || []).filter(id => id !== playerId);
    await base44.entities.Tournament.update(tournament.id, { player_ids: newIds });
    queryClient.invalidateQueries({ queryKey: ['tournament', tournament.id] });
    toast.success('Player removed');
  };

  const leaderboard = state
    ? activeQualificationLeaderboard(state,playerMap,players.map(p=>p.id))
    : [];

  const [journeyBusy,setJourneyBusy]=useState(false);
  const [privateDrawPending,setPrivateDrawPending]=useState(false);
  const [journeyVisit,setJourneyVisit]=useState(null);
  const publication=(rehearsal?state?.playerPublicationStage:tournament.tournival_player_stage)||'registration';
  const preparedOnly=!!state?.drawPreparedAt&&!state?.actualStartedAt;
  const journey=tournivalHostJourney({seedConfirmed:state?.seedOrderConfirmed&&seedOrderMatchesRoster(state.seedOrder,players.map(p=>p.id)),hasFixtures,publication,preparedOnly,
    groupStageComplete,hasKnockout,completed:state?.status==='Completed'});
  const viewingJourneyStep=journeyVisit?.stage===journey.current&&journeyVisit.tab===activeTab?journeyVisit.step:journey.current;
  const navigate=tab=>{setJourneyVisit(null);setActiveTab(tab);setUtility('')};
  const visitJourney=step=>{
    if(step<1||step>journey.current)return;
    const tab=journey.tabs[step];
    setJourneyVisit({step,tab,stage:journey.current});
    setActiveTab(tab);
    setUtility('');
  };
  const reviewingSavedSeeds=activeTab==='setup'&&hasFixtures&&viewingJourneyStep===1;
  const journeyInFixtures=activeTab==='fixtures'&&!!state;
  const editOpeningDraw=journeyInFixtures&&isAdmin&&publication==='registration'&&isUnplayedPreparedDraw(state);
  const canReopenDraw=isAdmin&&['fixtures','live'].includes(publication)&&isUnplayedPreparedDraw(state);

  const journeyInScoring=activeTab==='scores'&&!!state?.matches?.length;
  const medalsReady=['Final','3rd'].every(stage=>state?.knockoutState?.bracket?.some(match=>match.stage===stage&&['A','B'].includes(match.result?.winner)));
  const prizeReady=state?.status!=='Cancelled'&&(!!state?.actualStartedAt||medalsReady);
  const prizeBreak=!(state?.matches||[]).some(match=>match.status==='playing'&&!match.result)&&
    !(state?.knockoutState?.bracket||[]).some(match=>match.actualMatchStartedAt&&!match.result);
  const openPrize=()=>{prizeOrigin.current=activeTab;navigate('spotprize');};
  const goToCourtControl=()=>{navigate('scores');setCourtFocusRequest(v=>v+1)};
  const compactHost=!!state?.actualStartedAt&&state.status!=='Cancelled';
  const playerCount=((hasFixtures&&state?.playerIds)||players.map(p=>p.id)).filter(id=>!(state?.withdrawnPlayerIds||[]).includes(id)).length;
  const publishStage=async stage=>{
    if(journeyBusy||(stage==='fixtures'&&privateDrawPending))return;
    if(!window.confirm('Release '+stage+' to all existing player links?'))return;
    setJourneyBusy(true);
    try{
      if(rehearsal){await saveState({...state,playerPublicationStage:stage});toast.success('Rehearsal player links updated');return;}
      const r=await base44.functions.invoke('legacyTournamentManager',{action:'set_tournival_player_publishing',tournamentId:tournament.id,stage,stageOnly:true,confirmPublication:true});
      if(!r.data?.success)throw Error(r.data?.error||'Publication failed');
      await queryClient.invalidateQueries({queryKey:['tournament',tournament.id]});
      toast.success('Player links updated');
    }catch(e){toast.error(e.message)}finally{setJourneyBusy(false)}
  };
  const reopenDraw=async()=>{
    if(journeyBusy||!canReopenDraw)return;
    if(!window.confirm('Reopen the draw for edits? Fixtures will be hidden from player links until you publish again. Your saved rounds, roster and check-ins will stay as they are.'))return;
    setJourneyBusy(true);
    try{
      if(rehearsal)await saveState({...state,playerPublicationStage:'registration'});
      else {
        const r=await base44.functions.invoke('legacyTournamentManager',{action:'set_tournival_player_publishing',tournamentId:tournament.id,stage:'registration',stageOnly:true,confirmPublication:true,reopenDraw:true,expectedSportRevision:Number(state.revision||0)});
        if(!r.data?.success)throw Error(r.data?.error||'Could not reopen the draw');
        await queryClient.invalidateQueries({queryKey:['tournament',tournament.id]});
      }
      navigate('fixtures');toast.success('Draw reopened. Save your changes before publishing again.');
    }catch(e){toast.error(e?.response?.data?.error||e.message);}finally{setJourneyBusy(false);}
  };
  const saveOpeningDraw=async(rounds,{undo=false}={})=>{
    if(!editOpeningDraw||validateDraw(rounds,state.playerIds,state.qualificationGames||4).length)throw Error('The draw is not editable or the changes are invalid');
    if(JSON.stringify(rounds)===JSON.stringify(state.rounds))return;
    await saveState({...state,rounds,matches:scheduleTournivalCourts(indexTournivalMatches(rounds),{courts:state.numCourts}).matches,
      openingDrawUndo:undo?null:{rounds:state.rounds}},{correctionReason:undo?'Host undid last saved private draw edit':'Host validated preview draw adjustment'});
  };
  const commence=async()=>{
    if(journeyBusy)return;
    setJourneyBusy(true);
    try{
      let attendance,message;
      try{
        const response=await base44.functions.invoke('legacyTournamentManager',operationalRequest(tournament,{action:'tournival_registrations'}));
        if(response.data?.error)throw Object.assign(Error(response.data.error),{status:response.status||response.data.status});
        attendance=attendanceReadiness(state,response.data?.registrations);
        const missing=attendance.missing.map(id=>players.find(p=>p.id===id)?.full_name||id);
        message=attendance.ready+'/'+attendance.total+' players checked in. '+(missing.length?'Not checked in: '+missing.join(', ')+'. Override attendance and commence?':'Commence '+(rehearsal?'rehearsal':'live')+' competition now?');
        attendance={...attendance,override:missing.length>0};
      }catch(e){
        if([401,403].includes(Number(e?.response?.status??e?.status)))throw e;
        message='Attendance could not be checked. Override attendance and commence '+(rehearsal?'rehearsal':'live')+' only if you have verified the players yourself?';
        attendance={verification:'unavailable',override:true};
      }
      if(!window.confirm(message))return;
      await saveState({...state,actualStartedAt:new Date().toISOString(),attendanceAtCommencement:attendance});navigate('scores')
    }
    catch(e){toast.error(e.message)}finally{setJourneyBusy(false)}
  };
  const nextAction= !hasFixtures ? {label:state?.seedOrderConfirmed?'Prepare qualification draw':'Confirm seed order',detail:'Rank the confirmed roster and prepare fixtures before play.',run:()=>navigate('setup')}
    : publication==='registration'?{label:'Publish draw to players',detail:privateDrawPending?'Save your edits or undo them before publishing.':'Review and edit the private draw first. Publish only when the pairings are final.',disabled:privateDrawPending,run:()=>publishStage('fixtures')}
    : state?.status==='Completed'?publication==='results'?{label:'View final results',detail:'Competition complete.',run:()=>navigate('knockout')}:{label:'Publish final results',detail:'Release final standings and medals.',run:()=>publishStage('results')}
    : preparedOnly?{label:rehearsal?'Commence rehearsal competition':'Commence live competition',detail:'Prepare print packs and check in players first. Start only when ready to play.',run:commence}
    : hasKnockout?publication!=='knockout'?{label:'Release knockout to players',detail:'Knockout draw is ready.',run:()=>publishStage('knockout')}:{label:'Manage knockout & medals',detail:'Continue knockout matches and finalise results.',run:()=>navigate('knockout')}
    : autoKnockoutDraft?{label:'Edit quarter-finals',detail:'Court assignments are private until you save and publish.',run:()=>navigate('knockout')}
    : groupStageComplete?{label:'Review standings & knockout',detail:'Qualification complete. Review qualifiers before creating knockout.',run:()=>navigate('standings')}
    : publication==='fixtures'?{label:'Release live matches and scores',detail:'Update personal links for live play.',run:()=>publishStage('live')}
    : {label:'Manage live matches',detail:'Allocate courts and record scores.',run:goToCourtControl};

  const adminTabs=['rehearsal','registrations','communications','dupr','announcements'];
  const visibleTabs=TABS.filter(t=>!adminTabs.includes(t.id)||(isAdmin&&(!rehearsal||['announcements','registrations','communications','dupr'].includes(t.id))));
  const tabReady=t=>isStarted||t.id==='setup'||adminTabs.includes(t.id)||t.id==='hall';
  const hostJourney=isAdmin&&<TournivalHostJourney current={journey.current} viewing={viewingJourneyStep} finished={journey.finished} onVisit={visitJourney}>
    <div className="flex flex-wrap items-center gap-2" aria-label="Next host action" role="group">
     <p className="min-w-0 text-sm text-muted-foreground">{nextAction.detail}</p>
     <Button type="button" className="min-h-11" disabled={journeyBusy||nextAction.disabled} onClick={nextAction.run}>{journeyBusy?(preparedOnly?'Starting competition…':'Saving…'):nextAction.label}</Button>
     {preparedOnly&&<div className="flex flex-wrap gap-1">
        {canReopenDraw&&<Button type="button" size="sm" variant="outline" onClick={reopenDraw} disabled={journeyBusy}>Reopen draw for edits</Button>}
        <Button type="button" size="sm" variant="outline" onClick={()=>navigate('print')}>Prepare print pack</Button>
        <Button type="button" size="sm" variant="outline" onClick={()=>navigate('registrations')}>Check in players</Button>
     </div>}
    </div>
  </TournivalHostJourney>;
  const auxiliaryTabs=(ids)=>visibleTabs.filter(t=>ids.includes(t.id)).map(tab=>
    <Button key={tab.id} size="sm" disabled={!tabReady(tab)} variant={activeTab===tab.id?'default':'outline'} onClick={()=>navigate(tab.id)}>{tab.label}</Button>);
  const toggleTool=key=>setUtility(current=>current===key?'':key);
  const toolGroups=[
    {key:'people',label:'People & Access',when:isAdmin,content:<>{auxiliaryTabs(['registrations'])}<Button size="sm" variant="outline" onClick={()=>navigate('operational-roster')}>Roster Management</Button>{!rehearsal&&<Button size="sm" variant="outline" onClick={()=>navigate('players')}>Players ({players.length})</Button>}{!rehearsal&&isAdmin&&tournament.status==='Draft'&&Number(tournament.event_fee_amount??0)===0&&!state?.actualStartedAt&&!state?.drawPreparedAt&&!state?.seedOrderConfirmed&&!hasFixtures&&
        <TournivalSpondImport tournament={tournament} onImported={()=>{
          void queryClient.invalidateQueries({queryKey:['tournament',tournament.id]});
          void queryClient.invalidateQueries({queryKey:['tournival-registrations',tournament.id]});
        }}/>
      }</>},
    {key:'comms',label:'Communications',when:isAdmin,content:auxiliaryTabs(['communications','announcements'])},
    {key:'displays',label:'Displays & Reports',when:true,content:<>{auxiliaryTabs(['hall','print','statistics','match-history'])}{isAdmin&&<><Button size="sm" variant="outline" onClick={()=>navigate('player-preview')}>Player Link Preview</Button><Button size="sm" variant="outline" onClick={()=>navigator.clipboard.writeText(location.origin+(rehearsal?'/tournival/rehearsal/'+tournament.rehearsalEventId+'/player-select':'/tournival/player/event_'+tournament.id))}>Copy My Tournival Link</Button><Button size="sm" variant="outline" asChild><a href={tournivalHostPath(tournament,{preview:true})} target="_blank" rel="noreferrer">Host Link Preview</a></Button><Button size="sm" variant="outline" onClick={()=>copyTournivalHostLink(tournament).then(()=>toast.success(rehearsal?'Rehearsal host link copied':'Host link copied')).catch(()=>toast.error('Could not copy the host link. You can find it under Manage Hosts.'))}>Copy Host Link</Button></>}</>},
    {key:'setup',label:'Event Setup',when:true,content:auxiliaryTabs(['setup','timing'])},
    {key:'testing',label:'Testing & Admin',when:isAdmin,content:<>{auxiliaryTabs(['rehearsal','dupr'])}{!rehearsal&&state?.status==='Completed'&&canPreviewKnockout&&<Button size="sm" variant="outline" onClick={()=>navigate('completed-standings-replay')}>Replay completed standings</Button>}{!rehearsal&&<Button size="sm" variant="outline" disabled={rosterBusy} onClick={onRehearse}>{rosterBusy?'Loading roster…':'Rehearse This Tournament'}</Button>}</>},
    {key:'fairness',label:'Fairness Check',when:hasFixtures,content:hasFixtures&&<FairnessAlert issues={checkFairness(state.rounds)} playerMap={playerMap}/>},
    {key:'contacts',label:'Participant Contacts',when:isAdmin,content:null}
  ].filter(tool=>tool.when);
  const selectedTool=toolGroups.find(tool=>tool.key===utility);
  const extraHostTools=<div data-testid="secondary-host-tools" aria-label="More host tools" className="space-y-2 border-t pt-2">
    <div className="flex flex-wrap gap-1">{toolGroups.map(tool=><Button key={tool.key} size="sm" className="h-9 sm:h-8" variant={utility===tool.key?'default':'outline'} aria-expanded={utility===tool.key} onClick={()=>toggleTool(tool.key)}>{tool.label}</Button>)}</div>
    {selectedTool?.content&&<section aria-label={selectedTool.label+' tools'} className="flex flex-wrap gap-2 rounded-lg border p-3">{selectedTool.content}</section>}
  </div>;

  if(activeTab==='completed-standings-replay'&&isAdmin&&!rehearsal&&state?.status==='Completed'&&canPreviewKnockout)
    return <TournivalCompletedReplay archived={state} tournament={tournament} playerMap={playerMap} onExit={()=>navigate('knockout')}/>;
  if(activeTab==='spotprize'&&isAdmin)return <TournivalSpotPrize tournament={tournament} rehearsal={rehearsal} playerMap={playerMap} medalsReady={medalsReady} breakAvailable={prizeBreak} onReturn={()=>navigate(prizeOrigin.current)}/>;

  return (
    <div className="space-y-4">
      {!rehearsal&&<div role="status" className="sticky top-0 z-40 rounded-lg border border-red-500 bg-red-100 text-red-950 p-3 font-bold">LIVE TOURNAMENT MODE — Changes affect actual tournament records.</div>}
      <section className={'rounded-2xl border bg-card shadow-sm '+(compactHost?'px-3 py-2 space-y-2':'p-3 md:p-4 space-y-4')} data-testid="tournival-host-controls">
        {compactHost?<header className="rounded-lg bg-[#0C3048] px-3 py-2 text-white">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <h2 className="text-sm font-bold">Tournival Host Control Centre</h2>
            <p className="text-xs text-slate-200">{playerCount} players · {state.numCourts} courts · {state.status}</p>
          </div>
          <p className="text-sm font-semibold">{tournament.name}</p>
        </header>:<header className="rounded-xl bg-[#0C3048] text-white p-4 md:p-6">
          <div className="flex items-center gap-2 text-amber-300 text-xs font-bold tracking-widest"><Trophy size={18}/> RALLYHUB / TOURNIVAL</div>
          <h2 className="font-bold text-2xl mt-2">Tournival Host Control Centre</h2>
          <p className="text-lg font-semibold">{tournament.name}</p>
          <p className="text-sm text-slate-300">{tournament.location}</p>
          <div className="grid grid-cols-3 gap-3 mt-4 border-t border-white/20 pt-3">
            <div><p className="text-xs text-slate-300">Players</p><strong className="text-2xl">{(state?.playerIds||players.map(p=>p.id)).filter(id=>!(state?.withdrawnPlayerIds||[]).includes(id)).length}</strong></div>
            <div><p className="text-xs text-slate-300">Courts</p><strong className="text-2xl">{state?.numCourts||'—'}</strong></div>
            <div><p className="text-xs text-slate-300">Stage</p><strong className="text-sm">{state?.status||'Setup'}</strong></div>
          </div>
        </header>}
        {rehearsal&&<div role="status" className={'rounded-lg bg-amber-100 text-amber-950 font-bold '+(compactHost?'px-3 py-1 text-xs':'p-3')}>REHEARSAL MODE — NO LIVE RESULTS</div>}
        {hasFixtures && <TournivalTimingMonitor tournament={tournament} rehearsal={rehearsal} state={state} onSaveState={saveState} isAdmin={isAdmin} compact={compactHost?'summary':true} />}
        <div className="flex flex-wrap gap-2" aria-label="Match day controls">
{visibleTabs.filter(t=>['scores','fixtures','standings','knockout'].includes(t.id)).map(tab=><Button key={tab.id} size="sm" disabled={!tabReady(tab)} title={!tabReady(tab)?"Available after fixtures are generated":undefined} variant={activeTab===tab.id?'default':'outline'} onClick={()=>navigate(tab.id)}><tab.icon size={16} className="mr-1"/>{tab.label}</Button>)}
{isAdmin&&hasFixtures&&<Button size="sm" variant="outline" disabled={!prizeReady} title={!prizeReady?'Available after the competition starts':undefined} onClick={openPrize}>Prize Draw</Button>}
{isAdmin&&<Button size="sm" variant="outline" aria-expanded={utility==='safety'} onClick={()=>setUtility(v=>v==='safety'?'':'safety')}>Health & Safety</Button>}
{isAdmin&&<Button size="sm" variant={activeTab==='hosts'?'default':'outline'} onClick={()=>navigate('hosts')}>Manage Hosts</Button>}</div>
        {extraHostTools}
        {rosterError&&<p role="alert">{rosterError}</p>}
      </section>
      {utility==='contacts'&&isAdmin&&<ParticipantContacts rehearsal={rehearsal} load={async()=>(await base44.functions.invoke('legacyTournamentManager',operationalRequest(tournament,{action:'tournival_contacts'}))).data}/>}{utility==='safety'&&isAdmin&&<SafetyHostPanel safetyContext={rehearsal?null:{source:'tournival',tournamentId:tournament.id}} rehearsal={rehearsal} sessionLabel={tournament.name} venueLabel={tournament.location}/>}
      {utility==='safety'&&isAdmin&&!rehearsal&&<section className="rounded-xl border p-3 space-y-2"><h3 className="font-semibold">Confidential incident reports</h3><Button onClick={async()=>{setIncidentSelected(null);setIncidentReports([]);setIncidentError('');try{const r=await base44.functions.invoke('clubSafety',{source:'tournival',tournamentId:tournament.id,action:'event_reports'});if(!r.data?.success)throw Error('Reports unavailable');setIncidentReports(r.data.rows);if(!r.data.rows.length)setIncidentError('No submitted reports.')}catch(e){setIncidentError(e.message)}}}>Load submitted reports</Button>{incidentError&&<p role="status">{incidentError}</p>}{incidentReports.map(r=><Button key={r.id} variant="outline" onClick={()=>setIncidentSelected(r)}>{r.type} · {new Date(r.incident_at).toLocaleString()}</Button>)}{incidentSelected&&<><div id="safety-print-report"><SafetyPrintableReport record={incidentSelected}/></div><style>{'@media print {body * {visibility:hidden} #safety-print-report, #safety-print-report * {visibility:visible} #safety-print-report {position:absolute;left:0;top:0;width:100%}}'}</style><Button onClick={()=>window.print()}>Print / save confidential PDF</Button></>}</section>}
      {/* Tab content */}
      {!journeyInFixtures&&!journeyInScoring&&hostJourney}
      {journeyInScoring&&isAdmin&&!!state?.actualStartedAt&&!timedWave(state)?.started&&<p role="status" className="rounded-lg bg-emerald-100 p-3 font-semibold text-emerald-950">Competition is live. The round timer has not started yet.</p>}
      {hasFixtures&&isAdmin&&<TournivalRoundClock state={state} onSaveState={saveState} visible={['scores','knockout','timing'].includes(activeTab)}/>}
      {isAdmin&&activeTab==='hosts'&&<TournivalHostManagement tournament={tournament} candidates={allPlayers||players}/>} 
      {!rehearsal && activeTab === 'players' && (
        <PlayerPanel
          players={players}
          tournament={tournament}
          isAdmin={isAdmin}
          onRemovePlayer={handleRemovePlayer}
          onImportXlsx={() => setXlsxOpen(true)}
        />
      )}

      {!rehearsal&&<SpondXlsxImportModal
        open={xlsxOpen}
        onOpenChange={setXlsxOpen}
        tournament={tournament}
        onImported={() => {
          setXlsxOpen(false);
          queryClient.invalidateQueries({ queryKey: ['tournament', tournament.id] });
          queryClient.invalidateQueries({ queryKey: ['players'] });
        }}
      />}

      {activeTab==='operational-roster'&&isAdmin&&<TournivalRosterManagement tournament={tournament} state={state} players={players} allPlayers={allPlayers||players} onRehearsalReplace={onRehearsalReplace} onSaveState={saveState} onRemovePlayer={handleRemovePlayer} onReplaceBeforeDraw={async(outgoing,incoming)=>{const ids=tournament.player_ids||[];if(!ids.includes(outgoing)||ids.includes(incoming))throw Error('Invalid replacement');await base44.entities.Tournament.update(tournament.id,{player_ids:ids.map(id=>id===outgoing?incoming:id)});await queryClient.invalidateQueries({queryKey:['tournament',tournament.id]});}}/>}
      {!rehearsal && activeTab === 'rehearsal' && isAdmin && <TournivalRehearsal />}
      {activeTab === 'statistics' && state && <TournivalStatistics state={state} playerMap={playerMap} />}
      {activeTab === 'timing' && state && <TournivalTimingMonitor tournament={tournament} rehearsal={rehearsal} state={state} onSaveState={saveState} isAdmin={isAdmin} />}
      {activeTab === 'announcements' && state && isAdmin && <TournivalAnnouncements tournament={tournament} state={state} isAdmin={isAdmin} onSaveState={saveState} playerMap={playerMap} />}
      {activeTab === 'dupr' && isAdmin && <TournivalDuprReview tournament={tournament} state={state} isAdmin={isAdmin} />}
      {activeTab === 'communications' && isAdmin && <>
        {!rehearsal&&<div className="flex flex-wrap items-center gap-2">
          {setupEntry.backToEvents&&eventDetailsPath(tournament.id)?
            <Button asChild variant="outline" size="sm"><a href={eventDetailsPath(tournament.id)}>Back to event details</a></Button>:
            <Button type="button" variant="outline" size="sm" onClick={()=>navigate('setup')}>Back to Tournival setup</Button>}
        </div>}
        <TournivalAudiencePanel key={tournament.id} lockedEvent={tournament}/>
      </>}
      {activeTab==='registrations'&&isAdmin&&setupEntry.backToEvents&&eventDetailsPath(tournament.id)&&
        <Button asChild variant="outline" size="sm"><a href={eventDetailsPath(tournament.id)}>Back to event details</a></Button>}
      {['registrations','player-preview'].includes(activeTab) && isAdmin && <TournivalRegistrations key={activeTab} tournament={tournament} isAdmin={isAdmin} previewOnly={activeTab==='player-preview'} />}
      {activeTab === 'print' && state && <TournivalPrintPack allowPrivate={isAdmin} tournament={tournament} state={state} playerMap={playerMap} currentRevision={state.revision} />}
      {activeTab === 'hall' && <div className="flex flex-wrap gap-3"><a className="border rounded p-3 font-bold" target="_blank" rel="noreferrer" href={rehearsal?'/tournival/rehearsal/'+tournament.rehearsalEventId+'/hall':'/tournival/live/'+tournament.id}>Open Hall Display</a><Button onClick={()=>navigator.clipboard.writeText(window.location.origin+(rehearsal?'/tournival/rehearsal/'+tournament.rehearsalEventId+'/hall':'/tournival/live/'+tournament.id)).then(()=>toast.success('Hall link copied'))}>Copy Hall Display Link</Button>{rehearsal&&<a className="border rounded p-3" target="_blank" rel="noreferrer" href={'/tournival/rehearsal/'+tournament.rehearsalEventId+'/hall?controller=1'}>Select rehearsal scenario</a>}</div>}

      {activeTab==='setup'&&isAdmin&&!rehearsal&&!state?.actualStartedAt&&!hasFixtures&&eventDetailsPath(tournament.id)&&
        <section className="flex flex-wrap items-center gap-2 rounded-lg border p-3" aria-label="Event setup handoff">
          <p className="mr-auto text-sm">Dates, venue and optional artwork belong to this same event.</p>
          <Button asChild variant="outline" size="sm"><a href={eventDetailsPath(tournament.id)}>Edit event details &amp; artwork</a></Button>
          <Button type="button" variant="outline" size="sm" onClick={()=>navigate('communications')}>Messages for this event</Button>
        </section>}
      {reviewingSavedSeeds&&<section aria-label="Saved seed order" className="space-y-2 rounded-xl border p-3">
       <h3 className="font-semibold">Saved seed order</h3>
       <p className="text-sm text-muted-foreground">Review the seed order used for this draw. Nothing is changed here.</p>
       <ol className="grid list-decimal gap-x-6 gap-y-1 pl-6 text-sm sm:grid-cols-2">
        {(state.seedOrder?.length?state.seedOrder:state.playerIds||[]).map(id=><li key={id}>{playerMap[id]||'Name unavailable'}</li>)}
       </ol>
      </section>}
      {activeTab === 'setup' && !reviewingSavedSeeds && (
        <TournivalSetup
          players={players}
          tournament={tournament}
          rehearsal={rehearsal}
          duprDisabled={duprDisabled}
          onStart={handleStart}
          onOpenSavedDraw={()=>navigate('fixtures')}
          isAdmin={isAdmin}
          locked={seedOrderLocked}
          rehearsalSeedHandoff={rehearsal&&!hasRehearsalDraw(state)&&reconcileRehearsalSeeds(liveRehearsalSeedSource,players.map(p=>p.id))?seedHandoffId:null}
          existingState={state}
          onSaveState={saveState}
          onScheduleSaved={times=>{
            const queryKey=['tournament',tournament.id];
            queryClient.setQueryData?.(queryKey, current=>current?{...current,...times}:current);
            void queryClient.invalidateQueries({queryKey,exact:true});
          }}
        />
      )}

      {activeTab === 'fixtures' && state && publication!=='registration' && <p role="status" className="text-sm font-semibold">Qualification draw published and locked.</p>}
      {editOpeningDraw&&<section aria-label="Private opening draw" className="space-y-3">
        {hostJourney}
        <p className="text-sm font-semibold">Private draft · Not published</p>
        <TournivalDrawEditor state={state} playerMap={playerMap} onPendingChange={setPrivateDrawPending}
          onSave={saveOpeningDraw} onUndoSaved={state.openingDrawUndo?.rounds?.length?()=>saveOpeningDraw(state.openingDrawUndo.rounds,{undo:true}):null}/>
        <Button size="sm" variant="outline" onClick={()=>navigate('operational-roster')}>Roster Management</Button>
      </section>}
      {journeyInFixtures && !editOpeningDraw && (
        <TournivalFixtures
          rounds={state.rounds || []}
          playerMap={playerMap}
          onReshuffle={handleReshuffle}
          isAdmin={isAdmin}
          seedOrderLocked={seedOrderLocked}
          hideFairness dynamic={!!state.qualificationGames || !!state.matches?.length} numCourts={state.numCourts} matches={state.matches} unavailable={state.unavailablePlayerIds} restUntil={state.restUntil}
          preCompetition={preparedOnly}
          beforeCourtAllocation={hostJourney}
          afterCourtAllocation={preparedOnly&&isAdmin&&<section className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3" aria-label="Opening draw tools">
            <p className="text-sm text-muted-foreground">Replacement needed? Use Roster Management. For a late arrival, move the whole match in Live Scoring before starting that match.</p>
            <Button size="sm" variant="outline" onClick={()=>navigate('operational-roster')}>Roster Management</Button>
          </section>}
        />
      )}

      {activeTab === 'scores' && state && state.matches?.length > 0 && (
        <div ref={courtControl} tabIndex={-1} data-testid="tournival-court-control" className="scroll-mt-24">
          <TournivalLiveScoring groupStart={!(timedWave(state)?.started) && !!timedWave(state)} compact={compactHost} hostJourney={hostJourney} state={state} playerMap={playerMap} onMatchCommand={matchCommand} onSaveState={saveState} isAdmin={isAdmin&&!preparedOnly} />
        </div>
      )}

      {activeTab === 'scores' && state && !state.matches?.length && (
        <TournivalScoring
          rounds={state.rounds || []}
          results={state.results || {}}
          playerMap={playerMap}
          currentRound={state.currentRound || 1}
          onSaveResult={handleSaveResult}
          onCompleteRound={handleCompleteRound}
          isAdmin={isAdmin}
          matchFormat={state.matchFormat}
        />
      )}

      {activeTab==='match-history'&&state&&<TournivalMatchHistory state={state} event={tournament} playerMap={playerMap}/>}

      {activeTab === 'standings' && state && (
        <>
        <TournivalLeaderboard
          previewKnockout={canPreviewKnockout}
          leaderboard={leaderboard}
          onCreateKnockout={handleCreateKnockout}
          isAdmin={isAdmin}
          groupStageComplete={groupStageComplete && !state.knockoutState}
          qualificationReview={groupStageComplete&&!state.knockoutState?reviewQualification(state,playerMap):null}
        />
        </>
      )}

      {activeTab==='knockout'&&autoKnockoutDraft&&!knockoutDraft&&<p role="status">Checking the confirmed qualification results. If a score needs review, open Standings.</p>}
      {(activeTab==='knockout'||(!autoKnockoutDraft&&activeTab==='standings'))&&isAdmin&&knockoutDraft&&!state.knockoutState&&
        <TournivalKnockoutDraft key={knockoutDraft.qualificationStamp} review={knockoutDraft} seeds={knockoutDraft.seeds}
          onDraftChange={updateKnockoutDraft}
          publishLabel={autoKnockoutDraft?'Save & publish quarter-finals':undefined}
          onCancel={()=>autoKnockoutDraft?setActiveTab('standings'):setKnockoutDraft(null)} onConfirm={async (pairs,placement)=>{
            if(qualificationStamp()!==knockoutDraft.qualificationStamp||!groupStageComplete||state.knockoutState)throw Error('Standings changed. Return to standings and reopen the draw.');
            const errors=knockoutDraftErrors(pairs,knockoutDraft.ranked.slice(0,16),knockoutDraft.seeds);
            if(errors.length)throw Error(errors.join(' '));
            await commitKnockout(pairs,knockoutDraft.overrides,placement);
          }}/>}

      {activeTab==='knockout'&&isAdmin&&state?.status!=='Completed'&&state?.knockoutState?.bracket.some(m=>m.stage==='Final'&&m.result)&&state.knockoutState.bracket.some(m=>m.stage==='3rd'&&m.result)&&(state.knockoutState.playoffFormat!=='compass'||compassKnockoutComplete(state.knockoutState))&&<Button onClick={()=>saveState({...state,status:'Completed'}).catch(e=>toast.error(e.message))}>Finalise tournament</Button>}

      {activeTab === 'knockout' && state?.knockoutState && (
        <TournivalKnockout
          tournament={tournament}
          knockoutState={state.knockoutState}
          recoveryState={state}
          isAdmin={isAdmin}
          onSaveResult={handleKnockoutResult}
          groupStart={!(timedWave(state)?.started) && !!timedWave(state)}
          onStartMatch={handleKnockoutStart}
          onArrangeCourts={handleArrangeKnockoutCourts}
          refereeLink={m=>rehearsal?'/tournival/rehearsal/'+tournament.rehearsalEventId+'/host?referee='+encodeURIComponent(m.id):'/tournival/host/event_'+tournament.id+'?referee='+encodeURIComponent(m.id)}
          matchFormat={state.knockoutMatchFormat||state.matchFormat}
        />
      )}
    </div>
  );
}