import React,{useRef,useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {base44} from '@/api/base44Client';
import {findSessionResponses,groupSessionResponses} from '@/lib/ccc/nativeSessionResponses.mjs';
import {Button} from '@/components/ui/button';

import {availableSessionResponses} from '@/lib/ccc/nativeSessionActions.mjs';

const sendBookingRequest=async request=>(await base44.functions.invoke('memberSessionBookings',request)).data;
const actionNames={accept:'Accept',decline:'Decline',cancel:'Cancel booking'};
const statuses={invited:'Invited',confirmed:'Booked',waiting:'Waitlisted',offered:'Place offered',
 declined:'Declined',cancelled:'Cancelled',expired:'Offer expired',payment_due:'Payment due',payment_review:'Payment under review'};
const label=s=>statuses[s]||'Status unavailable';
const time=new Intl.DateTimeFormat('en-IE',{weekday:'short',day:'numeric',month:'short',hour:'numeric',minute:'2-digit',timeZone:'Europe/Dublin'});
const refundLabel={queued:'Manual refund review requested',within_24h:'No refund: cancelled within 24 hours'};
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
 green:'border-green-600/50 text-green-700 dark:text-green-300',
 blue:'border-sky-600/50 text-sky-700 dark:text-sky-300',
 amber:'border-amber-600/50 text-amber-800 dark:text-amber-300',
 red:'border-red-600/50 text-red-700 dark:text-red-300',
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
function HostResponses({roster,request,refresh}){
 const [selection,setSelection]=useState('all');
 const [search,setSearch]=useState('');
 const groups=groupSessionResponses(roster.rows);
 const rows=findSessionResponses(groups,selection,search);
 const [invitee,setInvitee]=useState('');
 const [saving,setSaving]=useState(false);
 const [message,setMessage]=useState('');
 const lock=useRef(false);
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
  <p className="text-sm">{capacity(roster)} · {roster.waiting} waiting</p>
  {roster.canMarkAttendance===true&&<p className="text-sm">
   Attendance: {roster.rows.filter(r=>r.status==='confirmed'&&r.attendanceStatus==='present').length} checked in
   {' · '}{roster.rows.filter(r=>r.status==='confirmed'&&r.attendanceStatus==='no_show').length} no-show
  </p>}
  {roster.report&&<details className="rounded-lg border p-3">
   <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">Attendance and payment summary</summary>
   <div className="grid gap-1 text-sm sm:grid-cols-2">
    <span>Booked: {roster.report.confirmed}</span><span>Checked in: {roster.report.present}</span>
    <span>No-shows: {roster.report.noShow}</span><span>Verified payments: {roster.report.verifiedPayments}</span>
    <span>Payment pending: {roster.report.paymentPending}</span><span>Payment under review: {roster.report.paymentReview}</span>
    <span>Paid cancellations: {roster.report.paidCancellations}</span>
   </div>
  </details>}
  {roster.canQueueMessage&&roster.messageAudiences&&<HostSessionMessage roster={roster} request={request} refresh={refresh}/>}
  {roster.discussionAvailable&&<SessionDiscussion sessionId={roster.id} request={request}/>}
  {roster.canInvite===true&&Array.isArray(roster.inviteCandidates)&&roster.inviteCandidates.length>0&&
   <div className="flex flex-wrap items-end gap-2 rounded-lg border p-3">
    <label className="min-w-0 flex-auto text-sm font-medium">Invite a club member
     <select value={invitee} onChange={event=>setInvitee(event.target.value)} className="mt-1 min-h-11 w-full rounded-lg border bg-background px-2">
      <option value="">Choose a member</option>
      {roster.inviteCandidates.map(r=><option key={r.personId} value={r.personId}>{r.displayName}</option>)}
     </select>
    </label>
    <Button type="button" className="min-h-11" disabled={saving||!invitee} onClick={()=>submit('host_invite_member',invitee)}>Invite to this session</Button>
   </div>}
  {(saving||message)&&<p role="status" className="text-sm">{saving?'Updating the roster…':message}</p>}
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
    <span>{r.paid?'Booked & paid':r.status==='invited'?'Not answered':label(r.status)}</span>
    {refundLabel[r.refundState]&&<span className="text-sm">{refundLabel[r.refundState]}</span>}
    {r.refundState==='can_request'&&<Button type="button" className="min-h-11" variant="outline"
     disabled={saving} onClick={()=>submit('request_refund_review',r.personId)}>Request manual refund review</Button>}
   </li>)}
  </ul>}
 </>;
}

function MemberResponse({row,request,refresh}){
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
   setMessage('Response saved.');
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
   <p className="text-sm">Payment due {price(row)} · place held until {time.format(row.paymentExpiresAt)}.</p>
   <div className="flex flex-wrap gap-2">
    {currentCheckout?<a className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 font-medium text-primary-foreground"
      href={currentCheckout.url} target="_blank" rel="noopener noreferrer"
      onClick={event=>{if(Date.now()>=currentCheckout.expiresAt){event.preventDefault();setCheckout(null);void refresh();}}}>
       Open SumUp checkout
      </a>:<Button type="button" className="min-h-11" disabled={busy} onClick={prepareCheckout}>Get payment link</Button>}
    <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={()=>refresh()}>Check payment status</Button>
   </div>
  </div>}
  {Number.isInteger(row.waitlistPosition)&&<p className="text-sm">Waiting list position: {row.waitlistPosition}</p>}
  {!confirm&&actions.length>0&&<div className="mt-2 flex flex-wrap gap-2">
   {actions.map(type=><Button key={type} type="button" className="min-h-11" disabled={busy}
    variant={type==='accept'?'default':'outline'} onClick={()=>type==='cancel'?setConfirm(true):submit(type)}>
    {type==='accept'&&row.status==='offered'?'Take the place':actionNames[type]}
   </Button>)}
  </div>}
  {confirm&&<div className="space-y-2 rounded-lg border p-3">
   <p className="text-sm">Cancel your place? Refunds are not automatic and are not given within 24 hours of the session.</p>
   <div className="flex flex-wrap gap-2">
    <Button type="button" className="min-h-11" variant="destructive" disabled={busy} onClick={()=>submit('cancel')}>Confirm cancellation</Button>
    <Button type="button" className="min-h-11" variant="outline" disabled={busy} onClick={()=>setConfirm(false)}>Keep booking</Button>
   </div>
  </div>}
  {(busy||message)&&<p role="status" className="text-sm">{busy?'Checking your booking…':message}</p>}
 </div>;
}

export default function NativeSessionBookingPanel({role,tenantId,clubId,viewerId,activityId,request=sendBookingRequest}){
 const host=role==='host';
 const query=useQuery({
  queryKey:['native-session-bookings',role,tenantId,clubId,viewerId,activityId||''],
  enabled:Boolean(tenantId&&clubId&&viewerId&&(!host||activityId)),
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
   <ul className="space-y-2">{sessions.map(s=><li key={s.id} className="rounded-lg border p-3">
    <strong>{s.title}</strong><p className="text-sm">{time.format(s.startsAt)}</p>
    <p className="text-sm">{s.paid?'Booked & paid':label(s.status)} · {capacity(s)}</p>
    {s.discussionAvailable&&<SessionDiscussion sessionId={s.id} request={request}/>}
    <MemberResponse row={s} request={request} refresh={query.refetch}/>
    {s.existingBookingOnly&&<p className="text-sm">Your existing booking is still on record.</p>}
   </li>)}</ul>)}
  {!query.isError&&roster&&<HostResponses key={activityId} roster={roster} request={request} refresh={query.refetch} />}
 </section>;
}
