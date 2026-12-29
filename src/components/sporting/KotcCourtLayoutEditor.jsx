import React from 'react';
import { Button } from '@/components/ui/button';
import { ArrowLeftRight, Crown, GripVertical, Lock, Unlock } from 'lucide-react';
import { DragDropContext, Droppable, Draggable } from '@hello-pangea/dnd';

const physicalCourt=(session,rank)=>Number(session?.court_start_number||1)+Number(rank||1)-1;

export function KotcLiveCourtEditorToggle({open,onToggle,testId='kotc-live-player-editor-toggle'}){
 return <div className="rounded-xl border border-primary/25 bg-primary/5 p-2"><Button data-testid={testId} type="button" variant={open?'secondary':'outline'} className="w-full min-h-11" aria-expanded={open} onClick={onToggle}><ArrowLeftRight className="h-4 w-4 mr-2"/>{open?'Close player / bench editor':'Change players / bench · Live round'}</Button><p className="mt-1 text-center text-[11px] text-muted-foreground">No need to restart or return to setup. Scored courts remain protected.</p></div>;
}

// Exact court board used for regular KOTC rounds, presets and the Tournival draft.
export default function KotcCourtLayoutEditor({session,editorId,ordered,draft,selected,bench,names,courts,moveWholeCourt,clickCourt,clickBench,lockFor,pairBusyKey,pairKey,togglePair,saving,liveEditing=false,testPrefix='kotc',showCrown=true,teamDetail,slotLabel,courtLabel,fixedPairs=false,allowPairLock=true,protectCourt,slotIssue}){
  return <div className="space-y-4" data-testid={`${testPrefix}-court-layout-${editorId}`}>
    {bench.length>0&&<div className="rounded-xl border-2 border-amber-400/60 bg-amber-500/10 p-3" data-testid={testPrefix+'-bench'}><p className="text-[11px] uppercase tracking-wider text-amber-500 font-bold">Bench This Round</p><div className="flex flex-wrap gap-2 mt-2">{bench.map(p=><button key={p.id} data-testid={`${testPrefix}-bench-player-${p.id}`} onClick={()=>clickBench(String(p.id))} className={`rounded-lg border px-3 py-2 text-sm font-semibold ${selected?.type==='bench'&&selected.id===String(p.id)?'border-primary ring-2 ring-primary/30':'border-amber-400/30'}`}>{p.display_name}</button>)}</div><p className="text-[10px] text-muted-foreground mt-2">Tap a court player, then a bench player, to swap them.</p></div>}
    <div className="glass rounded-xl p-3 sm:p-4 space-y-4">
      <div><h4 className="font-semibold text-sm">Host Round Editor {liveEditing?'· Live changes':''}</h4><p className="text-xs text-muted-foreground mt-1">{fixedPairs?'Drag':'Tap two players to swap them, or drag'} a whole court by its handle to move that four-player group to another court rank. {fixedPairs?'Earned pairs stay together.':''} {liveEditing?'Only courts without scores or active scoring locks can be changed. The timer keeps running.':''}</p></div>
      <DragDropContext onDragEnd={result=>{if(!result.destination)return;moveWholeCourt(result.source.index,result.destination.index);}}>
        <Droppable droppableId={`${testPrefix}-round-${editorId}-courts`}>
          {provided=><div ref={provided.innerRef} {...provided.droppableProps} className="grid lg:grid-cols-2 gap-4">
            {courts.map((rank,index)=><Draggable key={String(rank)} draggableId={`${editorId}-court-${rank}`} index={index} isDragDisabled={saving||!!protectCourt?.(rank)}>
              {(courtProvided,courtSnapshot)=><div ref={courtProvided.innerRef} {...courtProvided.draggableProps} data-testid={`${testPrefix}-whole-court-${rank}`} className={`rounded-xl border p-3 space-y-3 ${courtSnapshot.isDragging?'border-primary bg-primary/5 shadow-xl':''}`}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">{showCrown&&rank===1&&<Crown className="w-4 h-4 text-yellow-400"/>}<span className="font-semibold text-sm">{courtLabel?courtLabel(rank):"Court "+physicalCourt(session,rank)}</span></div>
                  <div {...courtProvided.dragHandleProps} aria-disabled={saving||!!protectCourt?.(rank)} data-testid={`${testPrefix}-whole-court-drag-${rank}`} role="button" tabIndex={0} aria-label={`Move whole Court ${rank}`} className="h-9 px-2 rounded-md border border-border flex items-center gap-1.5 text-[10px] font-semibold text-muted-foreground hover:bg-secondary touch-none"><GripVertical className="w-4 h-4"/>Move court</div>
                </div>
                {['A','B'].map(side=>{const teamSlots=ordered.filter(s=>Number(s.ladder_court_rank)===rank&&s.team_side===side).sort((a,b)=>Number(a.slot_number)-Number(b.slot_number));const ids=teamSlots.map(s=>draft[s.id]);const lock=lockFor(ids);return <div key={side} data-testid={lock?`${testPrefix}-locked-pair-${rank}-${side}`:undefined} className={lock?'rounded-lg border-2 border-green-600 bg-green-50 p-2 dark:border-green-400 dark:bg-green-950/40':''}><div className="flex items-center justify-between mb-1"><p className={`text-[10px] uppercase ${lock?'font-extrabold text-green-800 dark:text-green-200':'text-muted-foreground'}`}>Team {side}{lock?' · 🔒 LOCKED PAIR':''}{teamDetail?.(rank,side,ids)}</p>{!fixedPairs&&allowPairLock&&ids.length===2&&<Button variant="ghost" size="sm" className={`h-7 px-2 text-[10px] ${pairBusyKey===pairKey(ids)?'bg-primary/10 text-primary':''}`} onClick={()=>togglePair(ids,!!lock)} disabled={saving||!!pairBusyKey||!!protectCourt?.(rank)}>{pairBusyKey===pairKey(ids)?<>Saving…</>:lock?<><Unlock className="w-3 h-3 mr-1"/>Locked ✓ · Unlock</>:<><Lock className="w-3 h-3 mr-1"/>Lock pair</>}</Button>}</div><div className="grid grid-cols-2 gap-2">{teamSlots.map(slot=>{const pid=draft[slot.id]||slot.participant_id;const issue=slotIssue?.(slot,pid);const isSelected=selected?.type==='court'&&(selected.id===slot.id||selected.ids?.includes(slot.id));return <button key={slot.id} type="button" data-testid={`${testPrefix}-slot-${slot.id}`} disabled={fixedPairs||!!protectCourt?.(rank)} onClick={()=>clickCourt?.(slot.id)} aria-label={slotLabel?.(slot,pid)} aria-pressed={isSelected} data-draw-issue={issue?.severity} className={`rounded-lg border p-3 text-left min-h-[58px] flex items-center gap-2 touch-manipulation ${issue?.severity==='error'?'!border-red-600 !bg-red-50 !text-red-950 dark:!bg-red-950/40 dark:!text-red-100':issue?.severity==='advisory'?'!border-amber-600 !bg-amber-50 !text-amber-950 dark:!bg-amber-950/40 dark:!text-amber-100':''} ${isSelected?'border-primary ring-2 ring-primary/30':lock?'border-green-600 bg-green-100 text-green-950 dark:border-green-400 dark:bg-green-900/50 dark:text-green-50':'border-border'}`}><GripVertical className="w-4 h-4 shrink-0 text-muted-foreground"/><span className={`text-sm leading-tight ${lock?'font-extrabold':'font-medium'}`}>{names[pid]||pid}{issue&&<span className="block break-words text-[10px] font-semibold mt-1">{issue.labels.join(' · ')}</span>}</span></button>;})}</div></div>;})}
              </div>}
            </Draggable>)}
            {provided.placeholder}
          </div>}
        </Droppable>
      </DragDropContext>
    </div>
  </div>;
}

