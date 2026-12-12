import React from 'react';
import {createRoot} from 'react-dom/client';
import {BrowserRouter} from 'react-router-dom';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {Toaster} from 'sonner';
import {AuthContext} from '@/lib/AuthContext';
import {base44} from '@/api/base44Client';
import GuestBookings from '@/pages/GuestBookings';
import '@/index.css';

const user={id:'fixture-admin',role:'admin',active_tenant_id:'fixture-tenant',active_club_id:'fixture-club',email:'admin@example.invalid'};
base44.functions.invoke=async(name,args)=>{
  const response=await fetch('/__booking-fixture__/'+name+'/'+args.action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(args)});
  const data=await response.json();
  if(!response.ok)throw Object.assign(new Error(data.error),{response:{status:response.status,data,headers:response.headers}});
  return {data};
};
Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{}},configurable:true});
createRoot(document.getElementById('root')).render(<QueryClientProvider client={new QueryClient()}><BrowserRouter><AuthContext.Provider value={{user,isAuthenticated:true}}><GuestBookings/><Toaster/></AuthContext.Provider></BrowserRouter></QueryClientProvider>);
