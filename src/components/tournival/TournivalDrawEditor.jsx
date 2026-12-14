import React from 'react';
import {Button} from '@/components/ui/button';
import KotcCourtLayoutEditor from '@/components/sporting/KotcCourtLayoutEditor';
import {validateDraw} from '@/lib/tournivalDrawEditor';
import {FairnessAlert} from './TournivalFixtures';
import {generateQualificationFixtures,checkFairness} from '@/lib/tournivalEngine';
import {qualificationSlotIssues} from '@/lib/tournivalQualificationSlotIssues';
import {courtPairKey,lockQualificationPair,moveQualificationCourt,qualificationCourtSlots,swapQualificationBench,swapQualificationSlots} from '@/lib/tournivalQualificationCourtEditor';

export default function TournivalDrawEditor({state,playerMap,onSave,onPendingChange,onUndoSaved}){
 const [draft,setDraft]=React.useState(state.rounds),[history,setHistory]=React.useState([]),[selected,setSelected]=React.useState(null),[busy,setBusy]=React.useState(false),[error,setError]=React.useState('');
 const [savedSignature,setSavedSignature]=React.useState(null);
 const signature=JSON.stringify(state.rounds),draftSignature=JSON.stringify(draft);
 const dirty=draftSignature!==signature,pending=dirty||busy;
 React.useEffect(()=>{onPendingChange?.(pending);},[onPendingChange,pending]);
 React.useEffect(()=>()=>onPendingChange?.(false),[onPendingChange]);
 const undoSaved=async()=>{
  if(pending||!onUndoSaved||!window.confirm('Undo the last saved draw edit? The draw will stay private.'))return;
  setBusy(true);setError('');try{await onUndoSaved();setSavedSignature(null);}
  catch(e){setError(e.message);}finally{setBusy(false);}
 };
 React.useEffect(()=>{setDraft(state.rounds);setHistory([]);setSelected(null);},[signature]);
 const errors=validateDraw(draft,state.playerIds,state.qualificationGames||4);
 const fairness=checkFairness(draft),advisory=fairness.filter(issue=>issue.type==='repeated_matchup');
 const slotIssues=qualificationSlotIssues(draft,fairness);
 const change=next=>{setSelected(null);setError('');if(next===draft)return;setHistory(h=>[...h,draft]);setDraft(next);};
 const edit=(round,next)=>{if(!busy&&next!==round)change(draft.map(r=>r===round?next:r));};
 const choose=(round,type,id,eligible)=>{if(busy)return;
  if(selected?.round!==round.roundNumber||selected.type==='bench'&&type==='bench'){
   const slots=type==='court'?qualificationCourtSlots(round):[],slot=slots.find(s=>s.id===id);
   const teammates=slot?slots.filter(s=>s.index===slot.index&&s.field===slot.field):[];
   const pairLocked=(round.hostLockedPairs||[]).includes(courtPairKey(teammates.map(s=>s.participant_id)));
   setSelected(selected?.round===round.roundNumber&&selected.id===id?null:{round:round.roundNumber,type,id,ids:pairLocked?teammates.map(s=>s.id):undefined});
   return;
  }
  if(selected.type===type){const next=swapQualificationSlots(round,selected.id,id);setSelected(null);edit(round,next);return;}
  const next=swapQualificationBench(round,type==='court'?id:selected.id,type==='bench'?id:selected.id,eligible);
  setSelected(null);if(next===round){setError('Unlock the pair before swapping a player with the bench.');return;}edit(round,next);
 };
 return <section className="border rounded-xl p-3 space-y-3"><h3 className="font-bold">Qualification draw editor</h3>
 <p className="text-sm">Use the King of the Court controls to swap players, lock a pair or move a whole court. Save once all rounds validate. Publishing locks the draw.</p>
 {advisory.length>0&&<div className="rounded-lg border p-2" aria-label="Repeated opponents advisory"><FairnessAlert key={advisory.length} issues={advisory} playerMap={playerMap} defaultOpen={advisory.length===1}/></div>}
 {draft.map(round=>{const ordered=qualificationCourtSlots(round),slots=Object.fromEntries(ordered.map(slot=>[slot.id,slot.participant_id]));
  const eligible=state.playerIds.filter(id=>!state.withdrawnPlayerIds?.includes(id)),active=new Set(Object.values(slots));
  const names=Object.fromEntries(eligible.map(id=>[id,playerMap[id]||'Name to confirm']));
  const bench=eligible.filter(id=>!active.has(id)).map(id=>({id,display_name:names[id]})).sort((a,b)=>a.display_name.localeCompare(b.display_name,'en-IE'));
  return <section key={round.roundNumber} aria-label={'Qualification round '+round.roundNumber}>
   <h4 className="font-semibold border-b pb-1 mb-2">Round {round.roundNumber}</h4>
   <KotcCourtLayoutEditor session={{}} editorId={'qualification-'+round.roundNumber} ordered={ordered} draft={slots} bench={bench} names={names}
    courts={round.courts.map((_,i)=>i+1)} moveWholeCourt={(a,b)=>edit(round,moveQualificationCourt(round,a,b))}
    selected={selected?.round===round.roundNumber?selected:null} clickCourt={id=>choose(round,'court',id,eligible)}
    clickBench={id=>choose(round,'bench',id,eligible)} pairKey={courtPairKey} pairBusyKey="" testPrefix="tournival" showCrown={false}
    lockFor={ids=>(round.hostLockedPairs||[]).includes(courtPairKey(ids))} togglePair={ids=>edit(round,lockQualificationPair(round,ids))}
    slotIssue={slot=>slotIssues.get(round.roundNumber)?.get(slot.id)}
    courtLabel={rank=>rank<=Number(state.numCourts||4)?'Court '+rank:'Match '+rank+' · waiting for a court'} saving={busy}/>
  </section>;
 })}
 <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={!history.length||busy} onClick={()=>{setDraft(history.at(-1));setHistory(h=>h.slice(0,-1));setSelected(null);setError('');}}>Undo</Button>
   {onUndoSaved&&<Button variant="outline" disabled={pending} onClick={undoSaved}>Undo last saved draw edit</Button>}
 <Button variant="outline" disabled={busy} onClick={()=>change(generateQualificationFixtures(state.seedOrder||state.playerIds,state.numCourts,state.qualificationGames||4))}>Restore recommended draw</Button>
  <Button disabled={busy||!!errors.length||savedSignature===draftSignature} onClick={async()=>{setBusy(true);setError('');try{await onSave(draft);setSavedSignature(draftSignature);}catch(e){setError(e.message);}finally{setBusy(false);}}}>{busy?'Saving draw…':'Validate & save draw'}</Button></div>
 {savedSignature===draftSignature&&<p role="status">Draw validated and saved. Publish fixtures when ready to lock the draw.</p>}
 <p role="status">{errors.length?errors.map(e=>Object.keys(playerMap).reduce((s,id)=>s.replaceAll(id,playerMap[id]),e)).join('; '):'Valid draw — '+checkFairness(draft).filter(x=>x.type==='repeated_matchup').length+' repeated opponent combinations (advisory)'}</p>
 {error&&<p role="alert">{error}</p>}</section>;
}
