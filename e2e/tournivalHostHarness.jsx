import {rehearseBulkCheckIn} from '../base44/functions/legacyTournamentManager/tournivalBulkCheckIn.ts';
import {AuthContext} from '../src/lib/AuthContext.jsx';
import {rehearsalCommunication} from '../base44/functions/legacyTournamentManager/rehearsalCommunications.ts';
import {rehearsalHostOperation} from '../base44/functions/legacyTournamentManager/rehearsalHostOperations.ts';
import {replaceQualificationPlayer} from '../src/lib/tournivalRosterRehearsal.js';
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import TournivalView from '../src/components/tournival/TournivalView.jsx';
import {generateQualificationFixtures} from '../src/lib/tournivalEngine.js';
import {indexTournivalMatches,scheduleTournivalCourts} from '../src/lib/tournivalScheduler.js';
import {base44} from '../src/api/base44Client.js';
import '../src/index.css';

const players=Array.from({length:16},(_,i)=>({
 id:'player'+(i+1),full_name:'Simulated Player '+(i+1),skill_rating:Math.max(1,5-i*0.1),status:'Active'
}));
const ids=players.map(p=>p.id);
let updateParent;
let currentState=null;
const harnessMode=new URLSearchParams(location.search);
const waveTest=harnessMode.has('timed-organiser');
const draftHandoff=harnessMode.has('draft-handoff');
let pendingLast;
if(draftHandoff){
 const rounds=generateQualificationFixtures(ids,4,2);
 const matches=indexTournivalMatches(rounds).map((m,i)=>({...m,status:i===7?'playing':'completed',actualMatchStartedAt:1,...(i===7?{}:{result:{scoreA:11,scoreB:6,winner:'A'}})}));
 const results={};
 for(const m of matches.slice(0,7))results[m.round]={...results[m.round],[m.order+1]:m.result};
 pendingLast=matches.at(-1);
 let saved;
 try{saved=JSON.parse(sessionStorage.getItem('mock:handoff:sporting'));}catch{}
 currentState=saved||{revision:8,playerIds:ids,seedOrder:ids,seedOrderConfirmed:true,seedOrderLocked:true,numCourts:4,numRounds:2,qualificationGames:2,matchFormat:'timed_10',knockoutPairs:8,playoffFormat:'compass',rounds,matches,results,currentRound:2,status:'In Progress',drawPreparedAt:new Date().toISOString(),actualStartedAt:new Date().toISOString()};
 window.submitDelegatedLastScore=()=>{
  const result={scoreA:11,scoreB:8,winner:'A'};
  currentState={...currentState,revision:9,currentRound:3,status:'Group Complete',matches:currentState.matches.map(m=>m.id===pendingLast.id?{...m,status:'completed',result}:m),results:{...currentState.results,[pendingLast.round]:{...currentState.results[pendingLast.round],[pendingLast.order+1]:result}}};
  sessionStorage.setItem('mock:handoff:sporting',JSON.stringify(currentState));
 };
 window.draftTestWrites=[];
}

if(waveTest){
 const rounds=generateQualificationFixtures(ids,4,2);
 currentState={revision:1,playerIds:ids,seedOrder:ids,seedOrderConfirmed:true,seedOrderLocked:true,numCourts:4,numRounds:2,qualificationGames:2,matchFormat:'timed_10',knockoutPairs:8,playoffFormat:'compass',rounds,
   matches:scheduleTournivalCourts(indexTournivalMatches(rounds),{courts:4}).matches,results:{},currentRound:1,status:'In Progress',drawPreparedAt:new Date().toISOString(),actualStartedAt:new Date().toISOString()};
}
window.organiserWaveSaves=[];

const rosterAddTest=harnessMode.has('roster-add');
let rosterAddRows=players.slice(0,harnessMode.get('roster-add')==='fifteen'?15:1).map(p=>({id:p.id+'-registration',playerId:p.id,name:p.full_name,status:'confirmed',paymentStatus:'not_required',checkedIn:false}));
window.syntheticRosterAdds=[];
const savedFifteen=harnessMode.get('roster-add')==='fifteen'?{playerIds:rosterAddRows.map(r=>r.playerId),seedOrder:rosterAddRows.map(r=>r.playerId),seedOrderConfirmed:true,matchFormat:'first_11_by1',numCourts:4,numRounds:4,qualificationGames:4,knockoutPairs:8,playoffFormat:'standard',revision:0,rounds:[]}:null;

const attendanceTest=harnessMode.has('attendance');
const hostLinksPhase=harnessMode.get('host-links');
let hostPackGrants=[];
window.hostPackCalls=[];

const bulkLive=harnessMode.has('bulk-live');
const bulkFixture=harnessMode.has('bulk')||bulkLive;
window.syntheticBulkCalls=[];
const scheduleTest=harnessMode.has('schedule');
const rehearsalSchedule=harnessMode.has('schedule-rehearsal');
const readSchedule=()=>JSON.parse(sessionStorage.getItem('synthetic-event-times')||'{"event_start_time":"19:00","event_end_time":"22:00"}');
window.syntheticScheduleCalls=[];
window.syntheticPlayerLinkCalls=[];
const replacementTest=harnessMode.has('replacement')||attendanceTest;
const liveNameRefresh=harnessMode.has('live-name-refresh');
const syntheticIncomingId='abcdef0123456789abcdef01';
const syntheticRows=Array.from({length:20},(_,i)=>({id:'r'+i,playerId:'p'+i,name:(harnessMode.has('replacement-az')?['Zoe Example','Áine Example','Brian Example Roster'][i]:null)||'Synthetic Player '+i,status:'confirmed',paymentStatus:'simulated',checkedIn:true}));
const match={id:'m1',round:1,order:0,status:'playing',court:1,startedAt:123,actualMatchStartedAt:null,teamA:['p0','p1'],teamB:['p2','p3'],revision:1};
const waiting={...match,id:'m2',order:1,status:'waiting',court:null,startedAt:null,teamA:['p4','p5'],teamB:['p6','p7']};
const started={...match,id:'m3',order:2,court:2,actualMatchStartedAt:123,teamA:['p8','p9'],teamB:['p10','p11']};
const initial={rows:syntheticRows,state:{rehearsal:true,revision:14,numCourts:4,numRounds:1,playerIds:syntheticRows.map(r=>r.playerId),seedOrder:syntheticRows.map(r=>r.playerId),seedOrderConfirmed:true,rounds:[{roundNumber:1,courts:[match,waiting,started],bench:[]}],matches:[match,waiting,started],results:{},currentRound:1,status:'In Progress',actualStartedAt:'2026-12-09T19:00:00Z',playerPublicationStage:'live'},checks:{}};
const attendanceInitial={...initial,rows:[...syntheticRows.map((r,i)=>({...r,checkedIn:i>=2})),{id:'payment-test',playerId:'pending-player',name:'Synthetic Pending Payment',status:'pending_payment',paymentStatus:'pending',checkedIn:false}],state:{...initial.state,actualStartedAt:null,drawPreparedAt:'2026-12-09T17:00:00Z',playerPublicationStage:'fixtures',matches:initial.state.matches.map(m=>({...m,actualMatchStartedAt:null}))}};
const bulkRows=[...attendanceInitial.rows.map((r,i)=>({...r,name:['Siobhán Example','Noel Example','Irene Example'][i]||r.name})),
 {id:'withdrawn',playerId:'removed',name:'A Withdrawn',status:'withdrawn',paymentStatus:'paid',checkedIn:false},
 {id:'waitlisted',playerId:'waiting',name:'A Waitlist',status:'waitlisted',paymentStatus:'paid',checkedIn:false}];
const hostPhaseState=hostLinksPhase==='setup'?null:{
 ...attendanceInitial.state,paused:true,actualStartedAt:['live','knockout','completed'].includes(hostLinksPhase)?'2026-12-10T19:00:00Z':null,
 status:hostLinksPhase==='completed'?'Completed':hostLinksPhase==='knockout'?'Group Complete':'In Progress',
 knockoutState:hostLinksPhase==='knockout'?{pairs:[],bracket:[],currentStage:'Quarter-Final'}:undefined
};
const completedInitial={...attendanceInitial,state:{...attendanceInitial.state,status:'Completed',actualStartedAt:'2026-12-09T19:00:00Z',matches:[{...match,status:'completed',court:null,result:{scoreA:11,scoreB:7},actualMatchStartedAt:100}]}};

const futureFixtures=Array.from({length:3},(_,i)=>({...waiting,id:'future-'+(i+2),round:i+2,order:0,teamA:['p0','p'+(12+i)],teamB:['p'+(15+i),'p19']}));
const allRoundsInitial={...initial,state:{...initial.state,numRounds:4,rounds:[...initial.state.rounds,...futureFixtures.map(f=>({roundNumber:f.round,courts:[f],bench:[]}))],matches:[...initial.state.matches,...futureFixtures]}};
const replacementDirectory=[{player_id:'new',full_name:'Brian Example'},{player_id:'reserve-2',full_name:'Brianna Sample'},{player_id:'p1',full_name:'Brian Already Playing'},...(harnessMode.has('replacement-az')?[{player_id:'other-name-match',full_name:'Áine Brian'}]:[])];
const blockedWaiting={...waiting,teamA:['p0','p5']};
const lastOnCourt={...match,id:'already-scored',order:3,status:'completed',court:null,completedCourt:3,finishedAt:Date.now()-40000,actualMatchStartedAt:100,teamA:['p12','p13'],teamB:['p14','p15'],result:{scoreA:11,scoreB:6,winner:'A'}};
const waitingInitial={...initial,state:{...initial.state,rounds:[{roundNumber:1,courts:[match,blockedWaiting,started,lastOnCourt],bench:[]}],matches:[match,blockedWaiting,started,lastOnCourt]}};
const readRecord=()=>JSON.parse(sessionStorage.getItem('synthetic-roster-record')||JSON.stringify({revision:14,payload_json:JSON.stringify(attendanceTest?(harnessMode.has('dupr')?completedInitial:bulkFixture?{...attendanceInitial,rows:bulkRows}:attendanceInitial):(harnessMode.has('all-rounds')?allRoundsInitial:harnessMode.has('waiting-layout')?waitingInitial:initial))}));
const initialLiveNameState={...allRoundsInitial.state,rehearsal:false,actualStartedAt:null,
 drawPreparedAt:'2026-12-10T17:00:00Z',playerPublicationStage:'fixtures',
 seedOrderLocked:true,matches:allRoundsInitial.state.matches.map(m=>({...m,actualMatchStartedAt:null}))};
window.syntheticLiveNameBefore=initialLiveNameState;
window.syntheticLiveNameWrites=[];
const queryClient=new QueryClient({defaultOptions:{queries:{retry:false}}});
if(draftHandoff){queryClient.setQueryData=(_key,fn)=>updateParent(fn);}
window.syntheticCalls=[];
base44.functions.invoke=async(name,payload)=>{
 if(rosterAddTest&&name==='legacyTournamentManager'){
  if(payload.tournamentId!=='tournival-test')throw Error('Incorrect tournament scope');
  if(payload.action==='update_tournival'){
   if(payload.expectedRevision!==(currentState?.revision||0))throw Error('Stale save');
   currentState={...JSON.parse(payload.tournival_state),revision:(currentState?.revision||0)+1};
   window.syntheticRosterSportSave=currentState;
   updateParent(t=>({...t,tournival_state:JSON.stringify(currentState)}));
   return {data:{success:true,revision:currentState.revision}};
  }
  if(payload.action==='tournival_roster_candidates')return {data:{people:[]}};
  if(payload.action==='tournival_registrations')return {data:{success:true,registrations:rosterAddRows,capacity:32}};
  if(payload.action==='tournival_manual_search')return {data:{success:true,players:[
   {id:'z-example',name:'Zoe Tester',email:'zoe@example.invalid'},
   {id:'a-example',name:'Aisling Tester',email:'aisling@example.invalid'}
  ]}};
  if(payload.action==='tournival_manual_add'){
   if(payload.paymentMode!=='complimentary')throw Error('Unexpected payment mode');
   window.syntheticRosterAdds.push(payload);
   if(rosterAddRows.some(row=>row.playerId===payload.playerId))return {data:{error:'Player already registered'}};
   const row={id:'registration-'+payload.playerId,playerId:payload.playerId,name:payload.playerId==='a-example'?'Aisling Tester':'Zoe Tester',status:'confirmed',paymentStatus:'not_required',checkedIn:false};
   rosterAddRows=[...rosterAddRows,row];
   updateParent(t=>({...t,player_ids:[...new Set([...t.player_ids,payload.playerId])]}));
   return {data:{success:true,personalPath:'/tournival/player/isolated-test'}};
  }
  throw Error('Unexpected roster action '+payload.action);
 }
 if(liveNameRefresh&&name==='legacyTournamentManager'){
  if(payload.action==='tournival_registrations')return {data:{registrations:syntheticRows,capacity:20}};
  if(payload.action==='tournival_roster_candidates')return {data:{people:[{player_id:syntheticIncomingId,full_name:'Brian Example'}]}};
  if(payload.action==='update_tournival'){
   if(payload.tournamentId!=='tournival-test'||payload.expectedRevision!==initialLiveNameState.revision||
      payload.correctionReason!=='Roster substitution: replace')throw Error('Incorrect live substitution save scope');
   const next=JSON.parse(payload.tournival_state);
   window.syntheticLiveNameWrites.push(next);
   // Deliberately keep both the registered roster and directory stale.
   updateParent(old=>({...old,tournival_state:JSON.stringify({...next,revision:initialLiveNameState.revision+1})}));
   return {data:{success:true,revision:initialLiveNameState.revision+1}};
  }
  throw Error('Unexpected mocked live action '+payload.action);
 }
 if(scheduleTest&&name==='legacyTournamentManager'&&payload.action==='set_tournival_schedule'){
  if(rehearsalSchedule)throw Error('Live schedule save must not run from rehearsal');
  window.syntheticScheduleCalls.push(payload);
  const old=readSchedule();
  if(old.event_start_time!==payload.expectedStartTime||old.event_end_time!==payload.expectedEndTime)throw Error('Stale times');
  const times={event_start_time:payload.startTime,event_end_time:payload.endTime};
  sessionStorage.setItem('synthetic-event-times',JSON.stringify(times));
  updateParent(previous=>({...previous,...times}));
  return {data:{success:true,startTime:payload.startTime,endTime:payload.endTime}};
 }
 if(scheduleTest&&name==='legacyTournamentManager'&&payload.action==='set_tournival_player_publishing'){
  window.syntheticPlayerLinkCalls.push(payload);
  return {data:{success:true}};
 }
 if(hostLinksPhase&&name==='legacyTournamentManager'){
  window.hostPackCalls.push(payload.action);
  if(payload.action==='tournival_host_candidates')return {data:{success:true,people:[{id:'p0',full_name:'Riley Host'},{id:'p1',full_name:'Alex Host'}]}};
  if(payload.action==='list_tournival_host_links')return {data:{success:true,hosts:hostPackGrants}};
  if(payload.action==='appoint_tournival_host'){
   if(payload.tournamentId!=='tournival-test')throw Error('Wrong tournament');
   hostPackGrants=[...hostPackGrants,{id:payload.personId,name:payload.personId==='p0'?'Riley Host':'Alex Host',expiresAt:'2099-01-01'}];
   return {data:{success:true}};
  }
  if(payload.action==='revoke_tournival_host_links'){
   hostPackGrants=hostPackGrants.map(h=>h.id===payload.hostLinkId?{...h,revokedAt:'2026-12-10T19:01:00Z'}:h);
   return {data:{success:true}};
  }
  throw Error('Host management unexpectedly called '+payload.action);
 }
 if(bulkLive&&name==='legacyTournamentManager'){
  const rows=JSON.parse(sessionStorage.getItem('bulk-live-rows'))||bulkRows;
  if(payload.action==='tournival_registrations')return {data:{registrations:rows,capacity:20}};
  if(payload.action==='tournival_check_in_all'){
   window.syntheticBulkCalls.push(payload);
   const ids=harnessMode.has('partial')?payload.registrationIds.slice(0,1):payload.registrationIds;
   const result=rehearseBulkCheckIn({rows},ids);
   sessionStorage.setItem('bulk-live-rows',JSON.stringify(result.payload.rows));
   return {data:{success:true,confirmedIds:result.confirmedIds}};
  }
  if(payload.action==='tournival_check_in'){
   sessionStorage.setItem('bulk-live-rows',JSON.stringify(rows.map(r=>r.id===payload.registrationId?{...r,checkedIn:payload.checkedIn}:r)));
   return {data:{success:true,checkedIn:payload.checkedIn}};
  }
  throw Error('Unsupported live harness call: '+payload.action);
 }
 if(replacementTest){
  window.syntheticCalls.push(payload.action);
  if(name==='announcementSettings')return {data:{byKey:{}}};
  if(name==='communicationsEngine'&&payload.action==='rehearsal_tournival_update_preview')return {data:{success:true,html:'<p>Preview of simulated message</p>',text:'Rehearsal only',colours:{}}};
  if(name==='legacyTournamentManager'&&payload.action==='rehearsal_communications'){
   const record=readRecord(),data=JSON.parse(record.payload_json),result=rehearsalCommunication(data.rows,data.simulatedOperations||{},payload.operation,payload);
   if(result.operations)sessionStorage.setItem('synthetic-roster-record',JSON.stringify({revision:record.revision+1,payload_json:JSON.stringify({...data,simulatedOperations:result.operations})}));
   return {data:result.response};
  }
  if(name!=='legacyTournamentManager')throw Error('Blocked '+name);
  if(payload.action==='tournival_registrations')return {data:{registrations:syntheticRows}};
  if(payload.action==='rehearsal_load')return {data:{record:readRecord()}};
  if(['rehearsal_host_candidates','rehearsal_list_host_links','rehearsal_appoint_host','rehearsal_revoke_host','rehearsal_contacts'].includes(payload.action)){
   const record=readRecord(),data=JSON.parse(record.payload_json),result=rehearsalHostOperation(data.rows,data.simulatedOperations||{},payload.action,payload,Date.now());
   if(result.operations)sessionStorage.setItem('synthetic-roster-record',JSON.stringify({revision:record.revision+1,payload_json:JSON.stringify({...data,simulatedOperations:result.operations})}));
   return {data:result.response};
  }
  if(attendanceTest&&payload.action==='rehearsal_registrations')return harnessMode.has('attendance-offline')?{status:503,data:{error:'Simulated attendance outage'}}:{data:{registrations:JSON.parse(readRecord().payload_json).rows,capacity:20}};
  if(attendanceTest&&payload.action==='rehearsal_payment'){
   const record=readRecord(),data=JSON.parse(record.payload_json);
   data.rows=data.rows.map(r=>r.id===payload.registrationId&&r.status==='pending_payment'?{...r,status:'confirmed',paymentStatus:'simulated'}:r);
   sessionStorage.setItem('synthetic-roster-record',JSON.stringify({revision:record.revision+1,payload_json:JSON.stringify(data)}));
   return {data:{success:true,simulated:true,providerCalled:false}};
  }
  if(attendanceTest&&payload.action==='rehearsal_check_in_all'){
   window.syntheticBulkCalls.push(payload);
   const record=readRecord(),data=JSON.parse(record.payload_json),result=rehearseBulkCheckIn(data,payload.registrationIds);
   sessionStorage.setItem('synthetic-roster-record',JSON.stringify({revision:record.revision+1,payload_json:JSON.stringify(result.payload)}));
   return {data:{success:true,confirmedIds:result.confirmedIds}};
  }
  if(attendanceTest&&payload.action==='rehearsal_check_in'){
   if(payload.registrationId==='r0')await new Promise(resolve=>{window.releaseFirstCheckIn=resolve;});
   const record=readRecord(),data=JSON.parse(record.payload_json);
   data.rows=data.rows.map(r=>r.id===payload.registrationId?{...r,checkedIn:payload.checkedIn}:r);
   sessionStorage.setItem('synthetic-roster-record',JSON.stringify({revision:record.revision+1,payload_json:JSON.stringify(data)}));
   return {data:{success:true,checkedIn:payload.checkedIn}};
  }
  if(payload.action==='rehearsal_roster_candidates')return {data:{people:replacementDirectory}};
  if(payload.action==='rehearsal_save'){const record=readRecord();if(payload.expectedRevision!==record.revision)throw Error('Stale');const next={revision:record.revision+1,payload_json:JSON.stringify(payload.payload)};sessionStorage.setItem('synthetic-roster-record',JSON.stringify(next));return {data:{record:next}};}
  if(payload.action==='rehearsal_roster_replace'){
   const record=readRecord();if(payload.expectedRevision!==record.revision||payload.tournamentId!=='tournival-test')throw Error('Scope or revision mismatch');
   const data=JSON.parse(record.payload_json);
   const person=replacementDirectory.find(p=>p.player_id===payload.incoming);
   if(!person||data.state.playerIds.includes(payload.incoming))throw Error('Ineligible replacement');
   window.syntheticBeforeReplacement=data.state;
   data.state=replaceQualificationPlayer(data.state,payload.outgoing,payload.incoming);data.state.revision++;data.rows.push({id:person.player_id,playerId:person.player_id,name:person.full_name,status:'confirmed',paymentStatus:'simulated',checkedIn:true});data.rows.find(r=>r.playerId===payload.outgoing).checkedIn=false;
   sessionStorage.setItem('synthetic-roster-record',JSON.stringify({revision:record.revision+1,payload_json:JSON.stringify(data)}));return {data:{success:true}};
  }
  throw Error('Blocked action '+payload.action);
 }
 if(draftHandoff&&name==='legacyTournamentManager'&&payload.action==='get_state'&&payload.sportingOnly){
  return {data:{success:true,revision:currentState.revision,...(payload.clientRevision===currentState.revision?{unchanged:true}:{state:currentState})}};
 }
 if(draftHandoff&&name==='legacyTournamentManager'&&payload.action==='set_tournival_player_publishing'){
  window.draftTestWrites.push(payload.stage);
  updateParent(prev=>({...prev,tournival_player_stage:payload.stage}));
  return {data:{success:true,stage:payload.stage}};
 }
 if(name==='legacyTournamentManager'&&payload.action==='update_tournival'){
  if((currentState?.revision||0)!==payload.expectedRevision){
   return {data:{error:'Stale version, refresh state'}};
  }
  const next=JSON.parse(payload.tournival_state);
  next.revision=(currentState?.revision||0)+1;
  currentState=next;
  if(waveTest)window.organiserWaveSaves.push(next);
  if(draftHandoff){window.draftTestWrites.push(next);sessionStorage.setItem('mock:handoff:sporting',JSON.stringify(next));}
  updateParent(prev=>({...prev,tournival_state:JSON.stringify(next),status:payload.status}));
  return {data:{success:true,revision:next.revision}};
 }
 if(name==='legacyTournamentManager'&&payload.action==='create_tournival_registration_link'){
  return {data:{success:true,path:'/tournival/register/trn_test'}};
 }
 if(name==='legacyTournamentManager'&&payload.action==='tournival_registrations'){
  return {data:{success:true,registrations:[{"id":"reg0","playerId":"roster0","name":"Roster Player 1","status":"confirmed","paymentStatus":"paid","checkedIn":false},{"id":"reg1","playerId":"roster1","name":"Roster Player 2","status":"confirmed","paymentStatus":"paid","checkedIn":false},{"id":"reg2","playerId":"roster2","name":"Roster Player 3","status":"confirmed","paymentStatus":"paid","checkedIn":false},{"id":"reg3","playerId":"roster3","name":"Roster Player 4","status":"confirmed","paymentStatus":"paid","checkedIn":false},{"id":"reg4","playerId":"roster4","name":"Roster Player 5","status":"confirmed","paymentStatus":"paid","checkedIn":false},{"id":"reg5","playerId":"roster5","name":"Roster Player 6","status":"confirmed","paymentStatus":"paid","checkedIn":false},{"id":"reg6","playerId":"roster6","name":"Roster Player 7","status":"confirmed","paymentStatus":"paid","checkedIn":false},{"id":"reg7","playerId":"roster7","name":"Roster Player 8","status":"confirmed","paymentStatus":"paid","checkedIn":false},{"id":"reg8","playerId":"roster8","name":"Roster Player 9","status":"confirmed","paymentStatus":"paid","checkedIn":false},{"id":"reg9","playerId":"roster9","name":"Roster Player 10","status":"confirmed","paymentStatus":"paid","checkedIn":false},{"id":"reg10","playerId":"roster10","name":"Roster Player 11","status":"confirmed","paymentStatus":"paid","checkedIn":false},{"id":"reg11","playerId":"roster11","name":"Roster Player 12","status":"confirmed","paymentStatus":"paid","checkedIn":false},{"id":"reg12","playerId":"roster12","name":"Roster Player 13","status":"confirmed","paymentStatus":"paid","checkedIn":false},{"id":"reg13","playerId":"roster13","name":"Roster Player 14","status":"confirmed","paymentStatus":"paid","checkedIn":false},{"id":"reg14","playerId":"roster14","name":"Roster Player 15","status":"confirmed","paymentStatus":"paid","checkedIn":false},{"id":"reg15","playerId":"roster15","name":"Roster Player 16","status":"confirmed","paymentStatus":"paid","checkedIn":false},{"id":"reg16","playerId":"roster16","name":"Roster Player 17","status":"confirmed","paymentStatus":"paid","checkedIn":false},{"id":"reg17","playerId":"roster17","name":"Roster Player 18","status":"confirmed","paymentStatus":"not_required","checkedIn":false},{"id":"reg18","playerId":"roster18","name":"Roster Player 19","status":"confirmed","paymentStatus":"paid","checkedIn":false},{"id":"reg19","playerId":"roster19","name":"Roster Player 20","status":"confirmed","paymentStatus":"paid","checkedIn":false},{"id":"reg20","playerId":"roster20","name":"Roster Player 21","status":"confirmed","paymentStatus":"paid","checkedIn":false},{"id":"reg21","playerId":"roster21","name":"Roster Player 22","status":"confirmed","paymentStatus":"paid","checkedIn":false},{"id":"reg22","playerId":"roster22","name":"Roster Player 23","status":"confirmed","paymentStatus":"paid","checkedIn":false},{"id":"reg23","playerId":"roster23","name":"Roster Player 24","status":"confirmed","paymentStatus":"paid","checkedIn":false},{"id":"reg24","playerId":"roster24","name":"Roster Player 25","status":"waitlisted","paymentStatus":"not_required","checkedIn":false},{"id":"reg25","playerId":"roster25","name":"Roster Player 26","status":"waitlisted","paymentStatus":"not_required","checkedIn":false}]}};
 }
 if(name==='duprIntegration'){
  return {data:{success:true,mode:'dry_run_only',eligibleCount:0,excludedCount:0,reasons:{}}};
 }
 if(name==='announcementSettings'){
  return {data:{byKey:{}}};
 }
 throw Error('Unexpected backend call: '+name+' / '+payload?.action);
};
function App(){
 const [tournament,setTournament]=useState({id:'tournival-test',format:'Tournival',name:'Tournival Full Host Journey',
    status:'Draft',kotc_num_courts:4,player_ids:ids,event_fee_amount:0,host_club_id:'sandbox',...(scheduleTest?readSchedule():{}),...(savedFifteen?{tournival_state:JSON.stringify(savedFifteen)}:{}),
    ...((waveTest||draftHandoff)?{status:'In Progress',tournival_state:JSON.stringify(currentState),tournival_player_stage:'live'}:{}),
    ...(liveNameRefresh?{status:'In Progress',player_ids:syntheticRows.map(r=>r.playerId),tournival_state:JSON.stringify(initialLiveNameState),tournival_player_stage:'fixtures'}:{}),
    ...(hostLinksPhase?{status:hostPhaseState?.status||'Draft',tournival_state:hostPhaseState?JSON.stringify(hostPhaseState):null,
      tournival_player_stage:({setup:'registration',prepared:'fixtures',live:'live',knockout:'knockout',completed:'results'})[hostLinksPhase]}:{})});
 updateParent=setTournament;
 const rosterPlayers=rosterAddTest?rosterAddRows.map(r=>({id:r.playerId,full_name:r.name})):liveNameRefresh?syntheticRows.map(p=>({id:p.playerId,full_name:p.name})):players;
 return <main style={{maxWidth:1050,margin:'auto',padding:10}}>
  <h1>Full Tournival host journey — simulated backend</h1>
  <TournivalView tournament={tournament} players={rosterPlayers} allPlayers={rosterPlayers}
    isAdmin={true} rehearsal={rehearsalSchedule} queryClient={queryClient}/>
  {hostLinksPhase&&<output data-testid="host-pack-sporting-state" hidden>{tournament.tournival_state||"Draft"}</output>}
  <pre data-testid="server-revision" style={{display:'none'}}>{currentState?.revision||0}</pre>
  <pre data-testid="server-status" style={{display:'none'}}>{currentState?.status||'Draft'}</pre>
 </main>;
}
createRoot(document.getElementById('root')).render(<AuthContext.Provider value={{user:{active_tenant_id:'synthetic-tenant',active_club_id:'sandbox'}}}><QueryClientProvider client={queryClient}><MemoryRouter><App/></MemoryRouter></QueryClientProvider></AuthContext.Provider>);
