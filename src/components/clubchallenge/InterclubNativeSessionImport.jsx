import React,{useRef,useState} from 'react';
import {base44} from '@/api/base44Client';
import {Button} from '@/components/ui/button';
import {CalendarCheck,Loader2} from 'lucide-react';

// Native import is mounted only when the server confirms the private
// source/target service is configured. No Spond credentials or player IDs.
export default function InterclubNativeSessionImport({eventId,side,onImported,transport,disabled=false}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(false);
 const running=useRef(false);
 const request=transport??(input=>base44.functions.invoke('memberSessionBookings',input));
 async function sync(){
  if(running.current)return;
  running.current=true;setBusy(true);setError(false);setMessage('');
  try{
   const preview=(await request({action:'native_interclub_preview',eventId,side})).data;
   if(!preview?.success||!preview.occurrenceId||!Number.isSafeInteger(preview.revision)||!preview.count)throw Error(preview?.error||'No verified RallyHub session is linked to this draft.');
   const result=(await request({action:'native_interclub_apply',eventId,side,occurrenceId:preview.occurrenceId,revision:preview.revision,operationId:crypto.randomUUID()})).data;
   if(!result?.success)throw Error(result?.error||'Import could not be verified. Refresh the roster before trying again.');
   setMessage(`${result.added} added · ${result.alreadyPresent} already on roster`+(result.retainedManualRemovals? ' · '+result.retainedManualRemovals+' manual removals retained':''));
   onImported?.(result);
  }catch(e){setError(true);setMessage(e?.response?.data?.error||e?.message||'Import failed. Refresh the roster before trying again.');}
  finally{running.current=false;setBusy(false);}
 }
 return <div className="space-y-1">
  <Button type="button" size="sm" variant="outline" className="min-h-11" disabled={busy||disabled} onClick={sync}>
   {busy?<Loader2 aria-hidden="true" className="mr-2 h-4 w-4 animate-spin"/>:<CalendarCheck aria-hidden="true" className="mr-2 h-4 w-4"/>}
   {busy?'Importing…':'Import from RallyHub session'}
  </Button>
  {message&&<p className={error?'text-sm text-destructive':'text-sm text-foreground'} role={error?'alert':'status'}>{message}</p>}
 </div>;
}
