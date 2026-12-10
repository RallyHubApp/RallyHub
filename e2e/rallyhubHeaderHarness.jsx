import React from 'react';
import {createRoot} from 'react-dom/client';
import {Link,MemoryRouter,Routes,Route} from 'react-router-dom';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {AuthContext} from '../src/lib/AuthContext.jsx';
import {AppearanceProvider} from '../src/lib/AppearanceContext.jsx';
import {base44} from '../src/api/base44Client.js';
import AppLayout from '../src/components/layout/AppLayout.jsx';
import '../src/index.css';

const mode=new URLSearchParams(location.search);
const actor={id:'header-fixture-user',role:'admin',full_name:'Header Fixture',active_tenant_id:'tenant-one',active_club_id:'club-one'};
window.headerFixtureCalls=[];
const url='data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
base44.functions.invoke=async(name,payload)=>{
 if(name==='memberPortal'){
   window.headerFixtureCalls.push(payload.action);
   if(payload.action!=='header_profile')throw Error('Only the narrow header endpoint is expected');
   if(mode.has('busy'))throw Object.assign(Error('Simulated 429'),{response:{status:429}});
   return {data:{success:true,headerProfile:{url,positionX:25,positionY:42,zoom:1.4}}};
 }
 return {data:{success:true,rows:[],requests:[],counts:{},analytics:{},pendingCount:0,unreadCount:0}};
};
const qc=new QueryClient({defaultOptions:{queries:{retry:false}}});
createRoot(document.getElementById('root')).render(<AuthContext.Provider value={{user:actor,isAuthenticated:!mode.has('signedout'),isLoadingAuth:false,logout:()=>{}}}>
 <QueryClientProvider client={qc}><AppearanceProvider><MemoryRouter initialEntries={['/app']}><Routes>
  <Route element={<AppLayout/>}>
   <Route path="/app" element={<Link to="/app/next">Open the next test page</Link>}/>
   <Route path="/app/next" element={<h2>Next test page</h2>}/>
  </Route>
 </Routes></MemoryRouter></AppearanceProvider></QueryClientProvider>
</AuthContext.Provider>);
