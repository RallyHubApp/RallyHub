import React from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import NativeSessionBookingPanel from '@/components/ccc/NativeSessionBookingPanel';
import '@/index.css';

const row={id:'practice-1',title:'Monday practice',startsAt:Date.now()+3600000,capacity:18,
 booked:0,held:0,status:'invited',revision:1};
const query=new URLSearchParams(location.search);
const durable=['host','member'].includes(query.get('role'));
const role=durable?query.get('role'):'member';
const request=async input=>{
 if(durable){
  const response=await fetch('/__yellow_session_role_gateway__',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
  return response.json();
 }
 if(input.action==='my_sessions')return {success:true,sessions:[{...row}]};
 if(input.action!=='respond'||input.id!==row.id||input.revision!==row.revision||!input.operationId)
  throw Error('Invalid rehearsal response');
 const state={accept:'confirmed',decline:'declined',cancel:'cancelled'}[input.type];
 if(!state)throw Error('Invalid rehearsal action');
 row.status=state;++row.revision;row.booked=state==='confirmed'?1:0;
 if(input.type==='cancel')throw Error('Simulated lost reply after commit');
 return {success:true,sessionId:row.id,revision:row.revision};
};
createRoot(document.getElementById('fixture')).render(<QueryClientProvider client={new QueryClient()}>
 <main className="p-3"><NativeSessionBookingPanel role={role} tenantId="practice" clubId="practice" viewerId={role} activityId={role==='host'?'fixture-session':undefined} request={request}/></main>
</QueryClientProvider>);
