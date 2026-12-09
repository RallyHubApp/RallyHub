import React from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import {base44} from '../src/api/base44Client.js';
import TournivalView from '../src/components/tournival/TournivalView.jsx';
import {generateQualificationFixtures} from '../src/lib/tournivalEngine.js';
import {indexTournivalMatches,scheduleTournivalCourts} from '../src/lib/tournivalScheduler.js';
import {validateTournivalStateTransition} from '../base44/functions/legacyTournamentManager/tournivalStateValidation.ts';
import '../src/index.css';
const roster=window.__rallyhubThursdayFixture||Array.from({length:20},(_,i)=>'seed-'+(i+1));
const players=roster.map((id,i)=>({id,full_name:'Seed '+(i+1),status:'Active'}));
const rounds=generateQualificationFixtures(roster,4,4);
let state={playerIds:roster,seedOrder:roster,seedOrderConfirmed:true,seedOrderLocked:true,rounds,numRounds:4,qualificationGames:4,numCourts:4,matchFormat:'first_11_by1',drawPreparedAt:'test',matches:scheduleTournivalCourts(indexTournivalMatches(rounds),{courts:4}).matches,results:{},currentRound:1,status:'In Progress',revision:0,knockoutPairs:8};
let stage='registration', updateTournament;
let tournament={id:'isolated-thursday',format:'Tournival',name:'Thursday Tournival rehearsal',status:'In Progress',kotc_num_courts:4,player_ids:roster,host_club_id:'sandbox',tournival_state:JSON.stringify(state),tournival_player_stage:stage};
function refresh(){tournament={...tournament,status:state.status,tournival_state:JSON.stringify(state),tournival_player_stage:stage};updateTournament(tournament);}
base44.functions.invoke=async(name,p)=>{
 if(name==='announcementSettings')return {data:{byKey:{}}};
 if(name!=='legacyTournamentManager')throw Error('Unexpected non-sandbox call');
 if(p.action==='get_state')return {data:{success:true,tournament}};
 if(p.action==='tournival_registrations')return {data:{success:true,registrations:roster.map((playerId,i)=>({id:'sim-reg-'+i,playerId,status:'confirmed',paymentStatus:'simulated',checkedIn:true}))}};
 if(p.action==='set_tournival_player_publishing'){
   if(p.stage==='live'&&!state.actualStartedAt)return {data:{error:'Not started'}};
   if(p.stage==='knockout'&&!state.knockoutState)return {data:{error:'No bracket'}};
   if(p.stage==='results'&&state.status!=='Completed')return {data:{error:'Not complete'}};
   stage=p.stage;refresh();return {data:{success:true}};
 }
 if(p.action==='update_tournival'){
   if(p.expectedRevision!==state.revision)return {status:409,data:{error:'Revision conflict'}};
   const next=JSON.parse(p.tournival_state);
   const v=validateTournivalStateTransition(state,next,{playerIds:roster,correctionReason:p.correctionReason});
   if(!v.valid)return {status:409,data:{error:v.error}};
   state={...next,revision:state.revision+1};refresh();return {data:{success:true,revision:state.revision}};
 }
 throw Error('Unsupported sandbox action: '+p.action);
};
function App(){
 const [current,update]=React.useState(tournament);updateTournament=update;
 return <main className="p-3"><TournivalView tournament={current} players={players} allPlayers={players} isAdmin={true} queryClient={{invalidateQueries:()=>{}}}/>
  <div data-testid="stage-evidence">{stage}</div><div data-testid="qual-count">{state.matches.filter(m=>m.result).length}</div><div data-testid="cup-count">{state.knockoutState?.bracket.filter(m=>m.result).length||0}</div>
 </main>;
}
createRoot(document.getElementById('root')).render(<MemoryRouter><App/></MemoryRouter>);
