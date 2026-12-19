import React from 'react';
import {useQuery} from '@tanstack/react-query';
import {base44} from '@/api/base44Client';
import {Button} from '@/components/ui/button';

const statuses={invited:'Invited',confirmed:'Booked',waiting:'Waitlisted',offered:'Place offered',
 declined:'Declined',cancelled:'Cancelled',expired:'Offer expired',payment_due:'Payment due',payment_review:'Payment under review'};
const label=s=>statuses[s]||'Status unavailable';
const time=new Intl.DateTimeFormat('en-IE',{weekday:'short',day:'numeric',month:'short',hour:'numeric',minute:'2-digit',timeZone:'Europe/Dublin'});
const capacity=item=>`${item.booked} of ${item.capacity} booked${item.held>0?` · ${item.held} reserved`:''}`;

export default function NativeSessionBookingPanel({role,tenantId,clubId,viewerId,activityId}){
 const host=role==='host';
 const query=useQuery({
  queryKey:['native-session-bookings',role,tenantId,clubId,viewerId,activityId||''],
  enabled:Boolean(tenantId&&clubId&&viewerId&&(!host||activityId)),
  retry:false,staleTime:15000,refetchOnWindowFocus:true,
  queryFn:async()=>{
   const request=host?{action:'host_roster',activityId}:{action:'my_sessions'};
   const res=await base44.functions.invoke('memberSessionBookings',request);
   if(res?.data?.success!==true)throw Error('Could not load session bookings.');
   const result=host?res.data.roster:res.data.sessions;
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
    <p className="text-sm">{label(s.status)} · {capacity(s)}</p>
    {s.existingBookingOnly&&<p className="text-sm">Your existing booking is still on record.</p>}
   </li>)}</ul>)}
  {!query.isError&&roster&&<><p className="text-sm">{capacity(roster)} · {roster.waiting} waiting</p>
   {roster.rows.length===0?<p>No responses yet.</p>:<ul className="divide-y">{roster.rows.map(r=>
    <li key={r.personId} className="flex flex-wrap justify-between gap-2 py-2"><strong>{r.displayName}</strong><span>{label(r.status)}</span></li>)}</ul>}
  </>}
 </section>;
}
