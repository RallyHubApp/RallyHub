import React from 'react';
import {createRoot} from 'react-dom/client';
import {base44} from '../src/api/base44Client';
import TournivalSpondImport from '../src/components/tournival/TournivalSpondImport';
import {addSpondRehearsalRows} from '../src/lib/tournivalSpondRehearsal.mjs';
import '../src/index.css';
const rehearsal=new URLSearchParams(location.search).has('yellow');
const actions=[];
window.spondFixture={actions,rows:[]};
base44.functions.invoke=async (functionName,body)=>{
  const {spondEmail,spondPassword,spondToken,...safe}=body; actions.push({functionName,...safe,hasCredentials:!!(spondEmail&&spondPassword),hasSession:!!spondToken});
  if(body.action==='tournival_spond_login')return {data:{token:'fixture-spond-session'}};
  if(body.action==='tournival_spond_groups')return {data:{groups:[{id:'club',name:'Test club',memberCount:20}]}};
  if(body.action==='tournival_spond_events')return {data:{groupName:'Test club',events:[
    {id:'early',heading:'Doora Barefield',location:'Test venue',attendingCount:17,startTimestamp:'2026-12-14T19:00:00Z'},
    {id:'late',heading:'Doora Barefield',location:'Test venue',attendingCount:17,startTimestamp:'2026-12-14T20:30:00Z'}
  ]}};
  if(body.action==='tournival_spond_preview')return {data:{acceptedCount:17,waitingCount:2,rows:[...Array.from({length:16},(_,i)=>({spondId:'attendee'+i,playerId:'player'+i,playerName:'Test Player '+i,name:'Test Player '+i})),{spondId:'unmatched',name:'Unmatched Test',playerId:null}]}};
  if(body.action==='tournival_spond_apply')return {data:{success:true,added:body.selected.length,alreadyRegistered:0}};
  throw Error('Unexpected mocked route');
};
createRoot(document.getElementById('root')).render(<TournivalSpondImport tournament={{id:'fictional'}} rehearsal={rehearsal}
  onRehearsalImport={async rows=>{window.spondFixture.rows=addSpondRehearsalRows([],rows,16);}}/>);
