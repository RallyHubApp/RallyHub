import React,{useState} from 'react';
import {base44} from '@/api/base44Client';
import {Button} from '@/components/ui/button';
const date=new Intl.DateTimeFormat('en-IE',{timeZone:'Europe/Dublin',weekday:'short',hour:'2-digit',minute:'2-digit',day:'numeric',month:'short'});
const describeError=e=>e?.response?.data?.error||e?.message||'Spond could not be opened.';
export default function TournivalSpondImport({tournament,rehearsal=false,onImported,onRehearsalImport}){
  const [busy,B]=useState(false),[events,E]=useState(null),[group,G]=useState(''),[event,V]=useState(null),
    [preview,P]=useState(null),[selected,S]=useState([]),[error,X]=useState(''),[status,N]=useState('');
  const call=async(action,options={})=>{
    const r=await base44.functions.invoke('spondIntegrationWorking',{action,tournamentId:tournament.id,...options});
    if(r.data?.error||!r.data)throw Error(r.data?.error||'Spond is unavailable.');
    return r.data;
  };
  const act=async fn=>{B(true);X('');N('');try{await fn();}catch(e){X(describeError(e));}finally{B(false);}};
  const find=()=>act(async()=>{P(null);V(null);S([]);E(null);const d=await call('tournival_spond_events');G(d.groupName);E(d.events||[]);});
  const args=e=>({eventId:e.id,selectedStartTimestamp:e.startTimestamp});
  const show=e=>act(async()=>{P(null);S([]);V(e);const d=await call('tournival_spond_preview',args(e));P(d);S(d.rows.filter(r=>r.playerId).map(r=>r.spondId));});
  const save=()=>{
    if(!event||!selected.length||busy)return;
    const label=rehearsal?'the yellow rehearsal only':'this tournament’s roster';
    if(!window.confirm('Import '+selected.length+' Going players from '+event.heading+' at '+date.format(new Date(event.startTimestamp))+' into '+label+'?'))return;
    void act(async()=>{
      if(rehearsal){
        await onRehearsalImport(preview.rows.filter(r=>selected.includes(r.spondId)));
        N('Imported into the yellow rehearsal only. No live registrations changed.');
      }else{
        const d=await call('tournival_spond_apply',{...args(event),selected,rehearsal:false,operationId:crypto.randomUUID()});
        N(d.added+' added to this tournament; '+d.alreadyRegistered+' already registered. No messages sent.');
        onImported?.();
      }
      P(null);S([]);
    });
  };
  return <section aria-label="Spond attendance" className="space-y-3 rounded-lg border p-3">
    <div className="flex flex-wrap gap-2 items-center justify-between">
      <div><h3 className="font-semibold">Spond attendance</h3><p className="text-sm text-muted-foreground">{rehearsal?'Import into yellow only. Live registrations won’t change.':'Add Going players before confirming seeds or preparing the draw.'}</p></div>
      <Button type="button" variant="outline" disabled={busy} onClick={find}>{busy?'Working…':'Find Spond sessions'}</Button>
    </div>
    {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
    {status&&<p role="status" className="text-sm leading-normal">{status}</p>}
    {events&&<div className="space-y-2"><p className="text-sm font-semibold">{group||'Approved Spond group'}</p>
      {!events.length&&<p className="text-sm leading-normal">No Spond sessions on this tournament date.</p>}
      {events.map(e=><Button key={e.id+'-'+e.startTimestamp} type="button" disabled={busy} variant={event?.id===e.id&&event?.startTimestamp===e.startTimestamp?'default':'outline'} className="w-full min-h-9 h-auto justify-start whitespace-normal text-left" onClick={()=>show(e)}>
        {e.heading} · {date.format(new Date(e.startTimestamp))}{e.location?' · '+e.location:''}
      </Button>)}
    </div>}
    {preview&&<fieldset disabled={busy} className="space-y-2">
      <legend className="text-sm font-semibold">{event.heading} · {date.format(new Date(event.startTimestamp))}</legend>
      <p className="text-sm leading-normal">{preview.acceptedCount} Going · {preview.waitingCount} waiting (excluded) · {selected.length} selected</p>
      {preview.acceptedCount>preview.rows.length&&<p className="text-sm leading-normal">Some Going responses didn’t have a usable name and aren’t listed.</p>}
      <div className="max-h-80 overflow-y-auto rounded border p-2">
        {preview.rows.map(row=><label key={row.spondId} className="flex gap-2 items-center min-h-9 text-sm">
          <input type="checkbox" disabled={!row.playerId} checked={selected.includes(row.spondId)} onChange={e=>S(old=>e.target.checked?[...old,row.spondId]:old.filter(id=>id!==row.spondId))}/>
          <span>{row.name}{!row.playerId?' · Needs a RallyHub match':row.playerName!==row.name?' → '+row.playerName:''}</span>
        </label>)}
      </div>
      <Button type="button" disabled={busy||!selected.length} onClick={save}>{rehearsal?'Import to yellow rehearsal':'Import to this tournament'}</Button>
    </fieldset>}
  </section>;
}

