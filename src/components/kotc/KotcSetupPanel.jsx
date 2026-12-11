import React from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select,SelectContent,SelectItem,SelectTrigger,SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Crown,Play,Settings2,ListOrdered,Users,CheckCircle2,GripVertical } from 'lucide-react';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';

const seedingLabel={roster:'Roster order',manual:'Manual ranking',dupr:'Genuine DUPR',previous_kotc:'Previous KOTC'};
const drawLabel={balanced:'Balanced Ranking',pure_random:'Pure Random',strict:'Strict Ranking'};

export default function KotcSetupPanel({
  players,courts,requiredBench,
  venueCourts,setVenueCourts,courtStartNumber,setCourtStartNumber,duration,setDuration,
  scoringMode,setScoringMode,playMinutes,setPlayMinutes,scoreTarget,setScoreTarget,winByTwo,setWinByTwo,
  testMode,setTestMode,canUseTestMode=false,sandboxMode=false,
  countsTowardLeaderboard,setCountsTowardLeaderboard,
  seedingSource,applySeedingSource,drawMethod,setDrawMethod,kotcAggregates,
  rankingOpen,setRankingOpen,rankingSaveState='idle',orderedPlayers,setPlayerOrder,setSeedingSource,
  benchIds,toggleBench,creating,createSession,
  competitionMode='kotc', extraSessionControls=null, minimumPlayers=4,
}){
  const rr=competitionMode==='round-robin';
  // An uneven roster is normal KOTC operation, never a setup lock. If the host has not
  // explicitly chosen the full Round 1 bench, the session creator auto-selects the
  // required remainder from the current player order.
  const benchReady=true;
  const selectedRemaining=Math.max(0,requiredBench-benchIds.length);
  const scoringSummary=scoringMode==='first_court_to_target'?'First court to 11 · all courts stop · serving wins ties':scoringMode==='timed'?`${playMinutes} min timed rounds`:`First to ${scoreTarget}${winByTwo?' · win by 2':' · win by 1'}`;
  return <div className="space-y-5" data-testid="kotc-setup">
    <header className="glass rounded-2xl p-5 sm:p-6 border border-primary/15">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start gap-3"><div className="rounded-xl bg-primary/10 p-2.5"><Crown className="w-6 h-6 text-yellow-400"/></div><div><p className="text-[10px] uppercase tracking-[.22em] text-primary font-bold">{rr?'Round Robin':'King of the Court'}</p><h2 className="text-xl sm:text-2xl font-bold mt-1">Set up tonight’s session</h2><p className="text-sm text-muted-foreground mt-1">{rr?'Confirm court and score settings, then review the Round Robin fixtures.':'Confirm the hall settings, decide the Round 1 draw and choose the bench. You can review the actual courts before anything starts.'}</p></div></div>
        <div className="flex flex-wrap gap-2 sm:justify-end"><Badge variant="outline" className="text-sm">{players.length} players</Badge><Badge variant="outline" className="text-sm">{courts} court{courts===1?'':'s'}</Badge><Badge variant="outline" className="text-sm">{requiredBench} bench</Badge></div>
      </div>
    </header>

    <div className="grid lg:grid-cols-[minmax(0,1fr)_320px] gap-4 items-start">
      <div className="space-y-4 min-w-0">
        <section className="glass rounded-2xl p-4 sm:p-5" data-testid="kotc-setup-session-settings">
          <div className="flex items-start gap-3 mb-4"><div className="rounded-lg bg-secondary p-2"><Settings2 className="w-4 h-4"/></div><div><p className="font-semibold">1 · Session settings</p><p className="text-xs text-muted-foreground mt-0.5">The essentials for this hall and tonight’s scoring.</p></div></div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div><Label>Venue courts</Label><Input className="mt-1 min-h-11" type="number" min="1" max="20" value={venueCourts} onChange={e=>setVenueCourts(e.target.value)}/></div>
            <div><Label>First physical court number</Label><Input data-testid="kotc-court-start" className="mt-1 min-h-11" type="number" min="1" max="20" value={courtStartNumber} onChange={e=>setCourtStartNumber(e.target.value)}/><p className="text-xs text-muted-foreground mt-1">{rr?'For Courts 3 and 4, enter 3 and set venue courts to 2.':'For Courts 3 and 4, enter 3 and set venue courts to 2. The first assigned court remains King Court.'}</p></div>
            <div><Label>Hall / session duration</Label><div className="relative mt-1"><Input aria-label="Hall / session duration" className="min-h-11 pr-14" type="number" min="15" value={duration} onChange={e=>setDuration(e.target.value)}/><span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">min</span></div></div>
            <div><Label>Scoring</Label><Select value={scoringMode} onValueChange={setScoringMode}><SelectTrigger className="mt-1 min-h-11"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="timed">Timed rounds</SelectItem>{rr?<SelectItem value="first_to">First to 11 per match</SelectItem>:<SelectItem value="first_court_to_target">First court to 11 · All courts stop</SelectItem>}</SelectContent></Select></div>
            {scoringMode==='first_court_to_target'?<div className="text-sm rounded-lg border p-3">First court to 11, win by 1. All courts stop at the whistle; tied courts use the serving team.</div>:scoringMode==='timed'?<div><Label>Round duration</Label><div className="relative mt-1"><Input className="min-h-11 pr-14" type="number" min="1" value={playMinutes} onChange={e=>setPlayMinutes(e.target.value)}/><span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">min</span></div></div>:<><div><Label>Score target</Label><Input className="mt-1 min-h-11" type="number" min="1" disabled={rr} value={scoreTarget} onChange={e=>setScoreTarget(e.target.value)}/></div><div><Label>Winning margin</Label><Select value={winByTwo?'2':'1'} onValueChange={v=>setWinByTwo(v==='2')}><SelectTrigger className="mt-1 min-h-11"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="1">Win by 1</SelectItem><SelectItem value="2">Win by 2</SelectItem></SelectContent></Select></div></>}
          </div>
          {extraSessionControls}
          {canUseTestMode&&<label className={`mt-4 flex items-start gap-3 rounded-xl border p-3 cursor-pointer ${testMode?'border-amber-400/50 bg-amber-500/10':'border-border bg-secondary/20'}`}>
            <input data-testid="kotc-test-mode" type="checkbox" className="mt-1" checked={testMode} onChange={e=>setTestMode(e.target.checked)} />
            <span><span className="text-sm font-semibold">Super Admin Test mode</span><span className="block text-[11px] text-muted-foreground mt-0.5">Diagnostic only. Excludes this session from KOTC history and enables local Fill Test Scores controls. Session hosts never see this option.</span></span>
          </label>}
          {!rr&&<label className={`mt-4 flex items-start gap-3 rounded-xl border p-3 ${testMode||sandboxMode?'opacity-60':'cursor-pointer'} ${countsTowardLeaderboard&&!testMode&&!sandboxMode?'border-primary/30 bg-primary/5':'border-border bg-secondary/20'}`}>
            <input data-testid="kotc-counts-leaderboard" type="checkbox" className="mt-1 h-4 w-4 accent-primary" checked={!testMode&&!sandboxMode&&countsTowardLeaderboard===true} disabled={testMode||sandboxMode} onChange={e=>setCountsTowardLeaderboard(e.target.checked)} />
            <span><span className="text-sm font-semibold">Counts toward club leaderboard</span><span className="block text-[11px] text-muted-foreground mt-0.5">Turn this on only for an official club competition. Test mode is always excluded.</span></span>
          </label>}
        </section>

        {!rr&&<section className="glass rounded-2xl p-4 sm:p-5" data-testid="kotc-setup-round1">
          <div className="flex items-start gap-3 mb-4"><div className="rounded-lg bg-secondary p-2"><ListOrdered className="w-4 h-4"/></div><div><p className="font-semibold">2 · Round 1 setup</p><p className="text-xs text-muted-foreground mt-0.5">Choose how the starting order is built and how that order is distributed across courts.</p></div></div>
          <div className="grid sm:grid-cols-2 gap-4">
            <div><Label>Starting order</Label><Select value={seedingSource} onValueChange={applySeedingSource}><SelectTrigger className="mt-1 min-h-11" data-testid="kotc-seeding-source"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="roster">Roster order</SelectItem><SelectItem value="manual">Manual ranking</SelectItem>{!sandboxMode&&<><SelectItem value="dupr">Genuine DUPR</SelectItem><SelectItem value="previous_kotc">Previous KOTC performance</SelectItem></>}</SelectContent></Select><p className="text-[11px] text-muted-foreground mt-1.5">{sandboxMode?'Dummy guests use roster order or a manual test order only.':'This sets the starting order only. RallyHub does not invent ratings.'}</p></div>
            <div><Label>Round 1 draw</Label><Select value={drawMethod} onValueChange={setDrawMethod}><SelectTrigger className="mt-1 min-h-11" data-testid="kotc-draw-method"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="balanced">Balanced Ranking</SelectItem><SelectItem value="pure_random">Pure Random</SelectItem><SelectItem value="strict">Strict Ranking</SelectItem></SelectContent></Select><p className="text-[11px] text-muted-foreground mt-1.5">Balanced Ranking uses your 1-to-N order to spread strength across the courts and, where possible, pairs the strongest player with the weakest in that court. Strict Ranking keeps the strongest four together, then the next four, and so on.</p></div>
          </div>
          {!sandboxMode&&seedingSource==='dupr'&&players.some(p=>p.dupr_rating==null)&&<div className="rounded-lg border border-amber-400/30 bg-amber-500/10 p-2.5 text-xs text-amber-600 mt-3">{players.filter(p=>p.dupr_rating==null).length} player{players.filter(p=>p.dupr_rating==null).length===1?' has':'s have'} no genuine DUPR rating. They stay below rated players rather than receiving a made-up value.</div>}
          {!sandboxMode&&seedingSource==='previous_kotc'&&kotcAggregates.length===0&&<div className="rounded-lg border border-amber-400/30 bg-amber-500/10 p-2.5 text-xs text-amber-600 mt-3">No previous KOTC history is stored for this roster yet. Choose Roster order, Manual ranking or Genuine DUPR.</div>}
          <Button type="button" variant="outline" className="w-full justify-between min-h-11 mt-4" onClick={()=>setRankingOpen(v=>!v)}><span>Review player order <span className="text-muted-foreground">({players.length})</span></span><span className="text-xs text-muted-foreground">{rankingOpen?'Hide':'Show'}</span></Button>
          {rankingOpen&&<div className="mt-3 rounded-xl border bg-secondary/15 overflow-hidden">
            <div className="px-3 py-2 border-b bg-secondary/30 flex flex-wrap items-center justify-between gap-2"><div><p className="text-xs font-semibold">Current starting order</p><p className="text-[10px] text-muted-foreground">Drag players into 1-to-N order. Changes are saved automatically so you can leave setup and come back later.</p></div><div className="flex items-center gap-2"><Badge variant="outline">{seedingLabel[seedingSource]||seedingSource}</Badge><Badge data-testid="kotc-ranking-save-state" variant="outline" className={rankingSaveState==='error'?'text-destructive':rankingSaveState==='saving'?'text-amber-600':'text-green-600'}>{rankingSaveState==='saving'?'Saving…':rankingSaveState==='error'?'Save failed':'Saved ✓'}</Badge></div></div>
            <DragDropContext onDragEnd={result=>{if(!result.destination||result.destination.index===result.source.index)return;setSeedingSource('manual');setPlayerOrder(current=>{const next=[...current];const [moved]=next.splice(result.source.index,1);next.splice(result.destination.index,0,moved);return next;});}}>
              <Droppable droppableId="kotc-player-ranking">
                {provided=><div ref={provided.innerRef} {...provided.droppableProps} className="max-h-[420px] overflow-y-auto divide-y" data-testid="kotc-player-order">
                  {orderedPlayers.map((p,i)=><Draggable key={p.id} draggableId={String(p.id)} index={i}>
                    {(dragProvided,snapshot)=><div ref={dragProvided.innerRef} {...dragProvided.draggableProps} className={`flex items-center gap-2 px-3 py-2.5 ${snapshot.isDragging?'bg-primary/10 shadow-lg':''}`} data-testid={`kotc-player-order-${i+1}`}>
                      <div role="button" tabIndex={0} {...dragProvided.dragHandleProps} data-testid={`kotc-ranking-drag-${p.id}`} aria-label={`Drag ${p.full_name} to change ranking`} className="w-9 h-9 -ml-1 rounded-md flex items-center justify-center text-muted-foreground hover:bg-secondary touch-none"><GripVertical className="w-5 h-5"/></div>
                      <span className="w-8 h-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center text-xs font-bold shrink-0">{i+1}</span>
                      <span className="flex-1 text-sm font-medium min-w-0 truncate">{p.full_name}</span>
                      {p.dupr_rating!=null&&<Badge variant="outline" className="hidden sm:inline-flex">DUPR {Number(p.dupr_rating).toFixed(2)}</Badge>}
                    </div>}
                  </Draggable>)}
                  {provided.placeholder}
                </div>}
              </Droppable>
            </DragDropContext>
          </div>}
        </section>}

        {!rr&&requiredBench>0&&<section className="glass rounded-2xl p-4 sm:p-5" data-testid="kotc-setup-bench">
          <div className="flex items-start justify-between gap-3 mb-4"><div className="flex items-start gap-3"><div className="rounded-lg bg-secondary p-2"><Users className="w-4 h-4"/></div><div><p className="font-semibold">3 · Choose Round 1 bench</p><p className="text-xs text-muted-foreground mt-0.5">Choose exactly {requiredBench}. You can still swap the proposed Round 1 courts before starting.</p></div></div><Badge variant={benchReady?'default':'outline'}>{benchIds.length}/{requiredBench}</Badge></div>
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-2">{players.map(p=>{const selected=benchIds.includes(p.id);return <button type="button" key={p.id} onClick={()=>toggleBench(p.id)} aria-pressed={selected} className={`min-h-11 text-left rounded-lg border px-3 py-2.5 text-sm font-medium transition-colors ${selected?'border-primary bg-primary/10 ring-1 ring-primary/20':'border-border hover:bg-secondary/40'}`}><span className="flex items-center justify-between gap-2"><span className="truncate">{p.full_name}</span>{selected&&<span className="text-primary font-bold">✓</span>}</span></button>})}</div>
        </section>}
      </div>

      <aside className="lg:sticky lg:top-4" data-testid="kotc-setup-summary">
        <div className="glass rounded-2xl p-4 sm:p-5 border border-primary/20 space-y-4">
          <div><p className="text-[10px] uppercase tracking-[.2em] text-primary font-bold">Ready check</p><h3 className="text-lg font-bold mt-1">{rr?'Create Round Robin draw':'Create Round 1'}</h3><p className="text-xs text-muted-foreground mt-1">{rr?'Review the fixtures before calling any matches.':'RallyHub will generate the proposed courts next. You will review them before the timer starts.'}</p></div>
          <div className="rounded-xl bg-secondary/30 divide-y text-sm">
            <div className="flex justify-between gap-3 p-2.5"><span className="text-muted-foreground">Players</span><strong>{players.length}</strong></div>
            <div className="flex justify-between gap-3 p-2.5"><span className="text-muted-foreground">Active courts</span><strong>{courts}</strong></div>
            <div className="flex justify-between gap-3 p-2.5"><span className="text-muted-foreground">Bench</span><strong>{requiredBench}</strong></div>
            <div className="flex justify-between gap-3 p-2.5"><span className="text-muted-foreground">Scoring</span><strong className="text-right">{scoringSummary}</strong></div>
            {!rr&&<><div className="flex justify-between gap-3 p-2.5"><span className="text-muted-foreground">Starting order</span><strong className="text-right">{seedingLabel[seedingSource]||seedingSource}</strong></div>
            <div className="flex justify-between gap-3 p-2.5"><span className="text-muted-foreground">Draw</span><strong>{drawLabel[drawMethod]||drawMethod}</strong></div></>}
            {canUseTestMode&&<div className="flex justify-between gap-3 p-2.5"><span className="text-muted-foreground">Mode</span><strong className={testMode?'text-amber-600':''}>{testMode?'TEST · excluded':'Live'}</strong></div>}
          </div>
          <div className="rounded-lg border border-green-500/20 bg-green-500/10 p-3 flex gap-2"><CheckCircle2 className="w-4 h-4 text-green-600 shrink-0 mt-0.5"/><div><p className="text-xs font-semibold text-green-700">Ready to create the draw</p><p className="text-[10px] text-muted-foreground mt-0.5">{requiredBench>0&&selectedRemaining>0?`RallyHub will automatically bench ${selectedRemaining} more player${selectedRemaining===1?'':'s'} from the current order. `:''}{rr?'Nothing starts until a host calls a match onto a court.':'Nothing starts until you review Round 1 and press Start Round 1.'}</p></div></div>
          <Button data-testid="kotc-create-session" className="w-full min-h-12 text-base" onClick={createSession} disabled={creating||players.length<minimumPlayers}><Play className="w-4 h-4 mr-2"/>{rr?'Create Round Robin draw':creating?'Creating Round 1…':'Create Round 1'}</Button>
        </div>
      </aside>
    </div>
  </div>;
}
