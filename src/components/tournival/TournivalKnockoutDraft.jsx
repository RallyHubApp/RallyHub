import React from 'react';
import {ArrowLeft,Undo2} from 'lucide-react';
import {Button} from '@/components/ui/button';
import KotcCourtLayoutEditor from '@/components/sporting/KotcCourtLayoutEditor';
import {knockoutDraftErrors} from '@/lib/tournivalKnockoutDraft';
import {moveQuarterFinalCourt,proposeFourQuarterFinals,proposeSeedOnlyQuarterFinals,quarterFinalSlots,quarterFinalTapSwap,toggleQuarterFinalPair} from '@/lib/tournivalKnockoutCourtEditor';

export default function TournivalKnockoutDraft({review,seeds,onCancel,onConfirm,onDraftChange,publishLabel}){
 const qualifiers=review.ranked.slice(0,16);
 const limitedCourts=Number(review.numCourts||4)<4;
 const compass=review.playoffFormat==='compass';
 const seedMode='original-seeds-only',blendMode='seed-and-standings',canBlend=seeds.length!==24;
 const initialMode=canBlend&&review.proposalMode!==seedMode?blendMode:seedMode;
 const proposal=mode=>{const original=(mode===seedMode?proposeSeedOnlyQuarterFinals:proposeFourQuarterFinals)(qualifiers,seeds);return {original,current:original,history:[]};};
 const [local,setLocal]=React.useState(()=>({mode:initialMode,byMode:{[initialMode]:proposal(initialMode)}}));
 const [selected,setSelected]=React.useState(null),[busy,setBusy]=React.useState(false),[error,setError]=React.useState('');
 const editor=review.editorDraft||local;
 const seedOnly=editor.mode===seedMode;
 const draft=editor.byMode[editor.mode],current=draft.current;
 const ordered=quarterFinalSlots(current),slots=Object.fromEntries(ordered.map(slot=>[slot.id,slot.participant_id]));
 const names=Object.fromEntries(qualifiers.map(p=>[p.id,p.name]));
 const seedOf=id=>seeds.indexOf(id)+1;
 const labels=Object.fromEntries(qualifiers.map(p=>[p.id,p.name+' · #'+seedOf(p.id)]));
 const topTwoSameHalf=[current.placement.slice(0,2).flat(),current.placement.slice(2).flat()].some(half=>half.includes(1)&&half.includes(2));
 const errors=knockoutDraftErrors(current.pairs,qualifiers,seeds);
 const setEditor=next=>onDraftChange?onDraftChange(next):setLocal(next);
 const setDraft=next=>setEditor({...editor,byMode:{...editor.byMode,[editor.mode]:next}});
 const chooseMode=mode=>{
  if(busy||mode===editor.mode)return;
  setSelected(null);setError('');
  setEditor({...editor,mode,byMode:{...editor.byMode,[mode]:editor.byMode[mode]||proposal(mode)}});
 };
 const update=next=>{setSelected(null);setError('');if(next!==current)setDraft({...draft,current:next,history:[...draft.history,current]});};
 const clickCourt=id=>{
  if(busy)return;
  if(selected){update(quarterFinalTapSwap(current,selected.id,id));return;}
  const slot=ordered.find(s=>s.id===id);
  if(slot)setSelected({type:'court',id,ids:current.locks.includes(slot.seed)?ordered.filter(s=>s.seed===slot.seed).map(s=>s.id):undefined});
 };
 const pairKey=ids=>[...ids].map(String).sort().join('|');
 const findPair=ids=>current.pairs.find(p=>pairKey([p.player1.id,p.player2.id])===pairKey(ids));
 const submit=async()=>{
  if(busy||errors.length)return;
  setBusy(true);setError('');
  try{await onConfirm(current.pairs,current.placement);}catch(e){setError(e.message||'Could not lock the draw. Your draft is still here.');}
  finally{setBusy(false);}
 };
 return <section className="glass rounded-xl p-3 sm:p-4 space-y-3" aria-label="Knockout draw preview">
  <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">{publishLabel?'Quarter-final courts':'Preview and lock quarter-finals'}</h3>
   <Button variant="outline" type="button" disabled={busy} onClick={onCancel}><ArrowLeft className="w-4 h-4 mr-2"/>{publishLabel?'View standings':'Back to standings without saving'}</Button></div>
  {canBlend&&<div role="group" aria-label="Quarter-final proposal" className="flex flex-wrap gap-2">
   <Button type="button" variant={seedOnly?'outline':'default'} aria-pressed={!seedOnly} disabled={busy} onClick={()=>chooseMode(blendMode)}>Seeds + standings (75/25)</Button>
   <Button type="button" variant={seedOnly?'default':'outline'} aria-pressed={seedOnly} disabled={busy} onClick={()=>chooseMode(seedMode)}>Original seeds only</Button>
  </div>}
  <p className="text-sm">The 16 qualifiers stay fixed. {seedOnly?'This proposes the four courts using original seeds and combined pair seed totals only.':'The proposal uses 75% original seed and 25% qualification standing.'} Changing the method doesn’t change any player links until you lock a draw.</p>
  <KotcCourtLayoutEditor session={{}} editorId="quarter-finals" ordered={ordered} draft={slots} selected={selected}
    bench={[]} names={labels} courts={[1,2,3,4]} moveWholeCourt={(a,b)=>update(moveQuarterFinalCourt(current,a,b))}
    clickCourt={clickCourt} lockFor={ids=>current.locks.includes(findPair(ids)?.seed)}
    pairKey={pairKey} pairBusyKey="" togglePair={ids=>update(toggleQuarterFinalPair(current,findPair(ids)?.seed))}
    saving={busy} testPrefix="tournival" showCrown={false}
    courtLabel={n=>'Quarter-final '+n+(n>Number(review.numCourts||4)?' · waiting for a court':' · Court '+n)}
    slotLabel={(slot,id)=>'Pair '+slot.seed+': '+names[id]+', seed '+seedOf(id)}
    teamDetail={(court,side,ids)=>' · Pair '+current.placement[court-1][side==='A'?0:1]+' · Seed total '+ids.reduce((sum,id)=>sum+seedOf(id),0)}/>
  <p className="text-sm">Tap either player in a locked pair, then another team, to swap those two whole pairs. The lock moves with its players.</p>
  <div className="rounded-lg border p-2 text-sm" aria-label="Semi-final paths">
    {compass&&<p className="mb-1 font-semibold">All eight pairs play in the quarter-finals. No pair has a bye.</p>}
    <p><b>{compass?'Cup semi-final 1':'Semi-final 1'}:</b> winners of quarter-finals 1 and 2.</p>
    <p><b>{compass?'Cup semi-final 2':'Semi-final 2'}:</b> winners of quarter-finals 3 and 4.</p>
    {compass&&<><p><b>Plate semi-final 1:</b> losers of quarter-finals 1 and 2.</p><p><b>Plate semi-final 2:</b> losers of quarter-finals 3 and 4.</p><p className="mt-1 text-muted-foreground">The Cup plays for gold and bronze; the Plate plays for fifth and seventh.</p></>}
    {topTwoSameHalf&&<p className="font-semibold text-amber-700 dark:text-amber-300">Pairs 1 and 2 are in the same half and could meet before the final.</p>}
  </div>
  <p role="status" className={errors.length?'text-amber-700':'text-green-700'}>{errors.length?errors.join(' '):'Valid draw: all 16 qualifiers assigned once.'}</p>
  {error&&<p role="alert">{error}</p>}
  <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={busy||!draft.history.length} onClick={()=>{setSelected(null);setError('');setDraft({...draft,current:draft.history.at(-1),history:draft.history.slice(0,-1)});}}><Undo2 className="w-4 h-4 mr-2"/>Undo last change</Button>
   <Button variant="outline" disabled={busy||!draft.history.length} onClick={()=>update(draft.original)}>Restore proposed draw</Button>
   <Button disabled={busy||errors.length>0} onClick={submit}>{busy?'Saving…':publishLabel||'Confirm and lock knockout draw'}</Button></div>
 </section>;
}
