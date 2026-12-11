import React from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import {Toaster} from 'sonner';
import {AuthContext} from '../src/lib/AuthContext.jsx';
import {base44} from '../src/api/base44Client.js';
import TournivalView from '../src/components/tournival/TournivalView.jsx';
import {generateQualificationFixtures} from '../src/lib/tournivalEngine.js';
import {indexTournivalMatches,scheduleTournivalCourts} from '../src/lib/tournivalScheduler.js';
import {validateTournivalStateTransition} from '../base44/functions/legacyTournamentManager/tournivalStateValidation.ts';
import {nextPrize,prizePool} from '../base44/functions/legacyTournamentManager/spotPrize.ts';
import '../src/index.css';
const scenario=new URLSearchParams(location.search);
const initialCourts=scenario.get('courts')==='3'?3:4;
const roster=window.__rallyhubThursdayFixture||Array.from({length:scenario.get('players')==='16'?16:20},(_,i)=>'seed-'+(i+1));
const players=roster.map((id,i)=>({id,full_name:'Seed '+(i+1),status:'Active'}));
const rounds=generateQualificationFixtures(roster,initialCourts,4);
let state={playerIds:roster,seedOrder:roster,seedOrderConfirmed:true,seedOrderLocked:true,rounds,numRounds:rounds.length,qualificationGames:4,restMinutes:scenario.has('break-test')?2:0,numCourts:initialCourts,matchFormat:'first_11_by1',drawPreparedAt:'test',matches:scheduleTournivalCourts(indexTournivalMatches(rounds),{courts:initialCourts}).matches,results:{},currentRound:1,status:'In Progress',revision:0,knockoutPairs:8};
const prizesOnly=scenario.has('prizes'),earlyPrize=scenario.get('prizes')==='early',resultsMail=scenario.has('results-mail');
if(earlyPrize){
 const matches=state.matches.map((m,i)=>({...m,status:'completed',court:null,completedCourt:i%initialCourts+1,finishedAt:1700000000000+i*60000,result:i%3===0?{scoreA:6+i%4,scoreB:11,winner:'B'}:{scoreA:11,scoreB:5+i%6,winner:'A'}}));
 const results={};
 for(const m of matches)(results[m.round]??={})[m.order+1]=m.result;
 state={...state,matches,results,currentRound:rounds.length+1,status:'Group Complete',actualStartedAt:'2026-12-10T19:00:00Z'};
}else if(prizesOnly||resultsMail){
 const pair=(a,b,seed)=>({seed,player1:{id:roster[a],name:players[a].full_name},player2:{id:roster[b],name:players[b].full_name}});
 const completed=(id,stage,court,pair1,pair2)=>({id,label:id,stage,court,pair1,pair2,actualMatchStartedAt:1,finishedAt:2,result:{scoreA:11,scoreB:7,winner:'A'}});
 const pairs=[pair(0,1,1),pair(2,3,2),pair(4,5,3),pair(6,7,4)];
 state={...state,status:'Completed',actualStartedAt:'2026-12-10T19:00:00Z',currentRound:5,matches:state.matches.map(m=>({...m,status:'completed',court:null,result:{scoreA:11,scoreB:7,winner:'A'}})),knockoutState:{currentStage:'Final',pairs,bracket:[completed('Final 1','Final',1,pairs[0],pairs[1]),completed('Bronze playoff','3rd',2,pairs[2],pairs[3])]}};
}
if(resultsMail){state={...state,status:'Group Complete',knockoutState:{...state.knockoutState,bracket:state.knockoutState.bracket.map(m=>m.stage==='Final'?{...m,finishedAt:null,result:null}:m)}};}
if(prizesOnly&&window.__prizeFault){
 state={...state,spotPrize:{live:false,excluded:[],winners:roster.slice(6,14).map((playerId,i)=>({
  playerId,operationId:'prior-test-prize-'+i,at:'2026-12-07T21:55:01Z',revealAt:'2026-12-07T21:55:09Z'
 }))}};
}
let prizeFaultRead=false,prizeFaultSent=false;
let stage=resultsMail?'knockout':earlyPrize?'live':prizesOnly?'results':scenario.has('published')?'fixtures':'registration', updateTournament;
let tournament={id:'isolated-thursday',format:'Tournival',name:'Thursday Tournival rehearsal',status:'In Progress',kotc_num_courts:initialCourts,player_ids:roster,host_club_id:'sandbox',tournival_state:JSON.stringify(state),tournival_player_stage:stage};
function refresh(){tournament={...tournament,status:state.status,tournival_state:JSON.stringify(state),tournival_player_stage:stage};updateTournament(tournament);}
base44.functions.invoke=async(name,p)=>{
 if(name==='announcementSettings')return {data:{byKey:{}}};
 if(resultsMail&&name==='communicationsEngine'){
  if(p.action==='tournival_audience')return {data:{success:true,audience:[],warnings:[{type:'queue_blocked',purpose:'tournival_results',reason:'Synthetic Centre warning'}]}};
  if(p.action==='audit_tournival_queue')return {data:{success:true}};
 }
 if(resultsMail&&p.action==='tournival_results_notice'){
  if(p.resultsRevision!==state.revision||state.status!=='Completed')throw Error('Missing finalisation revision');
  window.__resultsMailRequests=(window.__resultsMailRequests||[]).concat(p);
  return new Promise(resolve=>{window.__releaseResultsMail=()=>resolve({data:{success:true,partial:true,counts:{
   accepted:5,alreadyAccepted:0,queued:1,review:0,notQueued:13,missingEmail:1,ineligible:0,suppressed:0,failed:0
  }}});});
 }
 if(name!=='legacyTournamentManager')throw Error('Unexpected non-sandbox call');
 if(p.action==='get_state')return {data:{success:true,tournament}};
 if(p.action==='spot_prize'&&prizesOnly){
  const pool=prizePool(state);
  if(p.prizeAction==='read'&&prizeFaultRead){
   prizeFaultRead=false;
   return {status:503,data:{error:'Injected confirmation read failure'}};
  }
  if(p.prizeAction!=='read'){
   if(p.expectedRevision!==state.revision)return {status:409,data:{error:'Revision conflict'}};
   state={...state,revision:state.revision+1,spotPrize:nextPrize(state,{...p,action:p.prizeAction})};refresh();
   if(window.__prizeFault&&!prizeFaultSent&&p.prizeAction==='draw'&&state.spotPrize.winners.length===9){
    prizeFaultSent=true;prizeFaultRead=true;
    if(window.__prizeFault==='hang')return new Promise(()=>{});
    return {status:409,data:{error:'Request failed with status code 409'}};
   }
  }
  return {data:{pool,draw:state.spotPrize||{excluded:[],winners:[]},revision:state.revision}};
 }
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
   const resultsNoticePending=resultsMail&&state.status!=='Completed'&&next.status==='Completed';
   state={...next,revision:state.revision+1};refresh();return {data:{success:true,revision:state.revision,resultsNoticePending}};
 }
 throw Error('Unsupported sandbox action: '+p.action);
};
function App(){
 const [current,update]=React.useState(tournament);updateTournament=update;
 return <main className="p-3"><TournivalView tournament={current} players={players} allPlayers={players} isAdmin={true} queryClient={{invalidateQueries:()=>{}}}/>
  <div data-testid="stage-evidence">{stage}</div><div data-testid="sporting-revision">{state.revision}</div><div data-testid="prize-count">{state.spotPrize?.winners?.length||0}</div><div data-testid="qual-count">{state.matches.filter(m=>m.result).length}</div><div data-testid="cup-count">{state.knockoutState?.bracket.filter(m=>m.result).length||0}</div>
 </main>;
}
createRoot(document.getElementById('root')).render(<MemoryRouter>{resultsMail?<AuthContext.Provider value={{user:{id:'test',active_tenant_id:'sandbox-tenant',active_club_id:'sandbox',role:'admin'}}}><App/><Toaster/></AuthContext.Provider>:<App/>}</MemoryRouter>);
