import React from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Trophy, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { motion } from 'framer-motion';

const medals = ['🥇', '🥈', '🥉'];

// Read-only table for formats whose published data includes games, wins and difference.
export function QualificationStandingsTable({leaderboard,earlyQualification=false,accentColor}){
 const num=(value,signed=false)=> (signed&&value>0?'+':'')+String(value);
 // Display the raw totals (and exact per-game fractions) without determining or changing ranks.
 return <section aria-label="Qualification standings" className="overflow-hidden rounded-xl border bg-card">
  <header className="space-y-1 px-3 py-3 text-white sm:px-5" style={{backgroundColor:accentColor||'#0c3769'}}>
   <h2 className="text-xl font-black">Qualification standings</h2>
   <p className="text-sm">{earlyQualification?'Qualification ended early. Rankings use wins and point difference per game.':'Standings from confirmed qualification scores.'}</p>
  </header>
  <table className="w-full table-fixed text-left text-sm">
   <thead className="border-b bg-muted text-xs text-foreground">
    <tr>
     <th scope="col" className="w-9 py-2 text-center" aria-label="Rank">#</th>
     <th scope="col" className="p-2">Player</th>
     <th scope="col" className="w-12 py-2 text-center">Played</th>
     <th scope="col" className={(earlyQualification?'w-16':'w-12')+' py-2 text-center'}>{earlyQualification?'Win rate':'Wins'}</th>
     <th scope="col" className={(earlyQualification?'w-16':'w-14')+' py-2 text-center'}>{earlyQualification?'Diff / game':'Pt diff'}</th>
    </tr>
   </thead>
   <tbody className="divide-y">
    {leaderboard.map((row,i)=>{
      const ranked=row.played>0,rate=earlyQualification&&ranked;
      return <tr key={row.id} className={ranked&&i===0?'bg-primary/10':i%2?'bg-muted/40':''}>
       <td className="py-2.5 text-center font-bold tabular-nums">{ranked?i+1:'—'}</td>
       <th scope="row" className="px-2 py-2.5 font-semibold break-words">{row.name}</th>
       <td className="py-2.5 text-center tabular-nums">{row.played}</td>
       <td className="py-2.5 text-center font-semibold tabular-nums">{rate?row.wins+'/'+row.played:ranked?row.wins:'—'}</td>
       <td className="py-2.5 text-center tabular-nums">{rate?num(row.diff,true)+'/'+row.played:ranked?num(row.diff,true):'—'}</td>
      </tr>;
    })}
   </tbody>
  </table>
  {!leaderboard.some(row=>row.played>0)&&<p className="px-3 py-2 text-sm text-muted-foreground">Waiting for the first confirmed scores.</p>}
 </section>;
}

export default function TournivalLeaderboard({ leaderboard, onCreateKnockout, isAdmin, groupStageComplete, qualificationReview, previewKnockout=false }) {
  const [reviewed,setReviewed]=React.useState(null);
  const [preferences,setPreferences]=React.useState({});
  const [saving,setSaving]=React.useState(false);
  const [saveError,setSaveError]=React.useState('');
  const signature=JSON.stringify(leaderboard);
  React.useEffect(()=>setPreferences({}),[signature]);
  return (
    <div className="space-y-4">
      {/* Header card */}
      <div className="glass rounded-xl p-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-yellow-500/20 flex items-center justify-center">
            <Trophy className="w-5 h-5 text-yellow-400" />
          </div>
          <div>
            <p className="text-sm font-bold text-foreground">Live Standings</p>
            <p className="text-xs text-muted-foreground">Points → Difference → Points For → Seed</p>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="glass rounded-xl overflow-hidden">
        {/* Header row */}
        <div className="grid grid-cols-[2rem_minmax(0,1fr)_2rem_2rem_2rem_2.5rem_2.5rem_2.5rem] gap-1 px-4 py-2 border-b border-border text-[10px] font-medium text-muted-foreground uppercase tracking-wider">
          <span>#</span>
          <span>Player</span>
          <span className="text-center">P</span>
          <span className="text-center">W</span>
          <span className="text-center">L</span>
          <span className="text-center">PF</span><span className="text-center">Diff</span>
          <span className="text-right">Pts</span>
        </div>

        <div className="divide-y divide-border/50">
          {leaderboard.map((p, i) => (
            <motion.div
              key={p.id}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.03 }}
              className={cn(
                'grid grid-cols-[2rem_minmax(0,1fr)_2rem_2rem_2rem_2.5rem_2.5rem_2.5rem] gap-1 px-4 py-3 items-center hover:bg-secondary/50 transition-colors',
                i === 0 && 'bg-primary/5'
              )}
            >
              <span className={cn('text-xs font-bold', i < 3 ? 'text-lg leading-none' : 'text-muted-foreground')}>
                {i < 3 ? medals[i] : i + 1}
              </span>
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-6 h-6 rounded-full bg-primary/10 flex items-center justify-center text-[10px] font-bold text-primary shrink-0">
                  {(p.name || '?')[0]}
                </div>
                <span className="text-xs font-medium text-foreground truncate">{p.name}</span>
              </div>
              <span className="text-xs text-muted-foreground text-center">{p.played}</span>
              <span className="text-xs text-primary font-semibold text-center">{p.wins}</span>
              <span className="text-xs text-muted-foreground text-center">{p.losses}</span>
              <span className="text-xs text-foreground text-center">{p.pf}</span>
              <span className="text-xs text-center">{p.diff}</span><div className="flex justify-end">
                <Badge className={cn('text-[10px] px-1.5 py-0', i === 0 ? 'bg-primary/20 text-primary' : 'bg-secondary text-secondary-foreground')}>
                  {p.points}
                </Badge>
              </div>
            </motion.div>
          ))}
        </div>
      </div>

      {/* Create knockout */}
      {isAdmin && groupStageComplete && qualificationReview && <div className="glass rounded-xl p-4 space-y-3"><p className="font-bold">Qualification complete — {qualificationReview.completed}/{qualificationReview.total} matches</p><Button variant="outline" onClick={()=>setReviewed(signature)}>Validate qualification results</Button>{reviewed===signature&&<div role="status"><p>{qualificationReview.errors.length?qualificationReview.errors.join("; "):"Scores and match counts validated. Review the top "+qualificationReview.limit+" players."}</p>{qualificationReview.ties.length>0&&<p className={qualificationReview.errors.length?"text-amber-600":"text-green-700"}>{qualificationReview.errors.length?"Ranking ties require review.":"Ranking ties automatically resolved."} {qualificationReview.ties.map(t=>t.names.join(" / ")+" (positions "+t.from+"–"+t.to+")"+(t.cutoff?" — qualification cutoff":"")).join("; ")}</p>}</div>}</div>}
      {isAdmin && groupStageComplete && qualificationReview?.ties.map(t=><div key={t.ids.join('|')} className="glass rounded-xl p-3 space-y-2"><p className="font-semibold">Tied positions {t.from}–{t.to}{t.cutoff?' — qualification cutoff':''}</p><label className="text-sm">Optional host preference<select className="block w-full min-h-12 border rounded bg-background" value={preferences[t.ids.join('|')]||''} onChange={e=>setPreferences(p=>({...p,[t.ids.join('|')]:e.target.value}))}><option value="">Automatic — {t.names[0]} first</option>{t.ids.map((id,i)=><option key={id} value={id}>{t.names[i]} first</option>)}</select></label></div>)}
      {isAdmin && groupStageComplete && qualificationReview && !qualificationReview.errors.length && (
        <Button
          className="w-full bg-primary text-primary-foreground hover:bg-primary/90 gap-2 h-12"
          disabled={saving}
          onClick={async()=>{setSaving(true);setSaveError('');try{await onCreateKnockout(preferences);}catch(e){setSaveError(e.message||'Unable to create the draw. Try again.');}finally{setSaving(false);}}}
        >
          <Trophy className="w-4 h-4" /> {previewKnockout?'Preview knockout draw':'Confirm & Generate Knockout Draw'}
          <ChevronRight className="w-4 h-4" />
        </Button>
      )}
      {saveError&&<p role="alert">{saveError}</p>}
    </div>
  );
}