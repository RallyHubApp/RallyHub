import React,{useState} from 'react';
import {Button} from '@/components/ui/button';
export default function TournivalRosterManagement({state,players,allPlayers,onSaveState,onAddPlayer,onRemovePlayer}){
 const [id,setId]=useState(''),[search,setSearch]=useState(''),[incoming,setIncoming]=useState(''),[mode,setMode]=useState('unavailable'),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const roster=state?.playerIds||players.map(p=>p.id), names=Object.fromEntries([...allPlayers,...players].map(p=>[p.id,p.full_name]));
 const drawn=!!state?.rounds?.length;
 const apply=async()=>{setBusy(true);setMessage('');try{
 if(!drawn){if(mode==='add')await onAddPlayer(names[incoming]);else if(mode==='remove')await onRemovePlayer(id);else throw Error('Generate fixtures before applying availability controls.');}
 else {if(state.knockoutState)throw Error('Qualification roster changes are closed after knockout begins.');
 if(!roster.includes(id))throw Error('Select a roster player.');
 if(mode==='reinstate'&&(state.withdrawnPlayerIds||[]).includes(id))throw Error('A permanently replaced player cannot be reinstated automatically.');
 if(!['unavailable','injured','sick','reinstate'].includes(mode))throw Error('Fixture replacement is not yet enabled.');
 if(mode!=='reinstate'&&state.matches?.some(m=>m.status==='playing'&&[...m.teamA,...m.teamB].includes(id)))throw Error('Resolve the active match first.');
 const unavailable=new Set(state.unavailablePlayerIds||[]);if(mode==='reinstate')unavailable.delete(id);else unavailable.add(id);
 await onSaveState({...state,unavailablePlayerIds:[...unavailable],rosterHistory:[...(state.rosterHistory||[]),{playerId:id,action:mode,at:new Date().toISOString()}]},{correctionReason:'Roster: '+mode+' '+id});}
 setMessage('Roster change saved.');}catch(e){setMessage(e.message);}finally{setBusy(false);}};
 return <section className="border rounded-xl p-4 space-y-3"><h3 className="font-bold">Player Changes &amp; Reserves</h3><p>Operational roster only. Registration and payment are unchanged.</p><select className="border rounded p-2 w-full" value={mode} onChange={e=>setMode(e.target.value)}>{(drawn?[['unavailable','Temporarily unavailable'],['injured','Injured'],['sick','Sick'],['reinstate','Reinstate']]:[['add','Add player'],['remove','Remove player']]).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>{mode==='add'?<><input className="border p-2 w-full" placeholder="Search player" value={search} onChange={e=>setSearch(e.target.value)}/><select className="border p-2 w-full" value={incoming} onChange={e=>setIncoming(e.target.value)}><option value="">Select player</option>{allPlayers.filter(p=>!roster.includes(p.id)&&String(p.full_name).toLowerCase().includes(search.toLowerCase())).map(p=><option key={p.id} value={p.id}>{p.full_name}</option>)}</select></>:<select className="border p-2 w-full" value={id} onChange={e=>setId(e.target.value)}><option value="">Select roster player</option>{roster.map(p=><option key={p} value={p}>{names[p]||p}{state?.unavailablePlayerIds?.includes(p)?' — unavailable':''}</option>)}</select>}<Button disabled={busy||(mode==='add'?!incoming:!id)} onClick={apply}>{busy?'Saving…':'Apply roster change'}</Button>{message&&<p role="status">{message}</p>}<h4 className="font-semibold">Roster history</h4>{(state?.rosterHistory||[]).slice().reverse().map((h,i)=><p key={i}>{names[h.playerId]||h.playerId} — {h.action} — {new Date(h.at).toLocaleString()}</p>)}</section>;
}
