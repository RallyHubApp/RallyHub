import {operationalRequest} from '@/lib/tournivalOperationalAdapter.mjs';
import {changeQualificationAvailability} from '@/lib/tournivalScheduler';
import {replaceQualificationPlayer} from '@/lib/tournivalRosterRehearsal';
import {base44} from '@/api/base44Client';
import React,{useState,useEffect} from 'react';
import {Button} from '@/components/ui/button';
import TournivalReplacementPicker from './TournivalReplacementPicker';
import {inspectReplacementUndo,recordReplacementUndo,undoQualificationReplacement,ROSTER_UNDO_REASON} from '../../../base44/functions/legacyTournamentManager/rosterUndo.mjs';
export default function TournivalRosterManagement({tournament,state,players,allPlayers,onSaveState,onAddPlayer,onRemovePlayer,onReplaceBeforeDraw,onRehearsalReplace,onRehearsalUndo}){
 const [id,setId]=useState(''),[search,setSearch]=useState(''),[incoming,setIncoming]=useState(''),[mode,setMode]=useState('replace'),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [directory,setDirectory]=useState([]),[directoryError,setDirectoryError]=useState('');
 useEffect(()=>{base44.functions.invoke('legacyTournamentManager',operationalRequest(tournament,{action:'tournival_roster_candidates'})).then(r=>{if(r.data?.error)throw Error(r.data.error);setDirectory((r.data?.people||[]).map(p=>({...p,id:p.player_id})));}).catch(e=>setDirectoryError(e.message));},[tournament.id,tournament.rehearsalEventId]);
 const roster=(state?.playerIds||players.map(p=>p.id)).filter(id=>!(state?.withdrawnPlayerIds||[]).includes(id)), names=Object.fromEntries([...directory,...allPlayers,...players].map(p=>[p.id,p.full_name]));
 const drawn=!!state?.rounds?.length;
 const apply=async()=>{setBusy(true);setMessage('');try{
 if(tournament.rehearsalEventId&&mode==='replace'){if(!drawn)throw Error('Generate fixtures before replacing a player in rehearsal.');await onRehearsalReplace(id,incoming);setMessage('Roster change saved.');return;}
 if(!drawn){if(mode==='replace'){await onReplaceBeforeDraw(id,incoming);}else if(mode==='add')await onAddPlayer(names[incoming]);else if(mode==='remove')await onRemovePlayer(id);else throw Error('Generate fixtures before applying availability controls.');}
 else {if(state.knockoutState)throw Error('Qualification roster changes are closed after knockout begins.');
 if(!roster.includes(id))throw Error('Select a roster player.');
 if(mode==='reinstate'&&(state.withdrawnPlayerIds||[]).includes(id))throw Error('A permanently replaced player cannot be reinstated automatically.');
 if(['replace','reserve','temporary'].includes(mode)){const changed=replaceQualificationPlayer(state,id,incoming,{games:mode==='temporary'?1:Infinity,reason:mode});await onSaveState(mode==='replace'?recordReplacementUndo(state,changed,id,incoming):changed,{correctionReason:'Roster substitution: '+mode});setMessage('Roster change saved.');return;}
 await onSaveState(changeQualificationAvailability(state,id,mode),{correctionReason:'Roster: '+mode+' '+id});}
 setMessage('Roster change saved.');}catch(e){setMessage(e.message);}finally{setBusy(false);}};
 const lastReplacement=inspectReplacementUndo(state);
 const undoReplacement=async()=>{
   if(!lastReplacement||lastReplacement.reason||busy)return;
   if(!window.confirm('Bring '+(names[lastReplacement.outgoing]||'the original player')+' back into their unplayed matches? Court assignments and scores will not be changed.'))return;
   setBusy(true);setMessage('');
   try{
     if(tournament.rehearsalEventId)await onRehearsalUndo();
     else await onSaveState(undoQualificationReplacement(state),{correctionReason:ROSTER_UNDO_REASON});
     setId('');setIncoming('');setSearch('');setMessage('Replacement undone. The original player is back in the draw.');
   }catch(e){setMessage(e?.response?.data?.error||e.message);}
   finally{setBusy(false);}
 };
 const actionOptions = tournament.rehearsalEventId
   ? [['replace','Replace a player'],['late','Late arrival'],['withdraw','Withdraw from play'],['reinstate','Reinstate'],['unavailable','Temporarily unavailable'],['injured','Injured'],['sick','Sick']]
   : drawn
     ? [['unavailable','Temporarily unavailable'],['late','Late arrival'],['withdraw','Withdraw from play'],['injured','Injured'],['sick','Sick'],['reinstate','Reinstate'],['replace','Replace a player'],['reserve','Reserve handover'],['temporary','Temporary substitute — next game']]
     : [['replace','Replace a player'],['add','Add player'],['remove','Remove player']];
 const isReplacement = ['replace','reserve','temporary'].includes(mode);
 const eligible = isReplacement ? directory.filter(p=>p.id!==id&&!roster.includes(p.id)&&!(state?.withdrawnPlayerIds||[]).includes(p.id)&&!(state?.matches||[]).some(m=>['waiting','playing'].includes(m.status)&&[...m.teamA,...m.teamB].includes(p.id))) : [];
 const ready = mode === 'add' ? !!incoming : roster.includes(id) && (!isReplacement || eligible.some(p => p.id === incoming));
 return (
   <section className="space-y-3 rounded-xl border p-4">
     <h3 className="font-bold">Player Changes &amp; Reserves</h3>
     {directoryError && <p role="alert">{directoryError}</p>}
     <p>Operational roster only. Registration and payment are unchanged.</p>
     <label className="block space-y-1">
       <span className="block text-sm font-medium">What do you need to do?</span>
       <select className="w-full rounded border p-2" value={mode} disabled={busy} onChange={e=>{setMode(e.target.value);setIncoming('');setSearch('');setMessage('');}}>
         {actionOptions.map(([value,label])=><option key={value} value={value}>{label}</option>)}
       </select>
     </label>
     {mode === 'replace' && <p className="text-sm text-muted-foreground">
       {drawn ? 'A club member takes this player’s place in all their unplayed matches. The draw stays the same.'
         : 'Choose the player leaving and the club member taking their place.'}
     </p>}
     {mode === 'add' ? <>
       <input className="w-full rounded border p-2" placeholder="Search player" value={search} onChange={e=>setSearch(e.target.value)}/>
       <select className="w-full rounded border p-2" value={incoming} onChange={e=>setIncoming(e.target.value)}>
         <option value="">Select player</option>
         {directory.filter(p=>!roster.includes(p.id)&&String(p.full_name).toLowerCase().includes(search.toLowerCase())).map(p=><option key={p.id} value={p.id}>{p.full_name}</option>)}
       </select>
     </> : (
       <label className="block space-y-1">
         <span className="block text-sm font-medium">{isReplacement ? 'Player to replace' : 'Roster player'}</span>
         <select className="w-full rounded border p-2" value={roster.includes(id) ? id : ''} disabled={busy} onChange={e=>{setId(e.target.value);setIncoming('');setMessage('');}}>
           <option value="">Select roster player</option>
           {roster.map(p=><option key={p} value={p}>{names[p]||p}{state?.unavailablePlayerIds?.includes(p)?' — unavailable':''}</option>)}
         </select>
       </label>
     )}
     {isReplacement && roster.includes(id) && (
       <TournivalReplacementPicker key={mode+':'+id} candidates={eligible} selectedId={incoming} onSelect={setIncoming} busy={busy}/>
     )}
     <Button type="button" disabled={busy||!ready} onClick={apply}>{busy?'Saving…':isReplacement?'Confirm replacement':'Apply roster change'}</Button>
     {message&&<p role="status">{message}</p>}
     {lastReplacement&&<div className="space-y-1">
       <Button type="button" variant="outline" disabled={busy||!!lastReplacement.reason} onClick={undoReplacement}>Undo last replacement</Button>
       <p className="text-sm text-muted-foreground">{lastReplacement.reason||'Restore '+(names[lastReplacement.outgoing]||'the original player')+' to their unplayed matches.'}</p>
     </div>}
     <h4 className="font-semibold">Roster history</h4>
     {(state?.rosterHistory||[]).slice().reverse().map((h,i)=><p key={i}>{names[h.playerId]||h.playerId} — {h.action} — {new Date(h.at).toLocaleString()}</p>)}
   </section>
 );
}
