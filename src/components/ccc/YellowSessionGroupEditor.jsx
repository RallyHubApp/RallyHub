import React,{useEffect,useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';

export default function YellowSessionGroupEditor({client}){
 const [model,setModel]=useState(null),[selected,setSelected]=useState('mon7'),[search,setSearch]=useState(''),
 [change,setChange]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
 const saving=useRef(false);
 useEffect(()=>{
  let active=true;
  const refresh=async()=>{try{const next=await client.groups();if(active)setModel(next);}catch(e){if(active)setError(e.message);}};
  refresh();
  const unsubscribe=client.subscribe(refresh);
  return()=>{active=false;unsubscribe();};
 },[client]);
 const group=model?.groups.find(g=>g.id===selected);
 const members=(model?.members??[]).filter(p=>p.label.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
 function prepare(type,person){
  setMessage('');setError('');
  setChange({type,groupId:group.id,revision:group.revision,personId:person?.id,label:person?.label||group.history[0]?.label});
 }
 async function apply(){
  if(!change||saving.current)return;
  saving.current=true;setBusy(true);
  try{
   setModel(await client.changeGroup(change));setChange(null);
   setMessage(change.type==='undo'?'Last change undone.':'Practice subgroup saved. No invitation sent.');
  }catch(e){setError(e.message);setChange(null);try{setModel(await client.groups());}catch{}}
  finally{saving.current=false;setBusy(false);}
 }
 return <section aria-label="Practice subgroup editor" className="space-y-3 rounded-xl border p-4">
  <h2 className="text-lg font-bold">Manage practice session groups</h2>
  <p className="text-sm">Add or remove people from a practice group without touching bookings or sending invitations.</p>
  {model&&group&&<>
   <label className="block space-y-1 text-sm font-semibold">Session group
    <select value={selected} disabled={busy} onChange={e=>{setSelected(e.target.value);setChange(null);setMessage('');setError('');}}
      className="block min-h-11 w-full rounded-md border bg-background px-2">
     {model.groups.map(g=><option key={g.id} value={g.id}>{g.label}</option>)}
    </select>
   </label>
   <p className="text-sm" aria-live="polite">{group.personIds.length} practice members</p>
   <label className="block space-y-1 text-sm font-semibold">Find a practice member
    <Input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search by name" className="min-h-11"/>
   </label>
   <ul className="max-h-64 divide-y overflow-y-auto rounded-md border" aria-label="Practice members">
    {members.map(person=>{
     const included=group.personIds.includes(person.id),type=included?'remove':'add';
     return <li key={person.id} className="flex items-center justify-between gap-2 p-2 text-sm"><span>{person.label}</span>
      <Button variant="outline" type="button" className="min-h-11 shrink-0" disabled={busy}
       aria-label={(included?'Remove ':'Add ')+person.label} onClick={()=>prepare(type,person)}>{included?'Remove':'Add'}</Button>
     </li>;
    })}
    {!members.length&&<li className="p-3 text-sm">No practice members match.</li>}
   </ul>
   {group.history.length>0&&<div className="space-y-2">
    <h3 className="font-semibold">Recent changes</h3>
    <ul className="space-y-1 text-sm">{group.history.map((entry,i)=><li key={i}>
     {entry.type==='undo'?'Undid last change: ':''}{entry.label} {entry.present?'added':'removed'}.
    </li>)}</ul>
    <Button type="button" variant="outline" disabled={!group.canUndo||busy} onClick={()=>prepare('undo')}>Undo last change</Button>
   </div>}
   {change&&<div className="space-y-2 rounded-md border border-amber-400 bg-amber-50 p-3 text-slate-950" aria-label="Review subgroup change">
    <p className="text-sm">{change.type==='undo'?'Undo the last change for '+change.label+'?':
       (change.type==='add'?'Add ':'Remove ')+change.label+(change.type==='add'?' to ':' from ')+group.label+'?'} Existing bookings are kept.</p>
    <div className="flex flex-wrap gap-2">
     <Button type="button" disabled={busy} onClick={apply}>{busy?'Saving…':'Confirm subgroup change'}</Button>
     <Button type="button" variant="outline" disabled={busy} onClick={()=>setChange(null)}>Keep as is</Button>
    </div>
   </div>}
  </>}
  {message&&<p role="status">{message}</p>}
  {error&&<p role="alert">{error}</p>}
 </section>;
}
