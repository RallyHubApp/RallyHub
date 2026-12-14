import React,{useState} from 'react';
import {base44} from '@/api/base44Client';
import {Button} from '@/components/ui/button';
import SpondImportModal from '@/components/spond/SpondImportModal';

const actions={login:'tournival_spond_login',get_groups:'tournival_spond_groups',get_events:'tournival_spond_events',get_attendees:'tournival_spond_preview',import_attendees:'tournival_spond_apply'};
export default function TournivalSpondImport({tournament,rehearsal=false,onImported,onRehearsalImport}){
  const [open,setOpen]=useState(false);
  const transport=async input=>{
    const {action,attendees,selected,spondToken,spondEmail,spondPassword,groupId,eventId,selectedStartTimestamp}=input;
    if(action==='import_attendees'&&rehearsal){
      const imported=attendees.filter(row=>row.status==='matched'&&selected.includes(row.spondId)).map(row=>row.rosterRow);
      await onRehearsalImport(imported);
      return {data:{success:true,created:0,matched:imported.length,total:imported.length}};
    }
    const response=await base44.functions.invoke('spondIntegrationWorking',{action:actions[action],tournamentId:tournament.id,spondToken,spondEmail,spondPassword,groupId,eventId,selectedStartTimestamp,
      ...(action==='import_attendees'?{selected,rehearsal:false,operationId:crypto.randomUUID()}: {})});
    if(action==='get_attendees'&&Array.isArray(response.data?.rows))return {data:{attendees:response.data.rows.map(row=>({spondId:row.spondId,fullName:row.name,status:row.playerId?'matched':'new',rosterRow:row})),waitingListCount:response.data.waitingCount}};
    if(action==='import_attendees'&&response.data?.success)return {data:{...response.data,matched:response.data.added,created:0,total:response.data.added+response.data.alreadyRegistered}};
    return response;
  };
  return <><Button type="button" size="sm" variant="outline" onClick={()=>setOpen(true)}>Import from Spond</Button>
    {open&&<SpondImportModal open={open} onOpenChange={setOpen} tournament={tournament} rehearsal={rehearsal} transport={transport} onImported={onImported}/>}</>;
}
