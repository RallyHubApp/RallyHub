import React from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter,Routes,Route} from 'react-router-dom';
import {AppearanceProvider} from '@/lib/AppearanceContext';
import {base44} from '@/api/base44Client';
import PublicTournivalHost from '@/pages/PublicTournivalHost';
import PublicTournivalPlayer from '@/pages/PublicTournivalPlayer';
import '@/index.css';

const params=new URLSearchParams(location.search);
const kind=params.get('kind'),id=params.get('id')||'host';
const path=kind==='yellow'?'/rehearsal/host':kind==='player'?'/player/client':'/host/'+id;
base44.functions.invoke=async(name,body)=>{
 const response=await fetch('/__referee_fast_mock',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,body,viewer:id})});
 const data=await response.json();
 if(!response.ok)throw Object.assign(Error(data.error||'Referee mock error'),{status:response.status});
 return {data};
};

createRoot(document.getElementById('root')).render(<AppearanceProvider><MemoryRouter initialEntries={[path]}><Routes>
 <Route path="/host/:token" element={<PublicTournivalHost/>}/>
 <Route path="/rehearsal/:view" element={<PublicTournivalHost rehearsalId="sandbox-rehearsal"/>}/>
 <Route path="/player/:token" element={<PublicTournivalPlayer/>}/>
</Routes></MemoryRouter></AppearanceProvider>);

