export function rehearsalCommunication(rows:any[],operations:any,op:string,body:any):{response:any,operations?:any}{
 const players=rows.filter(r=>r.id&&['confirmed','waitlisted'].includes(r.status)).map(r=>({id:r.id,name:r.name,status:r.status,email:'simulation@example.invalid',mobile:'Simulation only'}));
 const entries=operations.communications||[];
 const done=(response:any)=>({response:{...response,simulated:true}});
 const save=(communications:any[],response:any={success:true})=>({...done(response),operations:{...operations,communications:communications.slice(-150)}});
 if(op==='tournival_update_roster')return done({success:true,players});
 if(op==='tournival_audience')return done({success:true,audience:entries,warnings:[]});
 if(op==='audit_tournival_queue')return done({success:true,counts:{incomplete:0,unsafe:0},rows:[]});
 if(op==='tournival_update_queue'||op==='resend_tournival'){
  const selection=op==='resend_tournival'?[body.sourceRecordId]:body.playerIds;
  if((op==='tournival_update_queue'&&body.confirmQueue!==true)||!Array.isArray(selection)||!selection.length||selection.length>100||typeof body.operationId!=='string'||!/^[-a-f0-9]{36}$/.test(body.operationId))
   return done({success:false,error:'Confirm a rehearsal audience before queuing'});
  const selected=players.filter(p=>selection.includes(p.id));
  if(selected.length!==new Set(selection).size)return done({success:false,error:'Select players from the saved rehearsal roster'});
  const channel=body.channel==='whatsapp'?'whatsapp':'email';
  const next=selected.map(p=>({recipientId:p.id,sourceRecordId:p.id,name:p.name,channel,purpose:'tournival_player_update',eligibility:'eligible',deliveryStatus:'queued',deliveryId:body.operationId+':'+p.id,attemptNumber:entries.filter((r:any)=>r.sourceRecordId===p.id).length+1}));
  const fresh=next.filter(p=>!entries.some((x:any)=>x.deliveryId===p.deliveryId));
  return fresh.length?save([...entries,...fresh],{success:true,queued:true}):done({success:true,queued:false,duplicate:true});
 }
 const steps:any={dispatch_tournival:['email','queued','sent','confirmDispatch'],handoff_tournival_whatsapp:['whatsapp','queued','sending','confirmHandoff'],confirm_tournival_whatsapp:['whatsapp','sending','sent','confirmManualSend']};
 if(steps[op]){
  const [channel,old,status,confirm]=steps[op];
  if(body[confirm]!==true||!entries.some((r:any)=>r.deliveryId===body.attemptId&&r.channel===channel&&r.deliveryStatus===old))return done({success:false,error:'Rehearsal attempt changed or needs confirmation'});
  return save(entries.map((r:any)=>r.deliveryId===body.attemptId?{...r,deliveryStatus:status}:r));
 }
 return done({success:false,error:'This operation is not simulated; no live request sent'});
}
