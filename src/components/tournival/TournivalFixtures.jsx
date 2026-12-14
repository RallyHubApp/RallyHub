import TournivalCourtGrid from './TournivalCourtGrid';
import TournivalMatchClock from './TournivalMatchClock';
import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { RefreshCw, AlertTriangle, CheckCircle, Users, ChevronDown, ChevronUp } from 'lucide-react';
import { cn } from '@/lib/utils';
import { checkFairness } from '@/lib/tournivalEngine';
import { motion } from 'framer-motion';
import {indexTournivalMatches,scheduleTournivalCourts,qualificationQueue} from '@/lib/tournivalScheduler';

export function FairnessAlert({ issues, playerMap, defaultOpen=false }) {
  const [open, setOpen] = useState(defaultOpen);
  if (issues.length === 0) return (
    <div className="flex items-center gap-2 text-xs text-primary">
      <CheckCircle className="w-4 h-4" />
      All fixtures look fair — no repeated partners or matchups.
    </div>
  );

  return (
    <div className="space-y-2">
      <button onClick={() => setOpen(o => !o)} className="flex items-center gap-2 text-xs text-yellow-400 w-full text-left">
        <AlertTriangle className="w-4 h-4 shrink-0" />
        <span className="flex-1">{issues.filter(i=>i.type==='repeated_partner').length} repeated partners · {issues.filter(i=>i.type==='repeated_matchup').length} repeated opponent combinations (advisory) — review</span>
        {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
      </button>
      {open && (
        <div className="space-y-1 pl-6">
          {issues.slice(0, 10).map((issue, i) => {
            const [id1, id2] = issue.pair.split('|');
            const name1 = playerMap[id1] || id1;
            const name2 = playerMap[id2] || id2;
            return (
              <p key={i} className="text-[10px] text-muted-foreground">
                {issue.type === 'repeated_partner' ? '👫 Partners' : '⚔️ Opponents'}: {name1} & {name2}
                {' '}({issue.count}×)
              </p>
            );
          })}
          {issues.length > 10 && <p className="text-[10px] text-muted-foreground">…and {issues.length - 10} more</p>}
        </div>
      )}
    </div>
  );
}

const roundColours = [
  'border-blue-300 bg-blue-50 text-blue-950 dark:bg-blue-950/40 dark:text-blue-100 dark:border-blue-700',
  'border-violet-300 bg-violet-50 text-violet-950 dark:bg-violet-950/40 dark:text-violet-100 dark:border-violet-700',
  'border-teal-300 bg-teal-50 text-teal-950 dark:bg-teal-950/40 dark:text-teal-100 dark:border-teal-700',
  'border-orange-300 bg-orange-50 text-orange-950 dark:bg-orange-950/40 dark:text-orange-100 dark:border-orange-700',
];
const roundColour = n => roundColours[(Math.max(1,n)-1)%roundColours.length];
function QueueCard({match:m,playerMap,preCompetition=false}) {
 return <article className={cn('rounded-lg border p-3 space-y-2',roundColour(m.round))}>
   <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-sm">Round {m.round} · Match {m.order+1}</strong><span className={cn('rounded-full px-2 py-1 text-xs font-semibold',m.ready?'bg-emerald-700 text-white':'bg-background/80 text-foreground')}>{m.ready?(preCompetition?'Waiting for a court':'Ready to go'):'Waiting for players'}</span></div>
   <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-sm"><div className="font-medium">{m.teamA.map(id=><p key={id}>{playerMap[id]||id}</p>)}</div><span className="text-xs opacity-70">vs</span><div className="font-medium">{m.teamB.map(id=><p key={id}>{playerMap[id]||id}</p>)}</div></div>
 </article>
}
function FixtureCourtCard({ court, roundNumber, playerMap, editingPlayerId, onReplacePlayer, dynamic, heading, preCompetition=false }) {
  return (
    <div className={cn("rounded-xl border p-3 space-y-2",heading?(court.actualMatchStartedAt!=null?"border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30":"border-amber-500 bg-amber-50 dark:bg-amber-950/30"):"glass")}>
      <div className="flex items-center justify-between">
        <span className="text-base font-bold text-foreground">{heading || ((dynamic ? 'Match ' : 'Court ') + court.courtNumber)}</span>
        <Badge variant="outline" className={cn("text-xs",roundColour(roundNumber))}>Round {roundNumber}</Badge>
      </div>

      {heading&&<p className={cn("text-xs font-bold",court.actualMatchStartedAt!=null?"text-emerald-700 dark:text-emerald-300":"text-amber-800 dark:text-amber-300")}>{court.actualMatchStartedAt!=null?"IN PLAY":preCompetition?"OPENING ALLOCATION — not started":"CALLED TO COURT — awaiting start"}</p>}
      {heading&&<TournivalMatchClock startedAt={court.actualMatchStartedAt}/>}
      {/* Team A */}
      <div className="bg-blue-100 dark:bg-blue-950/60 rounded-lg p-2">
        <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider mb-1.5">Team A</p>
        <div className="space-y-1">
          {court.teamA.map(id => (
            <div key={id} className="flex items-center gap-2">
              <div className="w-5 h-5 rounded-full bg-primary/10 flex items-center justify-center text-[10px] font-bold text-primary shrink-0">
                {(playerMap[id] || '?')[0]}
              </div>
              <span className={cn('text-sm font-medium text-foreground', editingPlayerId === id && 'text-yellow-400')}>{playerMap[id] || id}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="text-center text-[10px] text-muted-foreground font-medium">vs</div>

      {/* Team B */}
      <div className="bg-orange-100 dark:bg-orange-950/60 rounded-lg p-2">
        <p className="text-[10px] text-muted-foreground font-medium uppercase tracking-wider mb-1.5">Team B</p>
        <div className="space-y-1">
          {court.teamB.map(id => (
            <div key={id} className="flex items-center gap-2">
              <div className="w-5 h-5 rounded-full bg-primary/10 flex items-center justify-center text-[10px] font-bold text-primary shrink-0">
                {(playerMap[id] || '?')[0]}
              </div>
              <span className={cn('text-sm font-medium text-foreground', editingPlayerId === id && 'text-yellow-400')}>{playerMap[id] || id}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** @param {any} props */
export default function TournivalFixtures({ rounds, playerMap, onReshuffle, reshuffling, isAdmin, onReplacePlayer, editingPlayerId, seedOrderLocked, hideFairness, dynamic, numCourts=4, matches, unavailable=[], restUntil={}, preCompetition=false, beforeCourtAllocation=null, afterCourtAllocation=null }) {
  const [showAll, setShowAll] = useState(false);
  const issues = checkFairness(rounds);
  const projected = dynamic ? (matches?.length ? matches : scheduleTournivalCourts(indexTournivalMatches(rounds),{courts:Number(numCourts)}).matches) : [];
  const active = projected.filter(m=>m.status==='playing').sort((a,b)=>a.court-b.court);
  const queue = qualificationQueue(projected,{unavailable,restUntil});
  const displayRounds = showAll ? rounds : rounds.slice(0, 1);

  return (
    <div className="space-y-4">
      {/* Fairness check */}
      {!hideFairness && <div className="glass rounded-xl p-4">
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Fairness Check</p>
          {isAdmin && onReshuffle && (
            <Button variant="outline" size="sm" className="text-xs gap-1 h-7" onClick={onReshuffle} disabled={reshuffling || seedOrderLocked}>
              <RefreshCw className={cn('w-3 h-3', reshuffling && 'animate-spin')} />
              {seedOrderLocked ? 'Seed order locked' : 'Regenerate from seeds'}
            </Button>
          )}
        </div>
        <FairnessAlert issues={issues} playerMap={playerMap} />
      </div>}

      {dynamic && <section className="space-y-3">
        <h3 className="font-semibold">{preCompetition?'Opening courts':matches?.length?'Current courts':'Opening court allocation preview'} · {numCourts} courts</h3>
        {beforeCourtAllocation}
        <TournivalCourtGrid numCourts={numCourts}>{Array.from({length:Number(numCourts)},(_,i)=>{const m=active.find(x=>x.court===i+1);return m?<FixtureCourtCard key={i} court={m} heading={'Court '+(i+1)} preCompetition={preCompetition} roundNumber={m.round} playerMap={playerMap}/>:<div key={i} className="rounded-xl border border-blue-400 bg-blue-50 dark:bg-blue-950/40 p-4">Court {i+1} · Available</div>})}</TournivalCourtGrid>
        {queue.some(m=>m.ready)&&<section className="rounded-xl border border-emerald-500 bg-emerald-50 dark:bg-emerald-950/30 p-3 space-y-3"><h3 className="font-bold text-emerald-800 dark:text-emerald-200">{preCompetition?'Waiting for a court':'Ready to go'} · {queue.filter(m=>m.ready).length} matches</h3><div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">{queue.filter(m=>m.ready).map(m=><QueueCard key={m.id} match={m} playerMap={playerMap} preCompetition={preCompetition}/>)}</div></section>}
        {afterCourtAllocation}
        <h3 className="font-semibold">Upcoming rounds · {queue.filter(m=>!m.ready).length} waiting</h3>
        {[...new Set(queue.filter(m=>!m.ready).map(m=>m.round))].sort((a,b)=>a-b).map(r=><section key={r} className={cn("rounded-xl border p-3 space-y-3",roundColour(r))}><h4 className="font-bold">Round {r} · {queue.filter(m=>m.round===r&&!m.ready).length} waiting</h4><div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3">{queue.filter(m=>m.round===r&&!m.ready).map(m=><QueueCard key={m.id} match={m} playerMap={playerMap}/>)}</div></section>)}
      </section>}
      {!dynamic&&beforeCourtAllocation}
      {!dynamic&&afterCourtAllocation}
      {!dynamic && <>
      {/* Rounds */}
      {displayRounds.map(round => (
        <motion.div key={round.roundNumber} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          <div className="flex items-center gap-2 mb-2">
            <div className="w-6 h-6 rounded-lg bg-primary/10 flex items-center justify-center">
              <span className="text-[10px] font-bold text-primary">{round.roundNumber}</span>
            </div>
            <span className="text-sm font-semibold text-foreground">Round {round.roundNumber}</span>
            {round.bench?.length > 0 && (
              <div className="flex items-center gap-1 ml-auto">
                <Users className="w-3 h-3 text-muted-foreground" />
                <span className="text-[10px] text-muted-foreground">Bench: {round.bench.map(id => playerMap[id] || id).join(', ')}</span>
              </div>
            )}
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            {round.courts.map(court => (
              <FixtureCourtCard
                key={court.courtNumber}
                court={court}
                dynamic={dynamic}
                roundNumber={round.roundNumber}
                playerMap={playerMap}
                editingPlayerId={editingPlayerId}
                onReplacePlayer={onReplacePlayer}
              />
            ))}
          </div>
        </motion.div>
      ))}

      {rounds.length > 1 && (
        <Button variant="ghost" size="sm" className="w-full text-xs text-muted-foreground gap-1" onClick={() => setShowAll(s => !s)}>
          {showAll ? <><ChevronUp className="w-3.5 h-3.5" /> Show less</> : <><ChevronDown className="w-3.5 h-3.5" /> Show all {rounds.length} rounds</>}
        </Button>
      )}
      </>}
    </div>
  );
}