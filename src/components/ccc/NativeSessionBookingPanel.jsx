import React,{useEffect,useRef,useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {base44} from '@/api/base44Client';
import {findSessionResponses,groupSessionResponses} from '@/lib/ccc/nativeSessionResponses.mjs';
import {Button} from '@/components/ui/button';

import {availableSessionResponses} from '@/lib/ccc/nativeSessionActions.mjs';
import {nativeSessionAttendanceCsv,safeExportFilename} from '@/lib/ccc/registrationExports.mjs';

const sendBookingRequest=async request=>(await base44.functions.invoke('memberSessionBookings',request)).data;
const actionNames={accept:'Accept',decline:'Decline',cancel:'Cancel booking'};
const statuses={invited:'Invited',confirmed:'Booked',waiting:'Waitlisted',offered:'Place offered',
 declined:'Declined',cancelled:'Cancelled',expired:'Offer expired',payment_due:'Not booked',payment_review:'Not booked'};
const label=s=>statuses[s]||'Status unavailable';
const practiceTime=new Intl.DateTimeFormat('en-IE',{hour:'numeric',minute:'2-digit',timeZone:'Europe/Dublin'});
const tones={
 confirmed:'border-emerald-700 bg-emerald-700 text-white',
 waiting:'border-blue-700 bg-blue-700 text-white',
 offered:'border-blue-800 bg-blue-800 text-white',
 invited:'border-amber-400 bg-amber-300 text-slate-950',
 payment_due:'border-amber-400 bg-amber-300 text-slate-950',
 payment_review:'border-amber-400 bg-amber-300 text-slate-950',
 declined:'border-rose-700 bg-rose-700 text-white',
 cancelled:'border-slate-300 bg-slate-100 text-slate-900',
};
function BookingBadge({row,host=false}){
 return <span className={'inline-flex max-w-full items-center rounded-full border px-2.5 py-1 text-sm font-semibold '+(tones[row.status]||tones.cancelled)}>
  {row.paid&&row.status==='confirmed'?'Booked & paid':host&&['invited','payment_due','payment_review'].includes(row.status)?'Not answered':label(row.status)}
 </span>;
}
const time=new Intl.DateTimeFormat('en-IE',{weekday:'short',day:'numeric',month:'short',hour:'numeric',minute:'2-digit',timeZone:'Europe/Dublin'});
const refundLabel={queued:'Manual refund review requested',refund_review:'Refund needs verification',refunded:'Refund verified',within_24h:'No refund: cancelled within 24 hours'};
const sessionDate=new Intl.DateTimeFormat('en-IE',{weekday:'long',day:'numeric',month:'long',timeZone:'Europe/Dublin'});
const sessionClock=new Intl.DateTimeFormat('en-IE',{hour:'numeric',minute:'2-digit',timeZone:'Europe/Dublin'});
/** Keep the event heading independent of the RSVP and payment status.
 * Booking artwork will be loaded only using the authorized media route. */
function SessionEventHeader({session,practice}){
 const url=typeof session.posterUrl==='string'&&/^\/api\/member-session-media\/[A-Za-z0-9_-]{1,160}$/.test(session.posterUrl)?session.posterUrl:null;
 const [badPoster,setBadPoster]=useState(false);
 useEffect(()=>setBadPoster(false),[url]);
 return <header className="overflow-hidden rounded-xl border border-slate-200 bg-background">
  {url&&!badPoster&&<img src={url} alt={session.posterAlt||'Session poster'} onError={()=>setBadPoster(true)} loading="lazy" decoding="async" className="max-h-72 w-full bg-slate-100 object-contain"/>}
  <div className="space-y-2 bg-slate-900 p-4 text-white">
   <div className="flex items-start justify-between gap-3"><span className="rounded-full bg-sky-400 px-3 py-1 text-xs font-bold uppercase tracking-wide text-slate-950">Club session</span><BookingBadge row={session}/></div>
   <h3 className="text-xl font-bold leading-tight sm:text-2xl">{session.title}</h3>
   <p className="text-sm font-semibold">{practice?'Practice clock · '+practiceTime.format(session.startsAt):sessionDate.format(session.startsAt)}</p>
   <p className="text-base">{sessionClock.format(session.startsAt)}{Number.isSafeInteger(session.endsAt)&&session.endsAt>session.startsAt?' – '+sessionClock.format(session.endsAt):''}</p>
   {session.venue&&<p className="text-sm font-medium">{session.venue}</p>}
  </div>
  <div className="flex flex-wrap justify-between gap-2 p-3 text-sm font-medium"><span>{session.booked} / {session.capacity} attending</span><span>{session.feeMinor>0?price(session):'Free session'}</span></div>
  {session.description&&<p className="px-3 pb-3 text-sm">{session.description}</p>}
 </header>;
}
const sumUpHostedLink=(value)=>{
 try{const u=new URL(value);return u.origin==='https://checkout.sumup.com'&&!u.username&&!u.password&&/^\/pay\/[a-zA-Z0-9_-]+\/?$/.test(u.pathname);}
 catch{return false}
};
function price(row){
 if(!Number.isSafeInteger(row.feeMinor)||row.feeMinor<=0||!['EUR','GBP'].includes(row.currency))return '';
 return new Intl.NumberFormat('en-IE',{style:'currency',currency:row.currency}).format(row.feeMinor/100);
}
const capacity=item=>`${item.booked} of ${item.capacity} booked${item.held>0?` · ${item.held} reserved`:''}`;

const responseTone={
 green:tones.confirmed,
 blue:tones.waiting,
 amber:tones.invited,
 red:tones.declined,
 neutral:'border-border text-foreground',
};

const audiences={all:'All invitees',unanswered:'Not answered',booked:'Booked',waiting:'Waiting list',unpaid:'Unpaid'};
function HostSessionMessage({roster,request,refresh}){
 const [audience,setAudience]=useState('unanswered');
 const [kind,setKind]=useState('reminder');
 const [messageText,setText]=useState('');
 const [status,setStatus]=useState('');
 const [busy,setBusy]=useState(false);
 const lock=useRef(false);
 const attempt=useRef(null);
 async function queue(event){
  event.preventDefault();
  if(lock.current||!messageText.trim()||!roster.messageAudiences[audience])return;
  lock.current=true;setBusy(true);setStatus('');
  const signature=JSON.stringify([kind,audience,messageText.trim()]);
  if(attempt.current?.signature!==signature)attempt.current={signature,id:crypto.randomUUID()};
  try{
   const result=await request({action:'host_queue_message',sessionId:roster.id,revision:roster.revision,operationId:attempt.current.id,
    kind,audience,messageText});
   if(result?.success!==true)throw Error('Queue outcome unverified.');
   attempt.current=null;
   if(result.status==='queued'){
    setText('');setStatus(result.count+' queued for Comms Centre. Not sent.');
   }else if(result.status==='already_queued'){
    setText('');setStatus('Already queued for Comms Centre. Not sent.');
   }else setStatus('No eligible recipients to queue.');
  }catch{setStatus('The queue was not verified. Refresh before trying again.');}
  finally{try{await refresh()}finally{setBusy(false);lock.current=false}}
 }
 return <details className="rounded-lg border p-3">
  <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">Message invitees</summary>
  <form className="space-y-2" onSubmit={queue}>
   <p className="text-sm">Official messages go through Comms Centre, not the session discussion.</p>
   <div className="grid gap-2 sm:grid-cols-2">
    <label className="text-sm">Audience<select value={audience} onChange={e=>setAudience(e.target.value)}
     className="mt-1 min-h-11 w-full rounded border bg-background px-2">
     {Object.entries(audiences).map(([k,label])=><option key={k} value={k}>{label} ({roster.messageAudiences[k]||0})</option>)}
    </select></label>
    <label className="text-sm">Message type<select value={kind} onChange={e=>setKind(e.target.value)} className="mt-1 min-h-11 w-full rounded border bg-background px-2">
     <option value="reminder">Reminder</option><option value="announcement">Announcement</option>
    </select></label>
   </div>
   <label className="block text-sm">Message<textarea maxLength={750} value={messageText} onChange={e=>setText(e.target.value)}
    className="mt-1 min-h-20 w-full rounded border bg-background p-2"/></label>
   <Button type="submit" className="min-h-11" disabled={busy||!messageText.trim()||!roster.messageAudiences[audience]}>Queue in Comms Centre</Button>
   {status&&<p role="status" className="text-sm">{status}</p>}
  </form>
 </details>;
}
function SessionDiscussion({sessionId,request}){
 const [open,setOpen]=useState(false);
 const [entries,setEntries]=useState([]);
 const [message,setMessage]=useState('');
 const [status,setStatus]=useState('');
 const [busy,setBusy]=useState(false);
 const pending=useRef(false);
 const attempt=useRef(null);
 async function load(){
  const result=await request({action:'session_comments',sessionId});
  if(result?.success!==true||!Array.isArray(result.comments))throw Error('Discussion unavailable.');
  setEntries(result.comments);
 }
 async function refresh(){
  try{setStatus('');await load()}catch{setEntries([]);setStatus('Discussion unavailable.');}
 }
 async function post(event){
  event.preventDefault();
  if(!message.trim()||pending.current)return;
  pending.current=true;setBusy(true);setStatus('');
  const trimmed=message.trim();
  if(attempt.current?.text!==trimmed)attempt.current={text:trimmed,id:crypto.randomUUID()};
  try{
   const result=await request({action:'session_post_comment',sessionId,text:trimmed,operationId:attempt.current.id});
   if(result?.success!==true||!['saved','already_saved'].includes(result.status))throw Error('Comment not verified.');
   attempt.current=null;setMessage('');await load();
  }catch{setStatus('Could not confirm the comment. Refresh before trying again.');}
  finally{setBusy(false);pending.current=false}
 }
 return <details className="rounded-lg border p-3" onToggle={e=>{if(e.currentTarget.open&&!open){setOpen(true);void refresh();}else if(!e.currentTarget.open)setOpen(false);}}>
  <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">Session discussion</summary>
  {open&&<div className="space-y-2">
   <p className="text-sm">Visible to eligible people invited to this session. This does not send an official message.</p>
   <Button type="button" className="min-h-11" variant="outline" onClick={refresh}>Refresh discussion</Button>
   {entries.length===0?<p className="text-sm">No comments yet.</p>:<ul className="space-y-2">
    {entries.map(c=><li key={c.id} className="rounded border p-2 text-sm"><strong>{c.displayName}</strong><p className="whitespace-pre-wrap break-words">{c.text}</p></li>)}
   </ul>}
   <form onSubmit={post} className="space-y-2">
    <label className="block text-sm">Comment<textarea maxLength={500} value={message} onChange={e=>setMessage(e.target.value)}
     className="mt-1 min-h-16 w-full rounded border bg-background p-2"/></label>
    <Button type="submit" className="min-h-11" disabled={busy||!message.trim()}>Post comment</Button>
   </form>
   {status&&<p role="status" className="text-sm">{status}</p>}
  </div>}
 </details>;
}
function SessionVolunteers({sessionId,request,host=false,refreshRoster}){
 const [state,setState]=useState(null);
 const [title,setTitle]=useState('');
 const [capacity,setCapacity]=useState('1');
 const [busy,setBusy]=useState(false);
 const [status,setStatus]=useState('');
 const lock=useRef(false);
 async function load(){
  const data=await request({action:'session_tasks',sessionId});
  if(data?.success!==true||!Array.isArray(data.tasks))throw Error('Volunteer tasks unavailable.');
  setState(data);
 }
 async function refresh(){
  try{setStatus('');await load()}catch{setState(null);setStatus('Could not load volunteer tasks.');}
 }
 async function submit(type,taskId){
  if(lock.current||!state)return;
  lock.current=true;setBusy(true);setStatus('');
  try{
   const data=await request({action:'session_change_task',sessionId,revision:state.revision,operationId:crypto.randomUUID(),
    type,taskId,title,capacity:Number(capacity)});
   if(data?.success!==true)throw Error('Change not verified.');
   if(data.status==='saved'||data.status==='already_saved'){
    if(type==='create')setTitle('');
    setStatus('Volunteer task updated.');
   }else setStatus(data.status==='task_full'?'All places for this task are filled.':'No change was made.');
  }catch{setStatus('Could not verify the change. Check the refreshed tasks.');}
  finally{
   try{await load();await refreshRoster?.();}catch{}finally{lock.current=false;setBusy(false)}
  }
 }
 return <details className="rounded-lg border p-3" onToggle={e=>{if(e.currentTarget.open)void refresh();}}>
  <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">Volunteer tasks</summary>
  {host&&state&&<form className="space-y-2" onSubmit={e=>{e.preventDefault();void submit('create');}}>
   <label className="block text-sm">Task name<input value={title} onChange={e=>setTitle(e.target.value)} maxLength={100}
    className="mt-1 min-h-11 w-full rounded border bg-background px-2"/></label>
   <label className="block text-sm">Volunteer places<input type="number" min={1} max={12} value={capacity} onChange={e=>setCapacity(e.target.value)}
    className="mt-1 min-h-11 w-24 rounded border bg-background px-2"/></label>
   <Button type="submit" className="min-h-11" disabled={busy||!title.trim()}>Add volunteer task</Button>
  </form>}
  {state?.tasks.length===0&&<p className="text-sm">No volunteer tasks yet.</p>}
  {state?.tasks.length>0&&<ul className="mt-2 space-y-2">
   {state.tasks.map(t=><li key={t.id} className="rounded border p-2 text-sm">
    <strong>{t.title}</strong><p>{t.filled} of {t.capacity} places filled{t.closed?' · Closed':''}{t.joined?' · You volunteered':''}</p>
    {host&&t.volunteers?.length>0&&<p>Volunteers: {t.volunteers.map(v=>v.name).join(', ')}</p>}
    {host&&!t.closed&&<Button type="button" className="min-h-11" variant="outline" disabled={busy} onClick={()=>submit('close',t.id)}>Close task</Button>}
    {!host&&t.joined&&<Button type="button" className="min-h-11" variant="outline" disabled={busy} onClick={()=>submit('release',t.id)}>Withdraw from task</Button>}
    {!host&&!t.joined&&!t.closed&&t.filled<t.capacity&&<Button type="button" className="min-h-11" variant="outline" disabled={busy}
     onClick={()=>submit('join',t.id)}>Volunteer</Button>}
   </li>)}
  </ul>}
  {state&&<Button type="button" className="mt-2 min-h-11" variant="outline" disabled={busy} onClick={refresh}>Refresh tasks</Button>}
  {status&&<p role="status" className="text-sm">{status}</p>}
 </details>;
}
function SessionSportingRoster({sessionId,request}){
 const [data,setData]=useState(null);
 const [busy,setBusy]=useState(false);
 const [status,setStatus]=useState('');
 const inFlight=useRef(false);
 async function run(stage=false){
  if(inFlight.current)return;
  inFlight.current=true;setBusy(true);setStatus('');
  try{
   const r=await request({action:stage?'sport_stage_roster':'sport_roster',sessionId,revision:data?.preview?.revision});
   if(r?.success!==true)throw Error('Roster not verified.');
   setData(r);
   if(stage)setStatus(['staged','already_staged'].includes(r.status)?'Roster prepared. No competition draft was changed.':'Roster not prepared.');
  }catch{setStatus('Could not verify the roster. Refresh before continuing.');}
  finally{inFlight.current=false;setBusy(false);}
 }
 return <details className="rounded-lg border p-3" onToggle={e=>{if(e.currentTarget.open)void run();}}>
  <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">Sporting roster</summary>
  <p className="text-sm">Only checked-in players with confirmed places. This does not start or publish a competition.</p>
  {data?.preview&&<div className="mt-2 space-y-1">
   <strong>{data.preview.title} · {data.preview.count} players</strong>
   <ul className="text-sm">{data.preview.rows.map((r,i)=><li key={i}>{r.name}{r.verified?'':' · Player link needs review'}</li>)}</ul>
  </div>}
  {data?.status==='not_enough_players'&&<p className="text-sm">At least four verified players are needed.</p>}
  {data?.status==='not_linked'&&<p className="text-sm">No approved sporting draft is linked.</p>}
  <div className="mt-2 flex flex-wrap gap-2">
   <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={()=>run()}>Refresh sporting roster</Button>
   {data?.status==='ready'&&<Button type="button" className="min-h-11" disabled={busy} onClick={()=>run(true)}>Prepare roster</Button>}
  </div>
  {status&&<p role="status" className="text-sm">{status}</p>}
 </details>;
}
const guestLabels={
 ready_for_guest_review:'Ready for guest review',
 requires_exact_guest_link:'Needs a link to this exact session',
 requires_shared_capacity:'Needs verified shared booking capacity',
 requires_policy_review:'Guest policy needs review',
 session_full:'This session is full',
 not_available:'Guest review unavailable',
};

function HostGuestReview({sessionId,request}){
 const [view,setView]=useState(null), [message,setMessage]=useState(''), [busy,setBusy]=useState(false);
 const lock=useRef(false);
 async function load(){
  const data=await request({action:'host_guest_requests',sessionId});
  if(data?.success!==true||!Array.isArray(data.rows))throw Error('Guest requests unavailable.');
  setView(data);
 }
 async function refresh(){
  try{setMessage('');await load()}catch{setView(null);setMessage('Unable to verify guest requests.');}
 }
 async function stage(id){
  if(lock.current||!view||view.rows.find(r=>r.id===id)?.status!=='ready_for_guest_review')return;
  lock.current=true;setBusy(true);setMessage('');
  try{
   const data=await request({action:'host_stage_guest',sessionId,guestRequestId:id,revision:view.revision});
   if(data?.success!==true)throw Error('Guest review not verified.');
   setMessage(['staged','already_staged'].includes(data.status)?'Guest review prepared. No seat has been held and no invitation has been sent.':
    guestLabels[data.status]||'Guest review could not be prepared.');
  }catch{setMessage('Could not verify the guest review. Refresh before trying again.');}
  finally{try{await load()}catch{}finally{lock.current=false;setBusy(false)}}
 }
 return <details className="rounded-lg border p-3" onToggle={e=>{if(e.currentTarget.open)void refresh();}}>
  <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">Guest requests</summary>
  <div className="space-y-2">
   <p className="text-sm">Review only. Guests still go through the normal approval, consent and payment checks.</p>
   <Button type="button" className="min-h-11" variant="outline" disabled={busy} onClick={refresh}>Refresh guest requests</Button>
   {view?.rows.length===0&&<p className="text-sm">No matching guest requests.</p>}
   {view?.rows.map(r=><div key={r.id} className="rounded border p-2 text-sm space-y-1">
    <strong>{r.name}</strong><p>{guestLabels[r.status]||'Needs review'}</p>
    {r.status==='ready_for_guest_review'&&<Button type="button" className="min-h-11" variant="outline" disabled={busy} onClick={()=>stage(r.id)}>Prepare guest review</Button>}
   </div>)}
   {message&&<p role="status" className="text-sm">{message}</p>}
  </div>
 </details>;
}
function HostRequestedCancellation({row,roster,request,refresh}){
 const [reason,setReason]=useState(''),[asked,setAsked]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const lock=useRef(false),attempt=useRef(null);
 async function cancel(event){
  event.preventDefault();
  if(lock.current||!asked||reason.trim().length<5)return;
  lock.current=true;setBusy(true);setMessage('');
  const key=reason.trim();
  if(attempt.current?.key!==key)attempt.current={key,id:crypto.randomUUID()};
  try{
   const data=await request({action:'host_cancel_booking',sessionId:roster.id,personId:row.personId,revision:roster.revision,
    operationId:attempt.current.id,confirmAtMemberRequest:true,reason:key});
   if(data?.success!==true)throw Error('Cancellation not verified.');
   attempt.current=null;setReason('');setAsked(false);
   setMessage(data.status==='payment_review'?'Cancellation requested. The payment must be checked before the seat can be released.':
    data.status==='already_saved'?'Cancellation already recorded.':'Cancellation recorded. No refund was issued.');
  }catch{setMessage('Could not verify the cancellation. Check the latest roster before trying again.');}
  finally{try{await refresh()}finally{lock.current=false;setBusy(false)}}
 }
 return <details className="w-full rounded border p-2">
  <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">Cancel at member’s request</summary>
  <form className="space-y-2" onSubmit={cancel}>
   <p className="text-sm">For a cancellation the member already asked for. This does not issue a refund.</p>
   <label className="block text-sm">Cancellation reason<input value={reason} onChange={e=>setReason(e.target.value)}
    maxLength={200} required minLength={5} className="mt-1 min-h-11 w-full rounded border bg-background px-2"/></label>
   <label className="flex items-center gap-2 text-sm min-h-11"><input type="checkbox" checked={asked}
    onChange={e=>setAsked(e.target.checked)}/>The member asked me to cancel</label>
   <Button type="submit" className="min-h-11" variant="destructive" disabled={busy||!asked||reason.trim().length<5}>Record cancellation</Button>
   {message&&<p role="status" className="text-sm">{message}</p>}
  </form>
 </details>;
}
const overrideLabels={book_without_payment:'Book without payment',decline:'Decline for member',add_to_waitlist:'Add to waiting list',remove_from_waitlist:'Remove from waiting list'};
function BookingOverride({roster,request,refresh}){
 const [person,setPerson]=useState(''),[decision,setDecision]=useState('book_without_payment'),[reason,setReason]=useState('');
 const [message,setMessage]=useState('');
 const [saving,setSaving]=useState(false);
 const lock=useRef(false);
 const candidates=[...roster.rows,...(roster.inviteCandidates??[])].sort((a,b)=>a.displayName.localeCompare(b.displayName,'en-IE'));
 async function submit(event){
  event.preventDefault();
  if(lock.current||!person||reason.trim().length<5)return;
  lock.current=true;setSaving(true);setMessage('');
  try{
   const r=await request({action:'host_override_booking',sessionId:roster.id,personId:person,
    decision,reason,revision:roster.revision,operationId:crypto.randomUUID()});
   if(!r.success)throw Error('Not saved');
   setMessage(({saved:'Override saved.',already_saved:'Override already saved.',session_full:'No free place. Change the roster before placing this member.',
    payment_review_required:'This member has a payment on record. Use cancellation and payment review instead.'})[r.status]??'No change was made.');
   if(r.status==='saved')setReason('');
  }catch{setMessage('Override not verified. Check the refreshed roster.');}
  finally{try{await refresh()}finally{setSaving(false);lock.current=false;}}
 }
 return <details className="rounded-lg border border-violet-300 bg-violet-50 p-3 text-violet-950">
  <summary className="min-h-11 cursor-pointer py-2 font-semibold">Booking overrides</summary>
  <form className="space-y-3" onSubmit={submit}>
   <p className="text-sm">A manual place does not collect money or issue a payment receipt. Capacity and payment safeguards still apply.</p>
   <div className="grid gap-3 sm:grid-cols-2">
    <label className="min-w-0 text-sm font-medium">Member for override
     <select className="mt-1 min-h-11 w-full rounded-md border bg-white px-2" value={person} onChange={e=>setPerson(e.target.value)}>
      <option value="">Choose a member</option>{candidates.map(p=><option key={p.personId} value={p.personId}>{p.displayName}</option>)}
     </select>
    </label>
    <label className="min-w-0 text-sm font-medium">Override action
     <select className="mt-1 min-h-11 w-full rounded-md border bg-white px-2" value={decision} onChange={e=>setDecision(e.target.value)}>
      {Object.entries(overrideLabels).filter(([id])=>roster.canOverrideBooking||id==='book_without_payment')
       .map(([id,label])=><option key={id} value={id}>{label}</option>)}
     </select>
    </label>
   </div>
   <label className="block text-sm font-medium">Internal reason
    <input className="mt-1 min-h-11 w-full rounded-md border bg-white px-2" maxLength={200} required minLength={5} value={reason} onChange={e=>setReason(e.target.value)}/>
   </label>
   <Button type="submit" className="min-h-11" disabled={saving||!person||reason.trim().length<5}>Save booking override</Button>
   {message&&<p role="status" className="text-sm">{message}</p>}
  </form>
 </details>;
}
function AttendanceLimit({roster,request,refresh}){
 const [value,setValue]=useState(String(roster.capacity));
 const [reason,setReason]=useState('');
 const [message,setMessage]=useState('');
 const [busy,setBusy]=useState(false);
 const lock=useRef(false);
 useEffect(()=>{setValue(String(roster.capacity));},[roster.capacity]);
 const commitments=roster.booked+roster.held;
 const capacity=Number(value);
 const valid=value.trim()!==''&&Number.isSafeInteger(capacity)&&capacity>=Math.max(1,commitments)&&capacity<=500;
 async function save(event){
  event.preventDefault();
  if(lock.current||!valid||reason.trim().length<5||capacity===roster.capacity)return;
  lock.current=true;setBusy(true);setMessage('');
  try{
   const r=await request({action:'host_change_capacity',sessionId:roster.id,revision:roster.revision,operationId:crypto.randomUUID(),capacity,reason:reason.trim()});
   if(r.success!==true)throw Error('Capacity not verified');
   if(['saved','already_saved'].includes(r.status)){setMessage('Attendance limit updated. Waiting list offers are automatic when places open.');setReason('');}
   else if(r.status==='below_commitments')setMessage('Existing bookings or checkout holds prevent this reduction. Refresh and choose a higher limit.');
   else setMessage(r.status==='unchanged'?'Attendance limit unchanged.':'Attendance limit not changed.');
  }catch{setMessage('Could not verify the change. Check the refreshed session before retrying.');}
  finally{try{await refresh()}finally{setBusy(false);lock.current=false;}}
 }
 return <details className="rounded-xl border border-slate-200 bg-background p-3">
  <summary className="min-h-11 cursor-pointer py-2 font-semibold">Attendance limit · {roster.capacity}</summary>
  <form className="space-y-3" onSubmit={save}>
   <p className="text-sm">Protects {roster.booked} confirmed {roster.booked===1?'place':'places'}{roster.held>0?' and active checkout or waiting list holds':''}. Increasing the limit can offer places to the next eligible people.</p>
   <label className="block text-sm font-medium">Maximum attendance
    <input className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3" type="number" inputMode="numeric" min={Math.max(1,commitments)} max={500} step={1} value={value} onChange={event=>setValue(event.target.value)} required/>
   </label>
   {!valid&&<p role="alert" className="text-sm text-rose-800">Choose a whole number from {Math.max(1,commitments)} to 500.</p>}
   <label className="block text-sm font-medium">Reason for change
    <input className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3" value={reason} onChange={event=>setReason(event.target.value)} minLength={5} maxLength={200} required/>
   </label>
   <Button type="submit" className="min-h-11" disabled={busy||!valid||reason.trim().length<5||capacity===roster.capacity}>{busy?'Saving…':'Save attendance limit'}</Button>
   {message&&<p role="status" className="text-sm">{message}</p>}
  </form>
 </details>;
}
function HostResponses({roster,request,refresh}){
 const [selection,setSelection]=useState('all');
 const [search,setSearch]=useState('');
 const groups=groupSessionResponses(roster.rows);
 const rows=findSessionResponses(groups,selection,search);
 const [invitee,setInvitee]=useState('');
 const [saving,setSaving]=useState(false);
 const [message,setMessage]=useState('');
 const lock=useRef(false);
 async function exportAttendance(){
  if(lock.current)return;
  lock.current=true;setSaving(true);setMessage('');
  try{
   // Server rechecks host access and current full roster on explicit click.
   // Do not export the filtered subset, stale query cache, or member data.
   const latest=await refresh({cancelRefetch:false});
   if(latest?.isSuccess!==true||latest?.data?.id!==roster.id||
      !latest.data.report||latest.data.report.confirmed!==latest.data.booked)throw Error('Refresh required.');
   const csv=nativeSessionAttendanceCsv(latest.data);
   const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
   try{
    const anchor=document.createElement('a');anchor.href=url;
    anchor.download=safeExportFilename(latest.data.id,'attendance');
    document.body.appendChild(anchor);try{anchor.click()}finally{anchor.remove()}
   }finally{setTimeout(()=>URL.revokeObjectURL(url),1000)}
   setMessage('Attendance CSV prepared.');
  }catch{setMessage('Could not export a verified attendance roster. Refresh and try again.');}
  finally{lock.current=false;setSaving(false)}
 }
 async function submit(action,personId,attendanceStatus){
  if(lock.current||!personId)return;
  lock.current=true;setSaving(true);setMessage('');
  try{
   const result=await request({action,sessionId:roster.id,personId,attendanceStatus,
    revision:roster.revision,operationId:crypto.randomUUID()});
   if(result?.success!==true)throw Error('Host action could not be verified.');
   const notice=action==='host_invite_member';
   if(notice)setInvitee('');
   if(action==='request_refund_review'){
    setMessage(['queued','already_queued'].includes(result.status)?'Manual review requested. No money has moved.':
     'This cancellation is not eligible for refund review.');
   }else setMessage(result.status==='already_invited'?'That member is already on this roster.':
    notice?'Invitation added for this session.':'Attendance saved.');
  }catch{setMessage('Could not verify the change. Check the refreshed roster.');}
  finally{try{await refresh()}finally{lock.current=false;setSaving(false)}}
 }
 return <>
  <p className="text-sm">{capacity(roster)} · {roster.waiting} waiting{roster.rows.some(r=>r.status==='offered')&&' · '+roster.rows.filter(r=>r.status==='offered').length+' offered'}</p>
  <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by response">
   {[...groups.filter(g=>g.rows.length||g.key!=='other'),{key:'all',label:'All',tone:'neutral',rows:roster.rows}].map(g=>
    <button type="button" key={g.key} aria-pressed={selection===g.key} onClick={()=>setSelection(g.key)}
     className={'min-h-11 rounded-lg border px-3 text-sm font-medium '+responseTone[g.tone]+(selection===g.key?' ring-2 ring-current ring-offset-2':'')}>
     {g.label} <span className="font-bold">{g.rows.length}</span>
    </button>)}
  </div>
  <label className="block text-sm font-medium">Search responses
   <input type="search" value={search} onChange={event=>setSearch(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border bg-background px-3"/>
  </label>
  {roster.canChangeCapacity===true&&<AttendanceLimit roster={roster} request={request} refresh={refresh}/>}
  {roster.canMarkAttendance===true&&<p className="text-sm">
   Attendance: {roster.rows.filter(r=>r.status==='confirmed'&&r.attendanceStatus==='present').length} checked in
   {' · '}{roster.rows.filter(r=>r.status==='confirmed'&&r.attendanceStatus==='no_show').length} no-show
  </p>}
  {roster.report&&<details className="rounded-lg border p-3">
   <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">Attendance and payment summary</summary>
   <div className="grid gap-1 text-sm sm:grid-cols-2">
    <span>Booked: {roster.report.confirmed}</span><span>Checked in: {roster.report.present}</span>
    <span>No-shows: {roster.report.noShow}</span><span>Verified payments: {roster.report.verifiedPayments}</span>
    {roster.report.paymentReview>0&&<span>Payment exceptions for review: {roster.report.paymentReview}</span>}
    <span>Paid cancellations: {roster.report.paidCancellations}</span>
   </div>
   <Button type="button" className="mt-3 min-h-11 w-full sm:w-auto" variant="outline" disabled={saving} onClick={exportAttendance}>Export attendance CSV</Button>
<p className="mt-1 text-xs text-muted-foreground">Confirmed bookings only. Includes names and attendance, not contact or payment details.</p>

  </details>}
  {(roster.canOverrideBooking||roster.canWaivePayment)&&<BookingOverride roster={roster} request={request} refresh={refresh}/> }
  {roster.canQueueMessage&&roster.messageAudiences&&<HostSessionMessage roster={roster} request={request} refresh={refresh}/>}
  {roster.guestHandoffAvailable&&<HostGuestReview sessionId={roster.id} request={request}/>}
  {roster.volunteerAvailable&&<SessionVolunteers host sessionId={roster.id} request={request} refreshRoster={refresh}/>}
  {roster.sportRosterAvailable&&<SessionSportingRoster sessionId={roster.id} request={request}/>}
  {roster.discussionAvailable&&<SessionDiscussion sessionId={roster.id} request={request}/>}
  {roster.canInvite===true&&Array.isArray(roster.inviteCandidates)&&roster.inviteCandidates.length>0&&
   <div className="flex flex-wrap items-end gap-2 rounded-lg border p-3">
    <p className="w-full text-sm font-semibold">One-off invitation</p>
    <p className="w-full text-sm text-muted-foreground">Invite an eligible club member to this session only. Their regular subgroup stays unchanged.</p>
    <label className="min-w-0 flex-auto text-sm font-medium">Find a club member
     <select value={invitee} onChange={event=>setInvitee(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border bg-background px-2">
      <option value="">Choose a member</option>
      {roster.inviteCandidates.map(r=><option key={r.personId} value={r.personId}>{r.displayName}</option>)}
     </select>
    </label>
    <Button type="button" className="min-h-11" disabled={saving||!invitee||(roster.extraInvitationPlaces??Math.max(0,roster.available-roster.waiting))<1} onClick={()=>submit('host_invite_member',invitee)}>Invite once</Button>
    {(roster.extraInvitationPlaces??Math.max(0,roster.available-roster.waiting))<1&&<p className="w-full text-sm" role="status">No spare place after allowing for the waiting list.</p>}
   </div>}
  {(saving||message)&&<p role="status" className="text-sm">{saving?'Updating the roster…':message}</p>}
  {!rows.length?<p>No matching responses.</p>:<ul className="divide-y">
   {rows.map(r=><li key={r.personId} className="flex flex-wrap justify-between gap-2 py-2">
    <strong>{r.displayName}</strong>
    {roster.canMarkAttendance===true&&r.status==='confirmed'&&<label className="text-sm">
     <span className="sr-only">Attendance for {r.displayName}</span>
     <select value={r.attendanceStatus||'unmarked'} disabled={saving}
      onChange={event=>submit('host_attendance',r.personId,event.target.value)}
      className="min-h-11 rounded-lg border bg-background px-2">
      <option value="unmarked">Not checked in</option><option value="present">Present</option>
      {(roster.canMarkNoShow===true||r.attendanceStatus==='no_show')&&<option value="no_show">No-show</option>}
     </select>
    </label>}
    <BookingBadge row={r} host/>{r.paymentWaived&&<span className="text-sm">Payment waived</span>}
    {refundLabel[r.refundState]&&<span className="text-sm">{refundLabel[r.refundState]}</span>}
    {r.refundState==='can_request'&&<Button type="button" className="min-h-11" variant="outline"
     disabled={saving} onClick={()=>submit('request_refund_review',r.personId)}>Request manual refund review</Button>}
    {roster.refundExecutionAvailable===true&&['queued','refund_review'].includes(r.refundState)&&<HostSandboxRefund row={r} roster={roster} request={request} refresh={refresh}/>}
    {roster.canCancelAtMemberRequest&&['confirmed','payment_due','payment_review'].includes(r.status)&&!r.cancelRequested&&
     <HostRequestedCancellation row={r} roster={roster} request={request} refresh={refresh}/>}
   </li>)}
  </ul>}
 </>;
}

function HostSandboxRefund({row,roster,request,refresh}){
 const [open,setOpen]=useState(false),[reason,setReason]=useState(''),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const pending=useRef(false);
 async function submit(action){
  if(pending.current)return;
  pending.current=true;setBusy(true);setMessage('');
  try{
   const result=await request({action,sessionId:roster.id,personId:row.personId,revision:roster.revision,reason,confirmed});
   const ok=['refunded','already_refunded'].includes(result?.status);
   setMessage(ok?'Sandbox refund verified.':'Refund not verified. Check provider evidence before retrying.');
   if(ok)setOpen(false);
   await refresh();
  }catch{setMessage('Refund not verified. Refresh; never send a second refund blindly.');await refresh();}
  finally{pending.current=false;setBusy(false);}
 }
 if(row.refundState==='refund_review')return <div><Button type="button" className="min-h-11" variant="outline" disabled={busy} onClick={()=>submit('reconcile_sandbox_refund')}>Verify sandbox refund</Button>{message&&<p role="status">{message}</p>}</div>;
 return <div className="space-y-2"><Button type="button" className="min-h-11" variant="outline" disabled={busy} onClick={()=>setOpen(!open)}>Issue sandbox refund</Button>
  {open&&<div className="rounded border p-3 space-y-2"><p className="text-sm">This is an isolated SumUp sandbox refund against the original paid booking, not a live payment.</p>
   <label className="block text-sm">Refund reason<textarea className="block w-full rounded border p-2" value={reason} onChange={e=>setReason(e.target.value)} maxLength={200}/></label>
   <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>I approve the full sandbox refund.</label>
   <Button type="button" disabled={busy||!confirmed||reason.trim().length<5} onClick={()=>submit('issue_sandbox_refund')}>{busy?'Verifying…':'Confirm sandbox refund'}</Button>
  </div>}{message&&<p role="status">{message}</p>}</div>;
}

function MemberResponse({row,request,refresh,practice}){
 const [confirm,setConfirm]=useState(false);
 const [checkout,setCheckout]=useState(null);
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const pending=useRef(false);
 const actions=availableSessionResponses(row);
 const due=row.checkoutAvailable===true&&row.status==='payment_due'&&Number.isSafeInteger(row.paymentExpiresAt);
 const currentCheckout=due&&checkout?.expiresAt===row.paymentExpiresAt&&checkout.expiresAt>Date.now()?checkout:null;
 async function prepareCheckout(){
  if(!due||pending.current)return;
  pending.current=true;setBusy(true);setCheckout(null);setMessage('');
  try{
   if(practice){
    const test=await request({action:'practice_checkout',id:row.id,revision:row.revision});
    if(test?.success!==true)throw Error('Practice payment not verified.');
    setMessage('Practice payment confirmed. No money moved.');
    return;
   }
   const result=await request({action:'checkout',id:row.id,revision:row.revision});
   if(result?.success!==true||result.status!=='checkout_ready'||result.expiresAt!==row.paymentExpiresAt||
     result.expiresAt<=Date.now()||!sumUpHostedLink(result.url))throw Error('Payment not verified.');
   setCheckout({url:result.url,expiresAt:result.expiresAt});
  }catch{setMessage('No verified payment link yet. Check the booking status before trying again.');}
  finally{try{await refresh()}finally{setBusy(false);pending.current=false}}
 }
 async function submit(type){
  if(pending.current||!actions.includes(type))return;
  pending.current=true;
  setBusy(true);setMessage('');
  try{
   const result=await request({action:'respond',type,id:row.id,revision:row.revision,operationId:crypto.randomUUID()});
   if(result?.success!==true||result.sessionId!==row.id||!Number.isSafeInteger(result.revision))
    throw Error('Response could not be verified.');
   setMessage(type==='accept'?'Checking whether your booking is confirmed…':'Response saved.');
   if(type==='accept'&&!practice){
    const fresh=(await refresh())?.data?.find?.(s=>s.id===row.id);
    if(fresh?.checkoutAvailable&&fresh.status==='payment_due'&&Number.isSafeInteger(fresh.paymentExpiresAt)){
     const link=await request({action:'checkout',id:row.id,revision:fresh.revision});
     if(link?.success===true&&link.status==='checkout_ready'&&link.expiresAt===fresh.paymentExpiresAt&&
        link.expiresAt>Date.now()&&sumUpHostedLink(link.url))window.location.assign(link.url);
     else setMessage('You’re not booked yet. Use Complete payment to continue.');
    }
   }
  }catch{
   setMessage('Could not verify the response. Check the latest status before trying again.');
  }finally{
   try{await refresh()}finally{setConfirm(false);setBusy(false);pending.current=false}
  }
 }
 return <div className="space-y-2">
  {row.cancelRequested&&<p className="text-sm">Cancellation requested. The payment is being checked.</p>}
  {row.refundDisposition==='not_refundable_within_24h'&&<p className="text-sm">{refundLabel.within_24h}</p>}
  {row.refundDisposition==='host_review'&&<p className="text-sm">Any refund is reviewed by the host. It is not automatic.</p>}
  {due&&<div className="my-2 space-y-2 rounded-lg border p-3">
   <p className="text-sm">Complete payment of {price(row)} to confirm your booking. Checkout closes at {time.format(row.paymentExpiresAt)}.</p>
   <div className="flex flex-wrap gap-2">
    {currentCheckout?<a className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 font-medium text-primary-foreground"
      href={currentCheckout.url} target="_blank" rel="noopener noreferrer"
      onClick={event=>{if(Date.now()>=currentCheckout.expiresAt){event.preventDefault();setCheckout(null);void refresh();}}}>
       Open SumUp checkout
      </a>:<Button type="button" className="min-h-11" disabled={busy} onClick={prepareCheckout}>{practice?'Complete practice payment':'Complete payment'}</Button>}
    <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={()=>refresh()}>Check payment status</Button>
   </div>
  </div>}
  {Number.isInteger(row.waitlistPosition)&&<p className="text-sm">Waiting list position: {row.waitlistPosition}</p>}
  {!confirm&&actions.length>0&&<div className="mt-2 flex flex-wrap gap-2">
   {actions.map(type=><Button key={type} type="button" className={'min-h-11 font-bold '+(type==='accept'?'!bg-emerald-700 !text-white hover:!bg-emerald-800':type==='decline'?'!bg-rose-700 !text-white hover:!bg-rose-800':'')} disabled={busy}
    variant={type==='accept'?'default':'outline'} onClick={()=>type==='cancel'?setConfirm(true):submit(type)}>
    {type==='accept'&&row.status==='offered'?'Take the place':type==='cancel'&&['payment_due','payment_review'].includes(row.status)?'Cancel checkout':actionNames[type]}
   </Button>)}
  </div>}
  {confirm&&<div className="space-y-2 rounded-lg border p-3">
   <p className="text-sm">{['payment_due','payment_review'].includes(row.status)?'Cancel checkout? Your booking has not been confirmed.':'Cancel your place? Refunds are not automatic and are not given within 24 hours of the session.'}</p>
   <div className="flex flex-wrap gap-2">
    <Button type="button" className="min-h-11" variant="destructive" disabled={busy} onClick={()=>submit('cancel')}>Confirm cancellation</Button>
    <Button type="button" className="min-h-11" variant="outline" disabled={busy} onClick={()=>setConfirm(false)}>Keep booking</Button>
   </div>
  </div>}
  {(busy||message)&&<p role="status" className="text-sm">{busy?'Checking your booking…':message}</p>}
 </div>;
}

export function useNativeSessionBookingQuery({role,tenantId,clubId,viewerId,activityId,request=sendBookingRequest,enabled=true}){
 const host=role==='host';
 return useQuery({
  queryKey:['native-session-bookings',role,tenantId,clubId,viewerId,activityId||''],
  enabled:Boolean(enabled&&tenantId&&clubId&&viewerId&&(!host||activityId)),
  retry:false,staleTime:15000,refetchOnWindowFocus:true,
  queryFn:async()=>{
   const payload=host?{action:'host_roster',activityId}:{action:'my_sessions'};
   const res=await request(payload);
   if(res?.success!==true)throw Error('Could not load session bookings.');
   const result=host?res.roster:res.sessions;
   if(host?result?.id!==activityId||!Array.isArray(result.rows):!Array.isArray(result))
    throw Error('Could not load session bookings.');
   return result;
  },
 });
}
export default function NativeSessionBookingPanel({role,tenantId,clubId,viewerId,activityId,request=sendBookingRequest,subscribe,practice=false,calendarControlled=false,calendarQuery}){
 const host=role==='host';
 const ownQuery=useNativeSessionBookingQuery({role,tenantId,clubId,viewerId,activityId,request,enabled:!calendarControlled});
 const query=calendarControlled?calendarQuery:ownQuery;
 const {refetch}=query;
 useEffect(()=>subscribe?.(()=>{void refetch({cancelRefetch:false});}),[subscribe,refetch]);
 const title=host?'Member booking roster':'My Sessions';
 const sessions=host?[]:query.data??[];
 const roster=host?query.data:null;
 return <section aria-label={title} className="space-y-3 rounded-xl border bg-card p-4">
  <div className="flex flex-wrap items-center justify-between gap-2">
   <h2 className="text-lg font-bold">{title}</h2>
   <Button type="button" variant="outline" size="sm" disabled={query.isFetching} onClick={()=>query.refetch()}>Refresh</Button>
  </div>
  {query.isLoading&&<p role="status">Loading session bookings…</p>}
  {query.isError&&<p role="alert">Could not load session bookings. Use Refresh to try again.</p>}
  {!query.isError&&query.isSuccess&&!host&&(sessions.length===0?<p>No upcoming member sessions to show.</p>:
   <ul className="grid gap-3 xl:grid-cols-2">{sessions.map(s=><li key={s.id} id={'booking-'+s.id} tabIndex={-1} className="min-w-0 scroll-mt-24 space-y-3 rounded-xl border border-slate-200 bg-background p-4 focus:outline-2 focus:outline-primary">
    <SessionEventHeader session={s} practice={practice}/>
    {s.paymentWaived&&<p className="text-sm">Booked by an organiser. No payment required.</p>}
    {s.paymentReceipt&&<p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-950">
     {practice?'Practice payment receipt':'Payment receipt'} · {new Intl.NumberFormat('en-IE',{style:'currency',currency:s.paymentReceipt.currency}).format(s.paymentReceipt.amountMinor/100)} · {time.format(s.paymentReceipt.recordedAt)}
    </p>}
    {s.refundReceipt&&<p className="rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-950">Refund receipt · {new Intl.NumberFormat('en-IE',{style:'currency',currency:s.refundReceipt.currency}).format(s.refundReceipt.amountMinor/100)} · {time.format(s.refundReceipt.recordedAt)}</p>}
    <MemberResponse row={s} request={request} refresh={query.refetch} practice={practice}/>
    {(s.volunteerAvailable||s.discussionAvailable)&&<div className="grid gap-2 sm:grid-cols-2">
     {s.volunteerAvailable&&<SessionVolunteers sessionId={s.id} request={request} refreshRoster={query.refetch}/>}
     {s.discussionAvailable&&<SessionDiscussion sessionId={s.id} request={request}/>}
    </div>}
    {s.existingBookingOnly&&<p className="text-sm">Your existing booking is still on record.</p>}
   </li>)}</ul>)}
  {!query.isError&&roster&&<HostResponses key={activityId} roster={roster} request={request} refresh={query.refetch} />}
 </section>;
}