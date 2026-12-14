import {personDisplayName,displayNameMap} from '@/lib/personDisplayName.mjs';
import MedalPodium from './MedalPodium';
import React, { useEffect, useState } from 'react';
import {knockoutPlayerIds,knockoutRecoveryWindows} from '@/lib/tournivalRecovery';
import {COMPASS_PLACEMENT_STAGES,compassKnockoutComplete} from '@/lib/tournivalCompass';
import {planKnockoutCourts} from '@/lib/tournivalKnockoutCourts';
import TournivalKnockoutCourtBoard from './TournivalKnockoutCourtBoard';
import TournivalRecoveryNotice from './TournivalRecoveryNotice';
import TournivalMatchClock from './TournivalMatchClock';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Trophy, Check, Swords } from 'lucide-react';
import { cn } from '@/lib/utils';
import { motion } from 'framer-motion';
import { buildTournivalResult } from '@/lib/tournivalEngine';
import {needsTournivalTieDecision,TournivalTieAtHorn,TournivalTieDecision} from './TournivalTieAtHorn';

const STAGE_ORDER = ['SF', 'QF'];
const STAGE_LABELS = { QF: 'Quarter-Finals', SF: 'Semi-Finals', Final: 'Final', '3rd': '3rd/4th Playoff' };

function KnockoutMatch({ match, isAdmin, onSaveResult, onStartMatch, matchFormat, court, allowCorrections=true, refereeLink, onReferee, recoveryWindows, groupStart=false }) {
  const [scores,setScores]=useState([String(match.result?.scoreA??match.refereeScore?.scoreA??''),String(match.result?.scoreB??match.refereeScore?.scoreB??'')]);
  const [editing,setEditing]=useState(false);
  const [serving,setServing]=useState(match.result?.servingSideAtHorn);
  const [refMode,setRefMode]=useState(false);
  const medal=['Final','3rd'].includes(match.stage);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const result=match.result, started=match.actualMatchStartedAt!=null;
  const [now,setNow]=useState(Date.now);
  const ids=result||started||!recoveryWindows?[]:knockoutPlayerIds(match);
  const endsAt=Math.max(0,...ids.map(id=>recoveryWindows[id]||0));
  useEffect(()=>{
    setNow(Date.now());
    if(endsAt<=Date.now())return;
    const timer=setInterval(()=>{const t=Date.now();setNow(t);if(t>=endsAt)clearInterval(timer);},1000);
    return ()=>clearInterval(timer);
  },[endsAt]);
  const recoveryNames=[match.pair1,match.pair2].flatMap(pair=>[pair?.player1,pair?.player2]).filter(p=>ids.includes(p?.id)&&(recoveryWindows[p.id]||0)>now).map(p=>personDisplayName(p.name));
  const refereeLocked=!!match.refereeScore&&!result&&(!allowCorrections||!match.refereeScore.submittedAt);
  const effectiveFormat=match.matchFormat||matchFormat;
  const draft=buildTournivalResult(scores[0],scores[1],effectiveFormat,serving),valid=!!draft;
  const winner=(!editing&&result?.winner)||draft?.winner;
  const players=pair=>[pair?.player1?.name,pair?.player2?.name].filter(Boolean).map(personDisplayName).join(' & ');
  const run=async fn=>{if(busy)return;setBusy(true);setError('');try{await fn()}catch(e){setError(e.message)}finally{setBusy(false)}};
  const title=match.stage==='QF'?String(match.label).replace(/^Match (?=\d+$)/,'Quarter-final '):match.label;
  const tone=match.stage==='Final'?'bg-yellow-400 !text-slate-950':match.stage==='3rd'?'bg-amber-800':
    match.compassPath==='plate'?'bg-violet-800':match.stage==='SF'&&match.compassPath==='cup'?'bg-emerald-800':
    match.stage==='QF'?'bg-slate-800':result?'bg-slate-600':started?'bg-green-700':'bg-amber-700';
  return <article className="glass rounded-xl overflow-hidden border">
    <header data-compass-path={match.compassPath||undefined} className={cn('p-3 text-white flex justify-between gap-2',tone)}><strong>{court!=null?`Court ${court} · `:''}{title}</strong><span className={cn('rounded px-2 py-0.5 text-xs font-bold text-white',result?'bg-slate-700':started?'bg-green-700':'bg-amber-700')}>{result?'COMPLETE':started?'IN PLAY':court==null?'WAITING FOR COURT':'AWAITING START'}</span></header>
    <div className="p-3 space-y-3">
    <TournivalMatchClock startedAt={match.actualMatchStartedAt} finishedAt={match.finishedAt}/>
    <TournivalRecoveryNotice endsAt={endsAt} now={now} players={recoveryNames}/>
    {[match.pair1,match.pair2].map((pair,i)=><div key={i} className={cn('grid grid-cols-[minmax(0,1fr)_72px] items-center gap-2 rounded-lg p-2',winner===(i?'B':'A')?'bg-green-100 text-green-900 border border-green-500':'bg-secondary')}>
      <div><p className="text-xs">Pair {i+1} · Seed {pair?.seed}</p><p className="font-bold">{personDisplayName(pair?.player1.name)}</p><p className="font-bold">{personDisplayName(pair?.player2.name)}</p>{winner===(i?'B':'A')&&<p className="text-xs font-bold flex gap-1"><Trophy size={14}/> WINNERS</p>}</div>
      {result&&!editing?<strong className="text-xl text-center">{i?result.scoreB:result.scoreA}</strong>:refereeLocked?<strong aria-label={'Confirmed referee score for pair '+(i+1)} className="text-center text-3xl tabular-nums">{i?match.refereeScore.scoreB:match.refereeScore.scoreA}</strong>:<Input aria-label={'Pair '+(i+1)+' score'} type="text" inputMode="numeric" maxLength={2} value={scores[i]} disabled={!isAdmin||refereeLocked||(!started&&!editing)||busy} onChange={e=>{const v=e.target.value;if(/^\d{0,2}$/.test(v)&&(v===''||Number(v)<=(effectiveFormat==='first_11_by1'?11:99))){setScores(old=>old.map((x,j)=>i===j?v:x));setServing(undefined)}}} className="h-12 text-lg font-bold text-center"/>}
    </div>)}
    {isAdmin&&(started||editing)&&(!result||editing)&&!refereeLocked&&!refMode&&needsTournivalTieDecision(effectiveFormat,scores[0],scores[1])&&<TournivalTieAtHorn selected={serving} onSelect={setServing} disabled={busy} names={{A:players(match.pair1),B:players(match.pair2)}}/>}
    {result&&!editing&&<TournivalTieDecision result={result}/>}
    {isAdmin&&medal&&!result&&(refereeLink?.(match)||onReferee)&&<div className="rounded border p-3 space-y-2"><p className="font-bold text-sm">Scoring method</p><div className="flex gap-2"><Button variant={!refMode&&!match.refereeScore?.actor?'default':'outline'} disabled={!!match.refereeScore?.actor} onClick={()=>setRefMode(false)}>Host scoring</Button><Button variant={refMode||match.refereeScore?.actor?'default':'outline'} onClick={()=>setRefMode(true)}>Referee scoring</Button></div>{(refMode||match.refereeScore?.actor)&&<><p className="text-sm">{match.refereeScore?.actor?'Referee has control':started?'Open referee scoring to take control':'Start match first, then open referee scoring.'}</p><Button disabled={!started} onClick={()=>onReferee?onReferee(match.id):window.open(refereeLink(match),'_blank','noopener,noreferrer')}>Open referee scoring</Button>{refereeLink&&<Button variant="outline" disabled={!started} onClick={()=>navigator.clipboard.writeText(new URL(refereeLink(match),window.location.origin).href)}>Copy referee link</Button>}</>}</div>}
    {isAdmin&&!result&&(!started?(groupStart&&court!=null?null:<Button className="w-full" disabled={busy||court==null} onClick={()=>run(()=>onStartMatch(match.id,court))}>{court==null?'Waiting for a court':endsAt>now?'Start now (override break)':'Start Match'}</Button>):<Button className="w-full" disabled={!valid||busy||refereeLocked||refMode} onClick={()=>run(()=>onSaveResult(match.id,draft))}>{match.refereeScore?.submittedAt?'Approve referee result':'Save Score & End Match'}</Button>)}
    {!result&&match.refereeScore&&<p className="text-sm font-semibold">{match.refereeScore.submittedAt?'Referee submitted — awaiting organiser approval':'Live referee score'}: {match.refereeScore.scoreA} – {match.refereeScore.scoreB}</p>}{result&&<p className="text-green-700 font-semibold text-sm">✓ Result confirmed</p>}
    {isAdmin&&allowCorrections&&result&&(!editing?<Button variant="outline" onClick={()=>{setScores([String(result.scoreA),String(result.scoreB)]);setServing(result.servingSideAtHorn);setEditing(true)}}>Edit Score</Button>:<div className="flex gap-2"><Button disabled={!valid||busy} onClick={()=>run(async()=>{await onSaveResult(match.id,draft);setEditing(false)})}>Confirm correction</Button><Button variant="outline" onClick={()=>setEditing(false)}>Cancel</Button></div>)}{error&&<p role="alert">{error}</p>}
    </div></article>;
}

export default function TournivalKnockout({ tournament, knockoutState, isAdmin, onSaveResult, onStartMatch, matchFormat, allowCorrections=true, refereeLink, onReferee, recoveryState, onArrangeCourts, groupStart=false }) {
  if (!knockoutState) return null;

  const { pairs, bracket, currentStage } = knockoutState;
  const courtCount=Number(recoveryState?.numCourts??4);
  const assignments=planKnockoutCourts(bracket,currentStage,courtCount);
  const recoveryWindows=knockoutRecoveryWindows(recoveryState,bracket);

  // Group bracket by stage
  const stageMatches = {};
  for (const match of bracket) {
    if (!stageMatches[match.stage]) stageMatches[match.stage] = [];
    stageMatches[match.stage].push(match);
  }

  const compass=knockoutState.playoffFormat==='compass';
  const placements=compass?COMPASS_PLACEMENT_STAGES:['Final','3rd'];
  const courtOf=m=>assignments.get(m.id)??(m.result?m.court??null:null);
  const courtOrder=(a,b)=>(courtOf(a)??Infinity)-(courtOf(b)??Infinity);
  const placementMatches=placements.flatMap(stage=>stageMatches[stage]||[]);
  if(compass)placementMatches.sort(courtOrder);
  const medalsComplete=(!compass||compassKnockoutComplete(knockoutState))&&bracket.some(m=>m.stage==='Final'&&m.result)&&bracket.some(m=>m.stage==='3rd'&&m.result);
  return (
    <div className="space-y-6">
      {medalsComplete&&<MedalPodium bracket={bracket} tournament={tournament}/>}
      {/* Header */}
      <div className="glass rounded-xl p-4 flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-yellow-500/20 flex items-center justify-center">
          <Trophy className="w-5 h-5 text-yellow-400" />
        </div>
        <div>
          <p className="text-sm font-bold text-foreground">{compass?'Compass playoffs':'Cup Matches'}</p>
          <p className="text-xs text-muted-foreground">{pairs.length} pairs · {currentStage}</p>
        </div>
      </div>

      {isAdmin&&onArrangeCourts&&<TournivalKnockoutCourtBoard bracket={bracket} assignments={assignments} courtCount={courtCount} stage={currentStage} onMove={onArrangeCourts}/>}
      {placementMatches.length>0&&<div className="grid grid-cols-1 sm:grid-cols-2 gap-3" aria-label={compass?'Compass placement courts':undefined}>
        {placementMatches.map(match=><section key={match.id}>
          <p className={cn("text-sm font-bold mb-3 border-l-4 pl-2",match.stage==='Final'?'border-yellow-500':match.stage==='3rd'?'border-amber-800':'border-violet-700')}>{match.stage==='Final'?'Final — Gold / Silver':match.stage==='3rd'?'Bronze medal playoff':match.label}</p>
          <KnockoutMatch groupStart={groupStart} match={match} isAdmin={isAdmin} onSaveResult={onSaveResult} onStartMatch={onStartMatch} court={courtOf(match)} allowCorrections={allowCorrections} matchFormat={matchFormat} refereeLink={refereeLink} onReferee={onReferee} recoveryWindows={recoveryWindows}/>
        </section>)}
      </div>}

      {/* Stages */}
      {STAGE_ORDER.filter(stage=>stage===currentStage).map(stage => {
        const matches = compass&&stageMatches[stage]?[...stageMatches[stage]].sort(courtOrder):stageMatches[stage];
        if (!matches) return null;
        return (
          <motion.div key={stage} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
            <p className={cn("text-sm font-bold mb-3 border-l-4 pl-2", {QF:"border-blue-600",SF:"border-violet-600",Final:"border-yellow-500","3rd":"border-amber-800"}[stage])}>{STAGE_LABELS[stage]}</p>
            <div aria-label={compass&&stage==='SF'?'Compass semi-final courts':undefined} className={cn("grid sm:grid-cols-2 gap-3",!compass&&(courtCount===3?"xl:grid-cols-3":courtCount>=4?"xl:grid-cols-4":null))}>
              {matches.map((match,i) => (
                <KnockoutMatch groupStart={groupStart}
                  key={match.id}
                  match={match}
                  isAdmin={isAdmin}
                  onSaveResult={onSaveResult}
                  onStartMatch={onStartMatch}
                  court={courtOf(match)}
                  recoveryWindows={recoveryWindows}
                  allowCorrections={allowCorrections} matchFormat={matchFormat}
                />
              ))}
            </div>
          </motion.div>
        );
      })}

      <details className="glass rounded-xl p-4"><summary className="font-semibold cursor-pointer">Previous matches and seeded pairs</summary>
      {STAGE_ORDER.filter(stage=>stage!==currentStage).map(stage=>stageMatches[stage]?.length?<section key={stage} className="space-y-2 mt-3"><h3 className="font-bold">{STAGE_LABELS[stage]}</h3><div className="grid sm:grid-cols-2 gap-3">{stageMatches[stage].map((match,i)=><KnockoutMatch key={match.id} match={match} isAdmin={isAdmin&&!!match.result} onSaveResult={onSaveResult} onStartMatch={onStartMatch} court={match.court??null} allowCorrections={allowCorrections} matchFormat={matchFormat}/>)}</div></section>:null)}
      <div className="mt-3">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Seeded Pairs</p>
        <div className="space-y-2">
          {pairs.map((pair, i) => (
            <div key={i} className="flex items-center gap-3 text-xs">
              <Badge variant="outline" className="text-[10px] shrink-0">S{pair.seed}</Badge>
              <span className="text-foreground flex-1 truncate">
                {personDisplayName(pair.player1.name)} & {personDisplayName(pair.player2.name)}
              </span>
            </div>
          ))}
        </div>
      </div>

      </details>
    </div>
  );
}