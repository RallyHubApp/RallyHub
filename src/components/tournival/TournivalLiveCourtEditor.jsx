import React from 'react';
import {Button} from '@/components/ui/button';
import KotcCourtLayoutEditor from '@/components/sporting/KotcCourtLayoutEditor';
import {courtPairKey} from '@/lib/tournivalQualificationCourtEditor';
import {applyLiveQualificationCourts,moveLiveQualificationCourt,qualificationLiveBoard,qualificationLiveLockedTeam,
 qualificationLiveSlots,swapLiveQualificationBench,swapLiveQualificationPlayers,toggleLiveQualificationPair} from '@/lib/tournivalLiveCourtEditor';

export default function TournivalLiveCourtEditor({state,playerMap,saving,pending,onSave}){
 const source=qualificationLiveBoard(state);
 const [original,setOriginal]=React.useState(source),[draft,setDraft]=React.useState(source),[selected,setSelected]=React.useState(null),[error,setError]=React.useState('');
 const stale=draft.signature!==source.signature;
 const dirty=JSON.stringify(draft.matches)!==JSON.stringify(original.matches)||JSON.stringify(draft.locks)!==JSON.stringify(original.locks);
 const reset=()=>{setOriginal(source);setDraft(source);setSelected(null);setError('');};
 const locked=saving||pending.length>0||stale;
 const edit=fn=>{
  if(locked)return;
  try{
   const next=fn(draft);
   applyLiveQualificationCourts(state,next);
   setDraft(next);setError('');
  }catch(e){setError(e.message||'Unable to edit this court.');}
  finally{setSelected(null);}
 };
 const ordered=qualificationLiveSlots(draft),slots=Object.fromEntries(ordered.map(slot=>[slot.id,slot.participant_id]));
 const names=Object.fromEntries((state.playerIds||[]).map(id=>[id,playerMap[id]||'Name unavailable']));
 const bench=draft.eligible.filter(id=>!ordered.some(s=>s.participant_id===id))
  .map(id=>({id,display_name:names[id]})).sort((a,b)=>a.display_name.localeCompare(b.display_name,'en-IE'));
 const protectCourt=rank=>{const m=draft.matches.find(x=>x.court===rank);return !m||m.actualMatchStartedAt!=null||!!m.result;};
 const pick=(type,id)=>{
  if(locked)return;
  if(selected?.type===type&&selected.id===id){setSelected(null);return;}
  if(!selected||selected.type==='bench'&&type==='bench'){
   const slot=ordered.find(x=>x.id===id);
   const team=slot&&ordered.filter(x=>x.matchId===slot.matchId&&x.team_side===slot.team_side);
   setSelected({type,id,ids:team&&qualificationLiveLockedTeam(draft,team.map(s=>s.participant_id))?team.map(s=>s.id):undefined});
   return;
  }
  if(type==='court'&&selected.type==='court')return edit(d=>swapLiveQualificationPlayers(d,selected.id,id));
  edit(d=>swapLiveQualificationBench(d,type==='court'?id:selected.id,type==='bench'?id:selected.id));
 };
 const save=async()=>{
  if(locked||!dirty)return;
  try{const stateToSave=applyLiveQualificationCourts(state,draft);setError('');if(await onSave(stateToSave))setOriginal(draft);}
  catch(e){setError(e.message||'Court layout was not saved.');}
 };
 React.useEffect(()=>{if(!stale||dirty)return;reset();},[source.signature,stale,dirty]);
 return <section aria-label="Qualification live court editor" className="space-y-3">
  {stale&&<div role="alert" className="flex flex-wrap items-center gap-2 text-sm">The courts changed while you were editing. Reload the current court layout before saving. <Button type="button" variant="outline" onClick={reset}>Reload court layout</Button></div>}
  <KotcCourtLayoutEditor session={{}} editorId="qualification-live" ordered={ordered} draft={slots} bench={bench} names={names}
    courts={Array.from({length:state.numCourts},(_,i)=>i+1)} moveWholeCourt={(a,b)=>edit(d=>moveLiveQualificationCourt(d,state.numCourts,a,b))}
    selected={selected} clickCourt={id=>pick('court',id)} clickBench={id=>pick('bench',id)}
    lockFor={ids=>qualificationLiveLockedTeam(draft,ids)} pairBusyKey="" pairKey={courtPairKey}
    togglePair={ids=>edit(d=>toggleLiveQualificationPair(d,ids))} saving={locked} liveEditing showCrown={false}
    testPrefix="tournival" protectCourt={protectCourt}
    courtLabel={rank=>{const m=draft.matches.find(x=>x.court===rank);return 'Court '+rank+(m?' · Round '+m.round+(protectCourt(rank)?' · In play':''):' · Available');}}
    slotLabel={(_,pid)=>names[pid]}/>
  <div className="rounded-xl border p-3 flex flex-wrap items-center gap-2">
   <p className="mr-auto text-xs font-semibold">{dirty?'Unsaved round changes':'Round setup is saved'}</p>
   <Button type="button" variant="outline" onClick={reset} disabled={saving||(!dirty&&!stale)}>Undo unsaved changes</Button>
   <Button type="button" disabled={locked||!dirty} onClick={save}>{saving?'Saving…':dirty?'Save Round Setup':'Saved ✓'}</Button>
  </div>
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 </section>;
}
