import React from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {AuthContext} from '../src/lib/AuthContext.jsx';
import TournivalView from '../src/components/tournival/TournivalView.jsx';
import {base44} from '../src/api/base44Client.js';
import '../src/index.css';
const players=Array.from({length:15},(_,i)=>({id:'player'+(i+1),full_name:'Fictional Player '+(i+1),status:'Active'}));
const rows=players.map((p,i)=>({id:'r'+i,playerId:p.id,name:p.full_name,status:'confirmed',paymentStatus:'not_required',checkedIn:false}));
const trial={id:'yellow16',playerId:'yellow16',name:'Rehearsal Player 16',status:'confirmed',paymentStatus:'simulated',checkedIn:true};
let record={revision:1,payload_json:JSON.stringify({rows:[...rows,trial],state:null,checks:{}})};
const saved=new URLSearchParams(location.search).has('confirmed')?{seedOrder:players.map(p=>p.id).reverse(),seedOrderConfirmed:true}:null;
const tournament={id:'seed-fixture',name:'Test Tournival',format:'Tournival',status:'Draft',start_date:'2026-12-14',event_start_time:'20:30',event_end_time:'22:00',max_players:32,location:'Doora Barefield',tournival_state:saved};
window.fixture={calls:[],writes:[]};
base44.functions.invoke=async(name,payload)=>{
 if(name==='announcementSettings')return {data:{byKey:{}}};
 if(name!=='legacyTournamentManager')throw Error('Unexpected mocked route '+name);
 window.fixture.calls.push(payload.action);
 if(payload.action==='tournival_registrations')return {data:{registrations:rows,capacity:32}};
 if(payload.action==='rehearsal_load')return {data:{record}};
 if(payload.action==='rehearsal_save'){
   if(payload.expectedRevision!==record.revision)throw Error('Unexpected rehearsal revision');
   window.fixture.writes.push(payload.payload);
   record={revision:record.revision+1,payload_json:JSON.stringify(payload.payload)};
   return {data:{record}};
 }
 throw Error('This fixture does not allow writes to the live event');
};
const queryClient=new QueryClient({defaultOptions:{queries:{retry:false}}});
createRoot(document.getElementById('root')).render(<AuthContext.Provider value={{user:{id:'host-test',role:'admin',active_tenant_id:'tenant-test',active_club_id:'club-test'},isAuthenticated:true}}>
 <QueryClientProvider client={queryClient}><MemoryRouter><TournivalView players={players} allPlayers={players} tournament={tournament} isAdmin queryClient={queryClient}/></MemoryRouter></QueryClientProvider>
</AuthContext.Provider>);

