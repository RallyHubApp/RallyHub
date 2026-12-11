import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import Roster from '@/components/tournival/TournivalRosterManagement';
import {base44} from '@/api/base44Client';
import '@/index.css';

const mode=new URLSearchParams(location.search).get('mode');
const players=[{id:'p0',full_name:'Outgoing Example'},{id:'p1',full_name:'Another Example'},{id:'p2',full_name:'Third Example'},{id:'p3',full_name:'Fourth Example'}];
const match={id:'match-1',round:1,order:0,status:'waiting',revision:1,teamA:['p0','p1'],teamB:['p2','p3']};
const calls=[];
window.handoverCalls=calls;
base44.functions.invoke=async(name,p)=>{
 if(name!=='legacyTournamentManager')throw Error('Unexpected non-test call');
 if(['tournival_roster_candidates','rehearsal_roster_candidates'].includes(p.action))return {data:{people:[{player_id:'new',full_name:'Incoming Example'}]}};
 if(p.action==='tournival_replacement_access'){
  calls.push(p);
  if(mode==='retry'&&calls.filter(x=>x.action===p.action).length===1)throw Error('Injected rate limit');
  return {data:{success:true,accessStatus:mode==='before'?'missing_email':'sent',personalPath:'/tournival/player/trp_'+'a'.repeat(48)}};
 }
 throw Error('Unexpected non-test action');
};
function App(){
 const [s,setS]=useState({playerIds:players.map(p=>p.id),seedOrder:players.map(p=>p.id),rounds:mode==='before'?[]:[{roundNumber:1,courts:[match]}],matches:mode==='before'?[]:[match]});
 return <main className="p-3"><Roster tournament={{id:'local-only',...(mode==='rehearsal'?{rehearsalEventId:'exercise-only'}:{})}}
  state={s} players={players} allPlayers={players}
  onSaveState={async(next)=>{calls.push({action:'sporting_save'});setS(next);}}
  onRehearsalReplace={async()=>{calls.push({action:'rehearsal_only'});}}/></main>;
}
createRoot(document.getElementById('root')).render(<App/>);
