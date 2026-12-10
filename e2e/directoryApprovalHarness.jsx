import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthContext } from '../src/lib/AuthContext.jsx';
import { base44 } from '../src/api/base44Client.js';
import AdminPanel from '../src/pages/AdminPanel.jsx';
import '../src/index.css';

const mode=new URLSearchParams(location.search);
const testUser={id:'synthetic-admin',email:'synthetic@example.test',role:'admin',active_tenant_id:'synthetic-tenant',active_club_id:'synthetic-club'};
const replies=[];
window.directorySyntheticCalls=replies;
const request={id:'synthetic-listing-request',status:'pending',club_name:'Synthetic supplier listing',claimant_name:'Test Owner',claimant_email:'test@example.test'};
let queueReads=0;
base44.functions.invoke=async(name,body)=>{
  replies.push([name,body?.action||null]);
  if(name==='directoryAdminAccess')return {data:{success:true,allowed:true,canAccess:true,canManageDirectory:true,canAccessDirectoryAdmin:true}};
  if(name==='directoryClaim'&&body?.action==='pending_admin_queue'){
    queueReads++;
    if(mode.has('busy')&&queueReads===1)return {status:429,data:{error:'Directory data is temporarily busy.',code:'DIRECTORY_RATE_LIMIT',retryAfterSeconds:2}};
    return {data:{success:true,claims:[],listingRequests:[request],invitations:[],pendingCount:1}};
  }
  if(name==='directoryClaim'&&body?.action==='review_new'){
    if(body.requestId!==request.id||body.decision!=='approved')throw Error('Unexpected decision');
    return {data:{success:true,status:'approved',listingSlug:'synthetic-supplier'}};
  }
  throw Error('Unexpected sandbox call: '+name+' / '+body?.action);
};
const qc=new QueryClient({defaultOptions:{queries:{retry:false}}});
createRoot(document.getElementById('root')).render(<AuthContext.Provider value={{user:testUser,isAuthenticated:true,authChecked:true}}>
 <QueryClientProvider client={qc}><MemoryRouter initialEntries={['/app/admin?tab=directory&focus=pending-actions']}><AdminPanel/></MemoryRouter></QueryClientProvider>
</AuthContext.Provider>);
