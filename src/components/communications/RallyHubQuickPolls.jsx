import React,{useEffect,useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
const box='rounded-lg border p-3 space-y-3';
const input='mt-1 min-h-11 w-full rounded border bg-background px-2';
const choices={after_vote:'After voting',live:'While open',closed_only:'After closing',admins_only:'Managers only'};
const blank=()=>({title:'',options:['',''],multiple:false,resultsVisibility:'after_vote',deadline:''});
const errorLabels={invalid_poll:'Enter a question and at least two different choices, and check the deadline.',
 invalid_vote:'Check your choices before saving.',cannot_open:'Check the audience and deadline before opening.',
 limit_reached:'This poll area has reached its limit.'};

function PollBallot({poll,run,busy}){
 const [selected,setSelected]=useState(poll.selected);
 useEffect(()=>setSelected(poll.selected),[poll.ballotRevision]);
 const changed=selected.length!==poll.selected.length||selected.some(v=>!poll.selected.includes(v));
 return <div className={box}>
  <h4 className="font-semibold break-words">{poll.title}</h4>
  <p className="text-sm">{poll.status==='draft'?'Draft':poll.status==='closed'?'Closed':'Open'} · {poll.selectMultiple?'Choose one or more':'Choose one'}</p>
  {poll.closesAt!=null&&<p className="text-sm">Deadline: {new Date(poll.closesAt).toLocaleString('en-IE')}</p>}
  {poll.canVote&&<fieldset className="space-y-2">
   <legend className="sr-only">Choices for {poll.title}</legend>
   {poll.options.map(opt=><label key={opt.id} className="flex min-h-11 items-center gap-2 rounded border p-2 text-sm">
    <input name={'poll-'+poll.id} type={poll.selectMultiple?'checkbox':'radio'} checked={selected.includes(opt.id)} disabled={busy}
     onChange={event=>setSelected(poll.selectMultiple?(event.target.checked?[...selected,opt.id]:selected.filter(id=>id!==opt.id)):[opt.id])}/>
    <span className="break-all">{opt.label}</span>
   </label>)}
   <div className="flex flex-wrap gap-2">
    <Button className="min-h-11" type="button" disabled={busy||!changed||!selected.length}
     onClick={()=>run({type:'vote',pollId:poll.id,ballotRevision:poll.ballotRevision,selected})}>
     {poll.selected.length?'Save changed vote':'Vote'}
    </Button>
    {!!poll.selected.length&&<Button className="min-h-11" type="button" variant="outline" disabled={busy}
     onClick={()=>run({type:'vote',pollId:poll.id,ballotRevision:poll.ballotRevision,selected:[]})}>Withdraw vote</Button>}
   </div>
  </fieldset>}
  {poll.results?<div className="space-y-1 text-sm">
   <p>{poll.results.voters} {poll.results.voters===1?'person has':'people have'} voted</p>
   <ul>{poll.options.map(o=><li key={o.id}>{o.label}: {poll.results.counts.find(c=>c.id===o.id)?.votes??0}</li>)}</ul>
  </div>:<p className="text-sm">Results: {choices[poll.resultsVisibility]}.</p>}
  {poll.canManage&&['draft','open'].includes(poll.status)&&<Button className="min-h-11" type="button" variant="outline" disabled={busy}
   onClick={()=>run({type:poll.status==='draft'?'open':'close',pollId:poll.id,revision:poll.revision})}>
   {poll.status==='draft'?'Open poll':'Close poll'}
  </Button>}
 </div>;
}

export default function RallyHubQuickPolls({source,sourceId,request,manager=false}){
 const [list,setList]=useState(null),[form,setForm]=useState(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const lock=useRef(false), attempt=useRef(null);
 const read=async()=>{
  const data=await request({action:'rallyhub_poll',source,sourceId,type:'list'});
  if(data?.success!==true||!Array.isArray(data.polls))throw Error('Polls unavailable.');
  setList(data.polls);
 };
 async function refresh(){
  try{setMessage('');await read()}catch{setList(null);setMessage('Could not load polls.');}
 }
 async function run(fields){
  if(lock.current)return;
  lock.current=true;setBusy(true);setMessage('');
  const key=JSON.stringify(fields);
  if(attempt.current?.key!==key)attempt.current={key,id:crypto.randomUUID()};
  try{
   const data=await request({action:'rallyhub_poll',source,sourceId,...fields,operationId:attempt.current.id});
   if(data?.success!==true)throw Error('Poll change not verified.');
   attempt.current=null;
   if(['saved','already_saved'].includes(data.status)){
    if(fields.type==='create')setForm(null);
    setMessage({create:'Poll saved as a draft.',open:'Poll opened.',close:'Poll closed.',vote:fields.selected?.length?'Vote saved.':'Vote withdrawn.'}[fields.type]);
   }else setMessage(errorLabels[data.status]||'No poll change was made.');
  }catch{setMessage('Could not verify the change. Check the refreshed poll.');}
  finally{try{await read()}catch{}finally{lock.current=false;setBusy(false)}}
 }
 return <details className="rounded-lg border p-3" onToggle={e=>{if(e.currentTarget.open)void refresh();}}>
  <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">Polls</summary>
  <div className="space-y-3">
   <p className="text-sm">Poll results show totals, not names. Voting does not book, cancel or pay for a session.</p>
   <div className="flex flex-wrap gap-2">
    <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={refresh}>Refresh polls</Button>
    {manager&&!form&&<Button type="button" className="min-h-11" onClick={()=>setForm(blank())}>New poll</Button>}
   </div>
   {manager&&form&&<form className={box} onSubmit={e=>{e.preventDefault();void run({type:'create',title:form.title,options:form.options,
    multiple:form.multiple,resultsVisibility:form.resultsVisibility,closesAt:form.deadline?Date.parse(form.deadline):null});}}>
    <label className="block text-sm">Poll question<input className={input} value={form.title} maxLength={180} required
     onChange={e=>setForm({...form,title:e.target.value})}/></label>
    {form.options.map((value,i)=><div className="flex items-end gap-2" key={i}>
     <label className="min-w-0 flex-auto text-sm">Choice {i+1}<input className={input} value={value} maxLength={100} required
      onChange={e=>setForm({...form,options:form.options.map((v,n)=>n===i?e.target.value:v)})}/></label>
     {form.options.length>2&&<Button type="button" aria-label={'Remove choice '+(i+1)} className="min-h-11" variant="outline"
      onClick={()=>setForm({...form,options:form.options.filter((_,n)=>n!==i)})}>Remove</Button>}
    </div>)}
    {form.options.length<12&&<Button type="button" className="min-h-11" variant="outline"
     onClick={()=>setForm({...form,options:[...form.options,'']})}>Add a choice</Button>}
    <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={form.multiple}
     onChange={e=>setForm({...form,multiple:e.target.checked})}/>Allow more than one choice</label>
    <label className="block text-sm">Show results<select className={input} value={form.resultsVisibility}
     onChange={e=>setForm({...form,resultsVisibility:e.target.value})}>{Object.entries(choices).map(([v,name])=><option key={v} value={v}>{name}</option>)}</select></label>
    <label className="block text-sm">Deadline (optional, local time)<input className={input} type="datetime-local" value={form.deadline}
     onChange={e=>setForm({...form,deadline:e.target.value})}/></label>
    <div className="flex flex-wrap gap-2">
     <Button type="submit" className="min-h-11" disabled={busy}>Save draft</Button>
     <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={()=>setForm(null)}>Cancel draft</Button>
    </div>
   </form>}
   {message&&<p role="status" className="text-sm">{message}</p>}
   {list?.length===0&&<p className="text-sm">No polls here yet.</p>}
   {list?.map(p=><PollBallot key={p.id} poll={p} run={run} busy={busy}/>)}
  </div>
 </details>;
}
