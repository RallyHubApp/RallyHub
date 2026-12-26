import React from 'react';
import {createRoot} from 'react-dom/client';
import {Route,Routes,BrowserRouter} from 'react-router-dom';
import {AppearanceProvider} from '@/lib/AppearanceContext';
import SocialTournivalCourtScore from '@/pages/SocialTournivalCourtScore';
import SocialTournivalTrial from '@/pages/SocialTournivalTrial';
import '@/index.css';

const invoke=async body=>{
 const response=await fetch('/__social_native_fixture', {
  method:'POST',headers:{'content-type':'application/json','x-local-fixture-user':window.localStorage.getItem('test-trial-account')||'none'},
  body:JSON.stringify(body)
 });
 const data=await response.json();
 if(!response.ok)throw Object.assign(Error(data?.error),{status:response.status});
 return data;
};

createRoot(document.getElementById('fixture')).render(<AppearanceProvider><BrowserRouter><Routes>
 <Route path="/social-tournival" element={<SocialTournivalTrial invoke={invoke} monitorInvoke={invoke}/>}/>
 <Route path="/social-tournival/host/:event" element={<SocialTournivalTrial view="host" invoke={invoke}/>}/>
 <Route path="/social-tournival/court-help/:event" element={<SocialTournivalCourtScore invoke={invoke} manage/>}/>
 <Route path="/social-tournival/score/:event" element={<SocialTournivalCourtScore invoke={invoke}/>}/>
 <Route path="/social-tournival/player/:event" element={<SocialTournivalTrial view="player" invoke={invoke}/>}/>
</Routes></BrowserRouter></AppearanceProvider>);
