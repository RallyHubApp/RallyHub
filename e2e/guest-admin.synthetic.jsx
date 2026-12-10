import React from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {Toaster} from 'sonner';
import {base44} from '@/api/base44Client';
import {AuthContext} from '@/lib/AuthContext';
import GuestBookings from '@/pages/GuestBookings';
import ClubGuestBookingCRM from '@/components/ccc/ClubGuestBookingCRM';
const mode=new URLSearchParams(location.search).get('mode');
base44.functions.invoke=async(name,body)=>{
 const response=await fetch('/__guest_admin_mock',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,...body})});
 const data=await response.json();
 if(!response.ok)throw Object.assign(Error(data.error),{status:response.status,response:{status:response.status,data}});
 return {data};
};
const user={id:'host-fixture',email:'host@example.invalid',active_club_role:'club_admin',approval_status:'approved',active_tenant_id:'t-fixture',active_club_id:'c-fixture'};
const qc=new QueryClient({defaultOptions:{queries:{refetchOnWindowFocus:false,retry:false}}});
createRoot(document.querySelector('#root')).render(<AuthContext.Provider value={{user}}><QueryClientProvider client={qc}><MemoryRouter>{mode==='crm'?<ClubGuestBookingCRM tenantId={user.active_tenant_id} clubId={user.active_club_id}/>:<GuestBookings/>}<Toaster/></MemoryRouter></QueryClientProvider></AuthContext.Provider>);
