import React,{useEffect,useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
const box='rounded-lg border p-3 space-y-3';
const input='mt-1 min-h-11 w-full rounded border bg-background px-2';
const timings={after_vote:'After voting',live:'While open',closed_only:'After closing',admins_only:'Managers only'};
const question=()=>({label:'',type:'single_choice',options:['',''],required:true});
const blank=kind=>({title:'',questions:[question()],resultsVisibility:kind==='poll'?'after_vote':'admins_only',deadline:''});
const emptyAnswers={};
const errorLabels={invalid_questions:'Check the title, questions, distinct choices and deadline.',
 invalid_answers:'Answer each required question and check your choices.',cannot_open:'Check the audience and deadline before opening.',
 limit_reached:'This area has reached its limit.'};

function Metrics({item}){
 const result=item.results;
 return <details className="rounded border p-2" open={item.status==='closed'?true:undefined}>
  <summary className="min-h-11 py-2 cursor-pointer text-sm font-medium">Results and response rate</summary>
  <p className="text-sm">{result.responses} of {result.invited} invited responded ({result.completionRate}%)</p>
  {item.questions.map(q=>{
   const m=result.questions.find(x=>x.id===q.id);
   if(!m)return null;
   const max=Math.max(0,...(m.counts??[]).map(o=>o.votes));
   const leaders=q.options.filter(o=>max>0&&m.counts?.find(c=>c.id===o.id)?.votes===max);
   return <div key={q.id} className="mt-2 border-t pt-2 text-sm space-y-1">
    <strong>{q.label}</strong><p>{m.answered} answered · {m.skipped} skipped</p>
    {q.type!=='text'&&<ul className="space-y-1">
     {q.options.map(o=>{const c=m.counts?.find(x=>x.id===o.id);
      return <li key={o.id}>{o.label}: {c?.votes??0} ({c?.percent??0}%)</li>;})}
    </ul>}
    {leaders.length>0&&<p>{leaders.length>1?'Joint top choices: ':'Top choice: '}{leaders.map(o=>o.label).join(', ')}</p>}
    {q.type==='multiple_choice'&&<p>Percentages are of people who answered; they can add up to more than 100%.</p>}
    {Array.isArray(m.written)&&m.written.length>0&&<details className="border rounded p-2">
     <summary className="min-h-11 cursor-pointer py-2">Written feedback ({m.written.length})</summary>
     <ul className="space-y-1">{m.written.map((feedback,i)=><li className="whitespace-pre-wrap break-words border-t pt-1" key={i}>{feedback}</li>)}</ul>
    </details>}
   </div>;
  })}
 </details>;
}
function Ballot({item,run,busy}){
 const [answers,setAnswers]=useState(item.answers??emptyAnswers);
 useEffect(()=>setAnswers(item.answers??emptyAnswers),[item.ballotRevision]);
 const caption=item.kind==='survey'?'response':'vote';
 const valid=item.questions.every(q=>!q.required||(q.type==='text'?answers[q.id]?.trim():answers[q.id]?.length));
 const changed=JSON.stringify(answers)!==JSON.stringify(item.answers??emptyAnswers);
 const base={itemId:item.id,ballotRevision:item.ballotRevision};
 function toggle(q,id,checked){
  setAnswers(previous=>{
   const picks=previous[q.id]??[];
   return {...previous,[q.id]:q.type==='multiple_choice'?(checked?[...picks,id]:picks.filter(v=>v!==id)):[id]};
  });
 }
 return <div className={box}>
  <h4 className="font-semibold break-words">{item.title}</h4>
  <p className="text-sm">{item.status==='draft'?'Draft':item.status==='closed'?'Closed':'Open'}</p>
  {item.closesAt!=null&&<p className="text-sm">Deadline: {new Date(item.closesAt).toLocaleString('en-IE')}</p>}
  {item.canAnswer&&<div className="space-y-3">
   {item.questions.map(q=>q.type==='text'?<label key={q.id} className="block text-sm">{q.label}{q.required?' (required)':''}
    <textarea className={input} maxLength={750} value={answers[q.id]??''} disabled={busy}
     onChange={event=>setAnswers(previous=>({...previous,[q.id]:event.target.value}))}/>
   </label>:<fieldset key={q.id} className="space-y-2">
    <legend className="font-medium text-sm">{q.label}{q.required?' (required)':''} · {q.type==='multiple_choice'?'Choose one or more':'Choose one'}</legend>
    {q.options.map(opt=><label key={opt.id} className="flex min-h-11 items-center gap-2 rounded border p-2 text-sm">
     <input name={item.id+'-'+q.id} type={q.type==='multiple_choice'?'checkbox':'radio'} checked={(answers[q.id]??[]).includes(opt.id)} disabled={busy}
      onChange={event=>toggle(q,opt.id,event.target.checked)}/><span className="break-all">{opt.label}</span>
    </label>)}
   </fieldset>)}
   <div className="flex flex-wrap gap-2">
    <Button className="min-h-11" type="button" disabled={busy||!valid||(!changed&&item.submitted)}
     onClick={()=>run({type:'answer',...base,answers})}>
     {item.submitted?'Save changed '+caption:item.kind==='survey'?'Submit survey':'Vote'}
    </Button>
    {item.submitted&&<Button className="min-h-11" type="button" variant="outline" disabled={busy}
     onClick={()=>run({type:'withdraw',...base})}>Withdraw {caption}</Button>}
   </div>
  </div>}
  {item.results?<Metrics item={item}/>:<p className="text-sm">Results: {timings[item.resultsVisibility]}.</p>}
  {item.canManage&&['draft','open'].includes(item.status)&&<Button className="min-h-11" type="button" variant="outline" disabled={busy}
   onClick={()=>run({type:item.status==='draft'?'open':'close',itemId:item.id,revision:item.revision})}>
   {(item.status==='draft'?'Open ':'Close ')+item.kind}
  </Button>}
 </div>;
}

function Composer({kind,form,setForm,busy,run}){
 const timingsForKind=kind==='poll'?Object.entries(timings):Object.entries(timings).filter(([v])=>['admins_only','closed_only'].includes(v));
 function edit(index,patch){setForm({...form,questions:form.questions.map((q,i)=>i===index?{...q,...patch}:q)});}
 return <form className={box} onSubmit={e=>{e.preventDefault();void run({type:'create',title:form.title,questions:form.questions,
  resultsVisibility:form.resultsVisibility,closesAt:form.deadline?Date.parse(form.deadline):null});}}>
  <label className="block text-sm">{kind==='poll'?'Poll title':'Survey title'}<input className={input} value={form.title} maxLength={180} required
   onChange={e=>setForm({...form,title:e.target.value})}/></label>
  {form.questions.map((q,i)=><fieldset key={i} className={box}>
   <legend className="font-semibold text-sm">Question {i+1}</legend>
   <label className="block text-sm">Question {i+1} text<input className={input} value={q.label} maxLength={180} required onChange={e=>edit(i,{label:e.target.value})}/></label>
   <label className="block text-sm">Answer type {i+1}<select className={input} value={q.type} onChange={e=>edit(i,{type:e.target.value})}>
    <option value="single_choice">One choice</option><option value="multiple_choice">Multiple choices</option>
    {kind==='survey'&&<option value="text">Written response</option>}
   </select></label>
   {q.type!=='text'&&q.options.map((value,n)=><div className="flex items-end gap-2" key={n}>
    <label className="min-w-0 flex-auto text-sm">Question {i+1} choice {n+1}<input className={input} value={value} maxLength={100} required
     onChange={e=>edit(i,{options:q.options.map((v,k)=>k===n?e.target.value:v)})}/></label>
    {q.options.length>2&&<Button type="button" aria-label={'Remove question '+(i+1)+' choice '+(n+1)} className="min-h-11" variant="outline"
     onClick={()=>edit(i,{options:q.options.filter((_,k)=>k!==n)})}>Remove</Button>}
   </div>)}
   {q.type!=='text'&&q.options.length<12&&<Button type="button" className="min-h-11" variant="outline"
    onClick={()=>edit(i,{options:[...q.options,'']})}>Add a choice</Button>}
   <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={q.required} onChange={e=>edit(i,{required:e.target.checked})}/>Required</label>
   {form.questions.length>1&&<Button type="button" variant="outline" className="min-h-11"
    onClick={()=>setForm({...form,questions:form.questions.filter((_,k)=>k!==i)})}>Remove question {i+1}</Button>}
  </fieldset>)}
  {form.questions.length<12&&<Button type="button" variant="outline" className="min-h-11"
   onClick={()=>setForm({...form,questions:[...form.questions,question()]})}>Add question</Button>}
  <label className="block text-sm">Show results<select className={input} value={form.resultsVisibility}
   onChange={e=>setForm({...form,resultsVisibility:e.target.value})}>{timingsForKind.map(([v,name])=><option key={v} value={v}>{name}</option>)}</select></label>
  <label className="block text-sm">Deadline (optional, local time)<input className={input} type="datetime-local" value={form.deadline}
   onChange={e=>setForm({...form,deadline:e.target.value})}/></label>
  <div className="flex flex-wrap gap-2">
   <Button type="submit" className="min-h-11" disabled={busy}>Save draft</Button>
   <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={()=>setForm(null)}>Cancel draft</Button>
  </div>
 </form>;
}
function QuestionnaireArea({kind,request,manager}){
 const [list,setList]=useState(null),[form,setForm]=useState(null),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const lock=useRef(false), attempt=useRef(null);
 const action='rallyhub_'+kind;
 const caption=kind.charAt(0).toUpperCase()+kind.slice(1);
 async function read(){
  const data=await request({action,type:'list'});
  if(data?.success!==true||!Array.isArray(data.items))throw Error('Feedback unavailable.');
  setList(data.items);
 }
 async function refresh(){
  try{setMessage('');await read()}catch{setList(null);setMessage('Could not load '+kind+'s.');}
 }
 async function run(fields){
  if(lock.current)return;
  lock.current=true;setBusy(true);setMessage('');
  const key=JSON.stringify(fields);
  if(attempt.current?.key!==key)attempt.current={key,id:crypto.randomUUID()};
  try{
   const data=await request({action,...fields,operationId:attempt.current.id});
   if(data?.success!==true)throw Error('Feedback change not verified.');
   attempt.current=null;
   if(['saved','already_saved'].includes(data.status)){
    if(fields.type==='create')setForm(null);
    const ballot=kind==='survey'?'Response':'Vote';
    setMessage({create:caption+' saved as a draft.',open:caption+' opened.',close:caption+' closed.',answer:ballot+' saved.',withdraw:ballot+' withdrawn.'}[fields.type]);
   }else setMessage(errorLabels[data.status]||'No change was made.');
  }catch{setMessage('Could not verify the change. Check the refreshed list.');}
  finally{try{await read()}catch{}finally{lock.current=false;setBusy(false)}}
 }
 return <details className="rounded-lg border p-3" onToggle={e=>{if(e.currentTarget.open)void refresh();}}>
  <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">{caption}s</summary>
  <div className="space-y-3">
   <div className="flex flex-wrap gap-2">
    <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={refresh}>Refresh {kind}s</Button>
    {manager&&!form&&<Button type="button" className="min-h-11" onClick={()=>setForm(blank(kind))}>New {kind}</Button>}
   </div>
   {manager&&form&&<Composer kind={kind} form={form} setForm={setForm} busy={busy} run={run}/>}
   {message&&<p role="status" className="text-sm">{message}</p>}
   {list?.length===0&&<p className="text-sm">No {kind}s here yet.</p>}
   {list?.map(p=><Ballot key={p.id} item={p} run={run} busy={busy}/>)}
  </div>
 </details>;
}

// Manager and ordinary member views share the same standalone component.
export default function RallyHubQuickPolls({request,manager=false}){
 return <section aria-label="Polls and surveys" className="space-y-3">
  <QuestionnaireArea kind="poll" request={request} manager={manager}/>
  <QuestionnaireArea kind="survey" request={request} manager={manager}/>
 </section>;
}
