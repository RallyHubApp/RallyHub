import {personDisplayName,displayNameMap} from '@/lib/personDisplayName.mjs';
import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Shuffle, RotateCcw, Check, Lock, Unlock, GripVertical, ArrowDownAZ, ChevronUp, ChevronDown } from 'lucide-react';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';
import { cn } from '@/lib/utils';

const validSeed=(value,max)=>value===''||(/^[0-9]+$/.test(value)&&Number(value)>=1&&Number(value)<=max);

function SeedNumberInput({ name, position, max, onMove, onValidity, compact }) {
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState(false);
  const commit = () => {
    if (draft === null) return;
    if (draft === '') { setError(false); setDraft(null); return; }
    const next = Number(draft);
    if (!validSeed(draft,max)) {
      setError(true);
      return;
    }
    setDraft(null);
    setError(false);
    onMove(next - 1);
  };
  return <label className="flex flex-col items-center whitespace-nowrap text-[10px] font-medium">
    <span className={compact?'sr-only':undefined}>Seed no.</span>
    <input type="text" inputMode="numeric" autoComplete="off"
      className={cn("rounded border bg-background text-center text-base",compact?"h-11 w-11":"h-9 w-12")}
      aria-label={'Seed number for ' + name} aria-invalid={error}
      placeholder="—" value={draft ?? position}
      onFocus={e => e.currentTarget.select()}
      onChange={e => { setDraft(e.target.value); setError(false); onValidity?.(validSeed(e.target.value,max)); }}
      onBlur={commit}
      onKeyDown={e => {
        if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
        if (e.key === 'Escape') { e.preventDefault(); setDraft(null); setError(false); onValidity?.(true); }
      }}/>
    {error && <span role="alert" className="text-destructive">Use 1–{max}</span>}
  </label>;
}

export default function TournivalSeedOrder({
  orderedPlayers,
  locked,
  confirmed,
  confirming=false,
  confirmError='',
  isAdmin,
  onReorder,
  onSortByRanking,
  onRandomise,
  onReset,
  onConfirm,
  onUnlock,
  manualAssigned,
  manuallyReady=true,
  quickSave=false,
  compactRows=false,
}) {
  const [invalidSeeds, setInvalidSeeds]=useState({});
  const movePlayer = (from, to) => {
    if (locked || confirming || !isAdmin || to < 0 || to >= orderedPlayers.length || (from === to && !manualAssigned)) return;
    const next = [...orderedPlayers];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    if (manualAssigned) onReorder(next.map(p => p.id), moved.id);
    else onReorder(next.map(p => p.id));
  };
  const handleDragEnd = (result) => {
    if (!result.destination || locked || confirming || !isAdmin) return;
    const next = [...orderedPlayers];
    const [moved] = next.splice(result.source.index, 1);
    next.splice(result.destination.index, 0, moved);
    if (manualAssigned) onReorder(next.map(p => p.id), moved.id);
    else onReorder(next.map(p => p.id));
  };

  return (
    <div className={cn("glass rounded-xl space-y-4",compactRows?"p-2 sm:p-5":"p-5")}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-foreground">Seed Order</h3>
            {locked ? (
              <Badge className="bg-primary/10 text-primary gap-1"><Lock className="w-3 h-3" /> Seed order locked</Badge>
            ) : confirmed ? (
              <Badge className="bg-accent/10 text-accent">Confirmed</Badge>
            ) : (
              <Badge variant="outline">Not confirmed</Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-1">Rank all {orderedPlayers.length} players. {manualAssigned ? 'Drag, use the arrows, or type a seed number and tab or tap away. Moving a player shifts the other positions.' : 'Drag, use the arrows, or choose a position.'}</p>
        </div>

        {isAdmin && !locked && !confirming && !manualAssigned && (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" className="text-xs gap-1" onClick={onSortByRanking}>
              <ArrowDownAZ className="w-3 h-3" /> Sort by ranking
            </Button>
            <Button variant="outline" size="sm" className="text-xs gap-1" onClick={onRandomise}>
              <Shuffle className="w-3 h-3" /> Randomise
            </Button>
            <Button variant="outline" size="sm" className="text-xs gap-1" onClick={onReset}>
              <RotateCcw className="w-3 h-3" /> Reset
            </Button>
          </div>
        )}
      </div>

      <DragDropContext onDragEnd={handleDragEnd}>
        <Droppable droppableId="tournival-seeds">
          {(provided) => (
            <div ref={provided.innerRef} {...provided.droppableProps} data-testid="seed-order-list" className="space-y-1">
              {orderedPlayers.map((player, index) => (
                <Draggable key={player.id} draggableId={player.id} index={index} isDragDisabled={locked || confirming || !isAdmin}>
                  {(dragProvided, snapshot) => (
                    <div
                      ref={dragProvided.innerRef}
                      {...dragProvided.draggableProps}
                      className={cn(
                        'rounded-lg border border-border bg-secondary/60 px-2 transition-all',
                        compactRows
                          ? 'flex items-center gap-1 py-1 sm:gap-2 sm:py-2'
                          : 'grid grid-cols-[auto_auto_minmax(0,1fr)] sm:flex sm:items-center gap-2 py-2',
                        snapshot.isDragging && 'border-primary bg-primary/10 shadow-lg'
                      )}
                    >
                      <div {...dragProvided.dragHandleProps} className={cn('text-muted-foreground',compactRows&&'shrink-0 flex min-h-11 w-6 items-center justify-center',(locked || confirming || !isAdmin) && 'opacity-30')}>
                        <GripVertical className="w-4 h-4" />
                      </div>
                      <div className={cn("text-center text-xs font-bold text-primary",compactRows?"w-7 shrink-0":"w-8")}>{manualAssigned&&!manualAssigned.has(player.id)?'—':'#'+(index+1)}</div>
                      <div className="hidden sm:flex w-7 h-7 rounded-full bg-primary/10 items-center justify-center text-xs font-bold text-primary shrink-0">
                        {(player.full_name || '?')[0]}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className={cn("text-sm font-medium text-foreground break-words",compactRows&&"leading-tight")}>{personDisplayName(player.full_name)}</p>
                        {!compactRows&&<p className="hidden sm:block text-[10px] text-muted-foreground">Current ranking: {player.skill_rating || 'Unrated'}</p>}
                      </div>
                      {isAdmin && !locked && !confirming && <div className={cn("flex items-center justify-end shrink-0",compactRows?"gap-0 sm:gap-1":"col-start-3 gap-1")}>
                        <Button type="button" variant="ghost" size="icon" className={compactRows?"h-11 w-9":"h-8 w-8"} aria-label={'Move '+player.full_name+' up'} disabled={index===0} onClick={()=>movePlayer(index,index-1)}><ChevronUp className="w-4 h-4"/></Button>
                        <Button type="button" variant="ghost" size="icon" className={compactRows?"h-11 w-9":"h-8 w-8"} aria-label={'Move '+player.full_name+' down'} disabled={index===orderedPlayers.length-1} onClick={()=>movePlayer(index,index+1)}><ChevronDown className="w-4 h-4"/></Button>
                        {manualAssigned ? <SeedNumberInput name={player.full_name} compact={compactRows}
                          position={manualAssigned.has(player.id)?index+1:''}
                          max={orderedPlayers.length} onMove={to=>movePlayer(index,to)}
                          onValidity={quickSave?valid=>setInvalidSeeds(prev=>({...prev,[player.id]:!valid})):undefined}/> :
                        <select className="h-8 w-12 rounded border bg-background text-xs" aria-label={'Seed position for '+player.full_name} value={manualAssigned&&!manualAssigned.has(player.id)?'':index+1} onChange={e=>movePlayer(index,Number(e.target.value)-1)}>
                          {orderedPlayers.map((_,i)=><option key={i} value={i+1}>{i+1}</option>)}
                        </select>}
                      </div>}
                      <Badge className={cn("hidden sm:inline-flex", player.status === 'Active' ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground')}>
                        {player.status || 'Active'}
                      </Badge>
                    </div>
                  )}
                </Draggable>
              ))}
              {provided.placeholder}
            </div>
          )}
        </Droppable>
      </DragDropContext>

      {confirmError&&<p role="alert" className="text-sm text-destructive">{confirmError}</p>}
      {isAdmin && (
        <div className="flex gap-2">
          {locked ? (
            <Button variant="outline" className="w-full gap-2 border-yellow-500/40 text-yellow-400 hover:bg-yellow-500/10" onClick={onUnlock}>
              <Unlock className="w-4 h-4" /> Unlock seed order
            </Button>
          ) : (
            <Button className="w-full bg-accent text-accent-foreground hover:bg-accent/90 gap-2" onClick={onConfirm} disabled={confirming || (!quickSave && confirmed) || !manuallyReady || orderedPlayers.length < 4 || Object.values(invalidSeeds).some(Boolean)}>
              <Check className="w-4 h-4" /> {confirming ? 'Saving seed order…' : quickSave ? 'Save seed order' : confirmed ? 'Seed order saved and confirmed' : 'Confirm seed order'}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}