import React from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {AuthContext} from '../src/lib/AuthContext.jsx';
import TournivalSetup from '../src/components/tournival/TournivalSetup.jsx';
import {base44} from '../src/api/base44Client.js';
import {proposeTournivalHostSetup} from '../base44/shared/tournivalHostGuide.js';
import '../src/index.css';
const rehearsal=new URLSearchParams(location.search).has('yellow');
const players=Array.from({length:rehearsal?16:15},(_,i)=>({id:'guide'+i,full_name:'Fictional Player '+(i+1),status:'Active'}));
const tournament={id:rehearsal?'REHEARSAL-LOCAL':'guide-live',rehearsalEventId:rehearsal?'guide-live':null,name:'Guide test Tournival',format:'Tournival',status:'Draft',start_date:'2026-12-14',event_start_time:'20:30',event_end_time:'22:00',max_players:32,location:'Doora Barefield',tournival_state:null};
window.guideFixture={calls:[],writes:[]};
base44.functions.invoke=async(name,payload)=>{
 window.guideFixture.calls.push(payload);
 if(payload.action==='tournival_setup_recommendation'&&payload.tournamentId==='guide-live'&&payload.rehearsal===rehearsal)
  return {data:{success:true,recommendation:proposeTournivalHostSetup({...payload,actualPlayers:players.length})}};
 throw Error('This fixture does not allow unrelated actions');
};
const queryClient=new QueryClient({defaultOptions:{queries:{retry:false}}});
createRoot(document.getElementById('root')).render(<AuthContext.Provider value={{user:{id:'host-test',role:'admin'},isAuthenticated:true}}>
 <QueryClientProvider client={queryClient}><MemoryRouter><TournivalSetup players={players} tournament={tournament} rehearsal={rehearsal} isAdmin onSaveState={value=>window.guideFixture.writes.push(value)} onStart={value=>window.guideFixture.writes.push(value)}/></MemoryRouter></QueryClientProvider>
</AuthContext.Provider>);

