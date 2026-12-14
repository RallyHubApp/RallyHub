import React from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {base44} from '../src/api/base44Client.js';
import {proposeTournivalHostSetup} from '../base44/shared/tournivalHostGuide.js';
import TournivalSetup from '../src/components/tournival/TournivalSetup.jsx';
import TournivalKnockout from '../src/components/tournival/TournivalKnockout.jsx';
import PlayerSport from '../src/components/tournival/PlayerSport.jsx';
import {buildKnockoutState} from '../src/lib/tournivalKnockoutDraft.js';
import {knockoutOperation} from '../base44/functions/tournivalHostAccess/knockoutOperation.ts';
import {effectivePlayerStage} from '../base44/functions/tournivalPlayerPortal/effectivePlayerStage.ts';
import {playerSport} from '../base44/functions/tournivalPlayerPortal/playerSport.ts';
import '../src/index.css';

const event={id:'synthetic-compass-event',rehearsalEventId:'synthetic-compass-event',name:'Private Compass rehearsal',location:'Doora-Barefield',event_start_time:'20:30',event_end_time:'22:00'};
const players=Array.from({length:16},(_,i)=>({id:'c'+i,full_name:'Rehearsal player '+(i+1)}));
const pairs=Array.from({length:8},(_,i)=>({seed:i+1,player1:{id:players[i*2].id,name:players[i*2].full_name},player2:{id:players[i*2+1].id,name:players[i*2+1].full_name}}));
const names=Object.fromEntries(players.map(p=>[p.id,p.full_name]));
const initial={numCourts:4,numRounds:2,qualificationGames:2,knockoutPairs:8,matchFormat:'timed_10',venueMinutes:90,matchMinutes:10,changeoverMinutes:2,playoffFormat:'standard',seedOrder:players.map(p=>p.id),seedOrderConfirmed:true,rounds:[]};
function App(){
 const [setup,setSetup]=React.useState(initial),[state,setState]=React.useState(null);
 const enter=()=>setState({...setup,actualStartedAt:Date.now(),status:'In Progress',knockoutState:buildKnockoutState(pairs,[],null,setup.playoffFormat)});
 if(!state)return <main className="p-3"><TournivalSetup players={players} tournament={event} existingState={setup} onSaveState={async next=>setSetup(next)} isAdmin rehearsal/><p data-testid="saved-format">{setup.playoffFormat}</p><button disabled={setup.playoffFormat!=='compass'} onClick={enter}>Open synthetic Compass bracket</button></main>;
 const update=body=>setState(current=>knockoutOperation(current,body,'test-host'));
 const stage=effectivePlayerStage('knockout',state);
 const preview={...playerSport(state,stage,players[0].id),player:{id:players[0].id},event,displayNames:names,stage};
 return <main className="p-3 space-y-4">
  <section aria-label="Organiser courts"><TournivalKnockout tournament={event} knockoutState={state.knockoutState} recoveryState={state} isAdmin matchFormat={state.matchFormat}
   onStartMatch={async(id,court)=>update({kind:'start',matchId:id,court})}
   onSaveResult={async(id,result)=>update({kind:'result',matchId:id,...result})}/></section>
  <section aria-label="Player link"><p data-testid="player-phase">{stage}</p><PlayerSport data={preview} tab={stage==='results'?'results':'live'}/></section>
 </main>;
}
const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
base44.functions.invoke=async (name,body)=>{
 if(name!=='legacyTournamentManager'||body.action!=='tournival_setup_recommendation')throw Error('Unexpected non-synthetic action');
 return {data:{success:true,recommendation:proposeTournivalHostSetup({actualPlayers:16,...body})}};
};
createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}><App/></QueryClientProvider>);
