import React,{useRef,useState} from 'react';
import {useQueryClient} from '@tanstack/react-query';
import {Button} from '@/components/ui/button';
import {base44} from '@/api/base44Client';
import {personDisplayName,comparePersonDisplayNames} from '@/lib/personDisplayName.mjs';
import {canRegisterClubPlayer,registerClubPlayer} from './tournivalAddPlayer.mjs';

export default function TournivalAddPlayer({tournament,onAdded,disabled=false}){
 const client=useQueryClient();
 const inFlight=useRef(false);
 const [search,setSearch]=useState(''),[choices,setChoices]=useState([]),[selected,setSelected]=useState('');
 const [busy,setBusy]=useState(''),[message,setMessage]=useState(''),[failed,setFailed]=useState(false);
 const invoke=payload=>base44.functions.invoke('legacyTournamentManager',payload);
 if(!canRegisterClubPlayer(tournament))return null;
 async function find(){
  if(inFlight.current||disabled||search.trim().length<2)return;
  inFlight.current=true;setBusy('search');setMessage('');setFailed(false);setSelected('');setChoices([]);
  try{
   const data=(await invoke({action:'tournival_manual_search',tournamentId:tournament.id,search:search.trim()}))?.data;
   if(!data?.success)throw Error(data?.error||'Player search failed');
   const found=[...(data.players||[])].sort((a,b)=>comparePersonDisplayNames(a.name,b.name));
   setChoices(found);if(found.length===1)setSelected(found[0].id);
   if(!found.length)setMessage('No matching club players');
  }catch(e){setFailed(true);setMessage(e?.response?.data?.error||e.message);}
  finally{inFlight.current=false;setBusy('');}
 }
 async function add(){
  if(!selected||!choices.some(p=>p.id===selected)||inFlight.current||disabled)return;
  inFlight.current=true;setBusy('add');setMessage('');setFailed(false);
  try{
   const result=await registerClubPlayer(tournament,selected,invoke);
   setSelected('');setChoices([]);setSearch('');setMessage('Player added to the roster and Check-in.');
   await client.invalidateQueries({queryKey:['tournament',tournament.id]});
   onAdded?.(result);
  }catch(e){setFailed(true);setMessage(e?.response?.data?.error||e.message);}
  finally{inFlight.current=false;setBusy('');}
 }
 return <div className="space-y-2 rounded-lg border p-3" aria-label="Add existing club player">
  <label className="block">Search existing player<input className="block w-full rounded border p-2" value={search} disabled={disabled||!!busy} onChange={e=>{setSearch(e.target.value);setSelected('');setChoices([]);}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();void find();}}}/></label>
  <Button type="button" onClick={find} disabled={disabled||!!busy||search.trim().length<2}>{busy==='search'?'Searching…':'Search'}</Button>
  <select aria-label="Select player" className="block w-full rounded border p-2" value={selected} disabled={disabled||!!busy} onChange={e=>setSelected(e.target.value)}>
   <option value="">Select player</option>{choices.map(p=><option key={p.id} value={p.id}>{personDisplayName(p.name)}{p.email?' — '+p.email:''}</option>)}
  </select>
  <p className="text-sm">Complimentary — no payment required. Check the player in when they arrive.</p>
  <Button type="button" disabled={disabled||!!busy||!selected} onClick={add}>{busy==='add'?'Adding…':'Confirm registration'}</Button>
  {message&&<p role={failed?'alert':'status'}>{message}</p>}
 </div>;
}
