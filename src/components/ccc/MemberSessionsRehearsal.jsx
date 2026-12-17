import React, { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import GlassCard from '@/components/shared/GlassCard';

const labels={invited:'Invited', waiting:'On waiting list', offered:'Place offered', confirmed:'Booked',
  cancelled:'Cancelled', expired:'Offer expired', payment_due:'Payment required', payment_review:'Payment under review', declined:'Declined'};
export default function MemberSessionsRehearsal({client,role}) {
  const [model,setModel]=useState(null), [status,setStatus]=useState(''), [pending,setPending]=useState(false);
  const busy=useRef(false);
  useEffect(()=>{
    let active=true;
    const load=()=>{if(!busy.current)client.snapshot().then(next=>{if(active)setModel(next);}).catch(()=>{
      if(active)setStatus('Rehearsal information unavailable. Open it again from the same browser profile.');
    });};
    load(); window.addEventListener('focus',load);
    const unsubscribe=client.subscribe?.(load);
    return ()=>{active=false;unsubscribe?.();window.removeEventListener('focus',load);};
  },[client]);
  const respond=async(row,type)=>{
    if(busy.current)return;
    busy.current=true;setPending(true);setStatus('');
    try{
      const data=await client.respond({id:row.id,type,revision:row.revision,operationId:crypto.randomUUID()});
      setModel(data);setStatus('Session updated.');
    }catch(error){
      try{setModel(await client.snapshot());}catch{}
      setStatus(error.message);
    }finally{busy.current=false;setPending(false);}
  };
  if(model&&model.role!==role)return <p role="alert">This rehearsal view is unavailable for this account.</p>;
  return <section className="space-y-4 pb-6" aria-label="Session booking rehearsal">
   <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-slate-950">
    <Badge variant="outline" className="border-amber-500 text-slate-950">Yellow rehearsal</Badge>
    <p className="mt-1 text-sm">Test data only. No real payments, bookings or messages.</p>
   </div>
   <h2 className="text-xl font-bold">{role==='admin'?'Session booking and waiting list':'My Sessions'}</h2>
   <p role="status" aria-live="polite" className="text-sm">{status||(!model?'Loading rehearsal sessions…':'')}</p>
   <div className="grid gap-3 lg:grid-cols-2">{model?.sessions.map(row=>{
    const actionMap={invited:[[row.available>0?(row.feeMinor>0?'Book and pay':'Book place'):'Join waiting list','accept'],['Decline','decline']],
      expired:[[row.available>0?(row.feeMinor>0?'Book and pay':'Book place'):'Rejoin waiting list','accept']],
      offered:[['Claim place','accept'],['Decline','decline']],payment_due:[['Complete test payment','pay'],['Cancel booking','cancel']],
      confirmed:[['Cancel booking','cancel']],payment_review:row.cancelRequested?[]:[['Request cancellation','cancel']],waiting:[['Leave waiting list','cancel']]};
    return <GlassCard key={row.id} className="p-4"><article aria-label={row.title} className="space-y-2">
      <h3 className="text-base font-semibold">{row.title}</h3>
      <p className="text-sm">{row.booked} of {row.capacity} booked · {row.held} reserved · {row.waiting} waiting</p>
      {role==='admin'?<ul className="space-y-1 text-sm">{row.roster.map(r=><li key={r.label}>{r.label} · {labels[r.status]??r.status}</li>)}</ul>:
       <><Badge variant="secondary">{labels[row.status]??row.status}</Badge>{row.cancelRequested&&<p className="text-sm">Cancellation requested. The payment must be checked first.</p>}<div className="flex flex-wrap gap-2">
        {(actionMap[row.status]??[]).filter(([,type])=>!row.existingBookingOnly||type==='cancel').map(([label,type],i)=><Button key={type} className="min-h-11" variant={i?'outline':'default'}
          disabled={pending} onClick={()=>respond(row,type)}>{label}</Button>)}
       </div></>}
     </article></GlassCard>;
   })}</div>
   {model?.sessions.length===0&&<p>No rehearsal sessions for this account.</p>}
  </section>;
}
