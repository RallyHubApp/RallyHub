import React,{useState} from 'react';
import {base44} from '@/api/base44Client';
import {Button} from '@/components/ui/button';
import SafetyPrintableReport from './SafetyPrintableReport';
import SafetyHostPanel from './SafetyHostPanel';

export default function CompetitionSafetyControl({ rehearsal=false, safetyContext=null, venueLabel, sessionLabel, showReports=false }) {
  const [reports,setReports]=useState(null), [selected,select]=useState(''), [message,setMessage]=useState(''), [busy,setBusy]=useState(false);
  const load=async()=>{setBusy(true);setReports(null);select('');setMessage('');try{
    const {data}=await base44.functions.invoke('clubSafety',{...safetyContext,action:'event_reports'});
    if(!data?.success||!Array.isArray(data.rows))throw Error();
    setReports(data.rows);
  }catch{setMessage('Confidential reports are unavailable. Club administrator access is required.');}
  finally{setBusy(false);}};
  return <details className="print:hidden rounded-xl border border-border px-3 py-2" data-testid="competition-safety-control">
    <summary className="cursor-pointer min-h-8 font-semibold">Health &amp; Safety</summary>
    {!rehearsal&&!safetyContext&&<p className="text-sm text-muted-foreground">First-aid guidance only. Follow your club or venue's procedure for confidential incident reports.</p>}
    <SafetyHostPanel rehearsal={rehearsal} safetyContext={rehearsal?null:safetyContext} venueLabel={venueLabel} sessionLabel={sessionLabel} />
    {!rehearsal&&safetyContext&&showReports&&<section aria-label="Confidential incident reports" className="space-y-2 border-t py-2">
      <Button type="button" variant="outline" onClick={load} disabled={busy}>{busy?'Loading reports…':'Load confidential incident reports'}</Button>
      {message&&<p role="status">{message}</p>}
      {reports?.length===0&&<p role="status">No submitted reports for this competition.</p>}
      {!!reports?.length&&<label className="block">Select submitted report
        <select className="block rounded border bg-background p-2" value={selected} onChange={event=>select(event.target.value)}>
          <option value="">Select a report</option>
          {reports.map(row=><option key={row.id} value={row.id}>{row.incident_at?.slice(0,10)} · {row.type} · {row.id.slice(-6)}</option>)}
        </select>
      </label>}
      <SafetyPrintableReport record={reports?.find(row=>row.id===selected)}/>
    </section>}
  </details>;
}
