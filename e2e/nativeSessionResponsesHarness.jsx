import React from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import NativeSessionBookingPanel from '@/components/ccc/NativeSessionBookingPanel';
import '@/index.css';

const row={id:'practice-1',title:'Monday practice',startsAt:Date.now()+3600000,capacity:18,
 booked:0,held:0,status:'invited',revision:1};
const request=async input=>{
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
 <main className="p-3"><NativeSessionBookingPanel role="member" tenantId="practice" clubId="practice" viewerId="dummy" request={request}/></main>
</QueryClientProvider>);
