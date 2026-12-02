import React, { useState } from 'react';
import TournivalMatchClock from './TournivalMatchClock';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Trophy, Check, Swords } from 'lucide-react';
import { cn } from '@/lib/utils';
import { motion } from 'framer-motion';
import { validateTournivalScore } from '@/lib/tournivalEngine';

const STAGE_ORDER = ['QF', 'SF'];
const STAGE_LABELS = { QF: 'Quarter-Finals', SF: 'Semi-Finals', Final: 'Final', '3rd': '3rd/4th Playoff' };

function KnockoutMatch({ match, isAdmin, onSaveResult, onStartMatch, matchFormat, court }) {
  const [scores,setScores]=useState([String(match.result?.scoreA??''),String(match.result?.scoreB??'')]);
  const [editing,setEditing]=useState(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const result=match.result, started=match.actualMatchStartedAt!=null;
  const valid=scores.every(v=>v!=='')&&validateTournivalScore(...scores,matchFormat).valid;
  const winner=(!editing&&result?.winner)||(valid?(Number(scores[0])>Number(scores[1])?'A':'B'):null);
  const run=async fn=>{if(busy)return;setBusy(true);setError('');try{await fn()}catch(e){setError(e.message)}finally{setBusy(false)}};
  return <article className="glass rounded-xl overflow-hidden border">
    <header className={cn('p-3 text-white flex justify-between',match.stage==='Final'?'bg-yellow-500 !text-slate-950':match.stage==='3rd'?'bg-amber-800':result?'bg-slate-600':started?'bg-green-700':'bg-amber-600')}><strong>Court {court} · {match.label}</strong><span className={cn('rounded px-2 py-0.5 text-xs font-bold text-white',result?'bg-slate-700':started?'bg-green-700':'bg-amber-700')}>{result?'COMPLETE':started?'IN PLAY':'AWAITING START'}</span></header>
    <div className="p-3 space-y-3">
    <TournivalMatchClock startedAt={match.actualMatchStartedAt} finishedAt={match.finishedAt}/>
    {[match.pair1,match.pair2].map((pair,i)=><div key={i} className={cn('grid grid-cols-[minmax(0,1fr)_72px] items-center gap-2 rounded-lg p-2',winner===(i?'B':'A')?'bg-green-100 text-green-900 border border-green-500':'bg-secondary')}>
      <div><p className="text-xs">Pair {i+1} · Seed {pair?.seed}</p><p className="font-bold">{pair?.player1.name}</p><p className="font-bold">{pair?.player2.name}</p>{winner===(i?'B':'A')&&<p className="text-xs font-bold flex gap-1"><Trophy size={14}/> WINNERS</p>}</div>
      {result&&!editing?<strong className="text-xl text-center">{i?result.scoreB:result.scoreA}</strong>:<Input aria-label={'Pair '+(i+1)+' score'} type="text" inputMode="numeric" maxLength={2} value={scores[i]} disabled={!isAdmin||(!started&&!editing)||busy} onChange={e=>{const v=e.target.value;if(/^\d{0,2}$/.test(v)&&(v===''||Number(v)<=(matchFormat==='first_11_by1'?11:99)))setScores(old=>old.map((x,j)=>i===j?v:x))}} className="h-12 text-lg font-bold text-center"/>}
    </div>)}
    {isAdmin&&!result&&(!started?<Button className="w-full" disabled={busy} onClick={()=>run(()=>onStartMatch(match.id,court))}>Start Match</Button>:<Button className="w-full" disabled={!valid||busy} onClick={()=>run(()=>onSaveResult(match.id,{scoreA:Number(scores[0]),scoreB:Number(scores[1]),winner}))}>Save Score &amp; End Match</Button>)}
    {result&&<p className="text-green-700 font-semibold text-sm">✓ Result confirmed</p>}
    {isAdmin&&result&&(!editing?<Button variant="outline" onClick={()=>{setScores([String(result.scoreA),String(result.scoreB)]);setEditing(true)}}>Edit Score</Button>:<div className="flex gap-2"><Button disabled={!valid||busy} onClick={()=>run(async()=>{await onSaveResult(match.id,{scoreA:Number(scores[0]),scoreB:Number(scores[1]),winner});setEditing(false)})}>Confirm correction</Button><Button variant="outline" onClick={()=>setEditing(false)}>Cancel</Button></div>)}{error&&<p role="alert">{error}</p>}
    </div></article>;
}

export default function TournivalKnockout({ knockoutState, isAdmin, onSaveResult, onStartMatch, matchFormat }) {
  if (!knockoutState) return null;

  const { pairs, bracket, currentStage } = knockoutState;

  // Group bracket by stage
  const stageMatches = {};
  for (const match of bracket) {
    if (!stageMatches[match.stage]) stageMatches[match.stage] = [];
    stageMatches[match.stage].push(match);
  }

  const bronzeMatch = bracket.find(m => m.stage === "3rd" && m.result);
  const bronze = bronzeMatch && (bronzeMatch.result.winner === "A" ? bronzeMatch.pair1 : bronzeMatch.pair2);
  // Find champion
  const finalMatch = bracket.find(m => m.stage === 'Final' && m.result);
  const champion = finalMatch
    ? (finalMatch.result.winner === 'A' ? finalMatch.pair1 : finalMatch.pair2)
    : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="glass rounded-xl p-4 flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-yellow-500/20 flex items-center justify-center">
          <Trophy className="w-5 h-5 text-yellow-400" />
        </div>
        <div>
          <p className="text-sm font-bold text-foreground">Cup Matches</p>
          <p className="text-xs text-muted-foreground">{pairs.length} pairs · {currentStage}</p>
        </div>
      </div>

      {/* Pairs list */}
      <div className="glass rounded-xl p-4">
        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Seeded Pairs</p>
        <div className="space-y-2">
          {pairs.map((pair, i) => (
            <div key={i} className="flex items-center gap-3 text-xs">
              <Badge variant="outline" className="text-[10px] shrink-0">S{pair.seed}</Badge>
              <span className="text-foreground flex-1 truncate">
                {pair.player1.name} & {pair.player2.name}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Stages */}
      {STAGE_ORDER.map(stage => {
        const matches = stageMatches[stage];
        if (!matches) return null;
        return (
          <motion.div key={stage} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
            <p className={cn("text-sm font-bold mb-3 border-l-4 pl-2", {QF:"border-blue-600",SF:"border-violet-600",Final:"border-yellow-500","3rd":"border-amber-800"}[stage])}>{STAGE_LABELS[stage]}</p>
            <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
              {matches.map((match,i) => (
                <KnockoutMatch
                  key={match.id}
                  match={match}
                  isAdmin={isAdmin}
                  onSaveResult={onSaveResult}
                  onStartMatch={onStartMatch}
                  court={match.court|| (stage==="3rd"?2:i+1)}
                  matchFormat={matchFormat}
                />
              ))}
            </div>
          </motion.div>
        );
      })}

      {(stageMatches.Final || stageMatches['3rd']) && <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {['Final','3rd'].map(stage=>stageMatches[stage]?.map((match,i)=><section key={match.id}>
          <p className={cn("text-sm font-bold mb-3 border-l-4 pl-2",stage==='Final'?'border-yellow-500':'border-amber-800')}>{stage==='Final'?'Final — Gold / Silver':'Bronze medal playoff'}</p>
          <KnockoutMatch match={match} isAdmin={isAdmin} onSaveResult={onSaveResult} onStartMatch={onStartMatch} court={match.court||(stage==='3rd'?2:i+1)} matchFormat={matchFormat}/>
        </section>))}
      </div>}
      {champion && <section data-testid="tournival-podium" className="glass rounded-xl p-4">
        <h3 className="font-bold text-center mb-4">Final medal winners</h3>
        <div className="grid grid-cols-3 gap-2 items-end text-center">
        {[["Silver",finalMatch.result.winner==="A"?finalMatch.pair2:finalMatch.pair1,"bg-slate-400 h-24",2],["Gold",champion,"bg-yellow-500 h-32",1],["Bronze",bronze,"bg-amber-700 h-16",3]].map(([label,pair,style,rank])=><div key={label}><p className="font-bold">{label}</p><p className="font-semibold text-sm">{pair?.player1.name||"Pending"}</p><p className="font-semibold text-sm">{pair?.player2.name}</p><div className={cn("rounded-t-lg flex items-center justify-center text-white text-3xl font-bold mt-2",style)}>{rank}</div></div>)}
        </div></section>}
    </div>
  );
}