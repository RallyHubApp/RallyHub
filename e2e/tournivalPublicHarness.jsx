import React from 'react';
import {AppearanceProvider} from '../src/lib/AppearanceContext.jsx';
import {createRoot} from 'react-dom/client';
import {MemoryRouter,Routes,Route} from 'react-router-dom';
import {base44} from '../src/api/base44Client.js';
import PublicTournivalRegistration from '../src/pages/PublicTournivalRegistration.jsx';
import PublicTournivalPlayer from '../src/pages/PublicTournivalPlayer.jsx';
import PublicTournivalHall from '../src/pages/PublicTournivalHall.jsx';
import TournivalRehearsalPreview from '../src/pages/TournivalRehearsalPreview.jsx';
import {playerSport as rehearsalPlayerSport} from '../base44/functions/legacyTournamentManager/playerSport.ts';
import {effectivePlayerStage as rehearsalStage} from '../base44/functions/legacyTournamentManager/effectivePlayerStage.ts';
import PublicTournivalHost from '../src/pages/PublicTournivalHost.jsx';
import {createKnockoutPairs,generateGroupFixtures} from '../src/lib/tournivalEngine.js';
import {buildKnockoutState} from '../src/lib/tournivalKnockoutDraft.js';
import {indexTournivalMatches,scheduleTournivalCourts} from '../src/lib/tournivalScheduler.js';
import '../src/index.css';
const ids=Array.from({length:16},(_,i)=>'p'+i),names=Object.fromEntries(ids.map((id,i)=>[id,'Test Player '+(i+1)]));
const state={revision:4,currentRound:1,numCourts:4,numRounds:2,matchFormat:'timed_10',
 playerIds:ids,rounds:[{roundNumber:1,courts:[{courtNumber:1,teamA:['p0','p1'],teamB:['p2','p3']}]}],
 results:{1:{1:{scoreA:8,scoreB:5,winner:'A'}}},knockoutState:null};
const event={id:'test',name:'Tournival Sandbox Event',date:'2026-10-22',venue:'Simulation Hall',status:'In Progress',
 registered:12,capacity:16,waitlisted:2,fee:5,currency:'EUR'};
let hostState={...state,numCourts:4,numRounds:2,
 rounds:generateGroupFixtures(ids,4,2),matches:indexTournivalMatches(generateGroupFixtures(ids,4,2)),
 results:{},revision:1,status:'In Progress',paused:false};
const scenario=new URLSearchParams(location.search);
if(scenario.has('help-format')){
 hostState={...hostState,matchFormat:scenario.get('help-format'),numCourts:3,venueMinutes:120};
}
if(scenario.has('host-prize')){
 const pairs=createKnockoutPairs(ids.map(id=>({id,name:names[id]})),ids);
 hostState={...hostState,actualStartedAt:Date.now()-60000,knockoutState:buildKnockoutState(pairs,{})};
 if(scenario.has('medal-prize')){
  const completed=(id,stage,court,pair1,pair2)=>({id,label:id,stage,court,pair1,pair2,actualMatchStartedAt:1,finishedAt:2,result:{scoreA:11,scoreB:7,winner:'A'}});
  hostState={...hostState,status:'Completed',knockoutState:{currentStage:'Final',pairs,bracket:[completed('Final 1','Final',1,pairs[0],pairs[1]),completed('Bronze playoff','3rd',2,pairs[2],pairs[3])]}};
 }

 window.__setHostPrize=(spotPrize)=>{hostState={...hostState,revision:hostState.revision+1,spotPrize};};
}
if(scenario.has('handover')){
 const qualification=hostState.matches.map((m,i)=>({...m,status:'completed',court:i%4+1,result:{scoreA:11,scoreB:7,winner:'A'}}));
 hostState={...hostState,actualStartedAt:Date.now()-60000,status:'Group Complete',matches:qualification};
 const release=()=>{
  const pairs=createKnockoutPairs(ids.map(id=>({id,name:names[id]})),ids);
  hostState={...hostState,revision:hostState.revision+1,knockoutState:buildKnockoutState(pairs,{})};
 };
 window.__releaseHostKnockout=release;
 if(scenario.has('locked'))release();
}
if(scenario.has('timed-wave')){
 const mode=scenario.get('timed-wave');
 const opening=scheduleTournivalCourts(hostState.matches,{courts:4}).matches;
 hostState={...hostState,matches:opening,drawPreparedAt:Date.now()-40000,actualStartedAt:mode==='not-started'?null:Date.now()-30000};
 if(mode==='compass'){
  const pairs=createKnockoutPairs(ids.map(id=>({id,name:names[id]})),ids);
  hostState={...hostState,knockoutState:buildKnockoutState(pairs,[],null,'compass'),playoffFormat:'compass'};
 }
}
window.hostWaveSaves=[];
window.hostPreviewCalls=[];
const hostCall=(body)=>{
 window.hostPreviewCalls.push({worker:'host',action:body.action});
 const accessCode=Number(scenario.get('account-access'));
 if(accessCode&&body.action==='get')throw Object.assign(Error('Request failed with status code '+accessCode),{response:{status:accessCode}});
 if(body.action==='get')return {success:true,event,role:'delegated_host',
   permissions:{score:true,courts:true,finance:false,dupr:false},
   state:hostState,playerMap:names};
 if(body.action==='save'){
   if(body.expectedRevision!==hostState.revision)return {error:'Stale revision'};
   const next=JSON.parse(body.stateJson);
   if(scenario.has('timed-wave'))window.hostWaveSaves.push(next);
   hostState={...next,revision:hostState.revision+1};
   return {success:true,revision:hostState.revision};
 }
 return {error:'Forbidden'};
};
const rehearsalPlayer=(body)=>{
 if(body.action!=='rehearsal_preview'||body.view!=='player')throw Error('Unexpected rehearsal player request');
 const next=window.__yellowPrize||{};
 const sport={...hostState,spotPrize:next.draw,
  ...(next.finalPending?{knockoutState:{...hostState.knockoutState,
   bracket:hostState.knockoutState.bracket.map(m=>m.stage==='Final'?{...m,result:null,refereeScore:{scoreA:11,scoreB:7}}:m)}}:{}),
  matches:[{id:'Q1',round:1,status:'completed',court:1,teamA:['p0','p1'],teamB:['p2','p3'],result:{scoreA:11,scoreB:6,winner:'A'}}]};
 const stage=rehearsalStage(next.stage||'results',sport);
 (window.__yellowPolls??=[]).push(Date.now());
 return {preview:{event,stage,displayNames:names,player:{id:body.playerId,name:names[body.playerId]},...rehearsalPlayerSport(sport,stage,body.playerId)}};
};
const responses={
 tournivalHostAccess:hostCall,
 legacyTournamentManager:body=>{
  window.hostPreviewCalls.push({worker:'organiser',action:body.action});
  if(scenario.has('yellow-matchday')&&body.tournamentId==='test'){
   const extras=Number(scenario.get('extra-bench')||0);
   if(extras&&!hostState.playerIds.includes('bench-1')){
    const bench=Array.from({length:extras},(_,i)=>'bench-'+(i+1));
    hostState={...hostState,playerIds:[...hostState.playerIds,...bench]};
    for(const id of bench)names[id]='Bench Player '+id.slice(-1);
   }
   if(body.action==='rehearsal_preview')return {preview:{tournament:event,state:{...hostState,rehearsal:true},playerMap:names}};
   if(body.action==='rehearsal_host_save'){
    if(body.expectedRevision!==hostState.revision)return {error:'Stale rehearsal'};
    const next=JSON.parse(body.stateJson);
    if(next.rehearsal!==true)throw Error('Missing Yellow source marker');
    hostState={...next,revision:hostState.revision+1};
    window.hostWaveSaves.push(hostState);
    return {success:true,revision:hostState.revision};
   }
  }
  if(body.action==='get_state'&&body.tournamentId==='test')return {success:true,tournament:{...event,tournival_state:JSON.stringify(hostState)},players:ids.map(id=>({id,full_name:names[id]}))};
  return body.action==='rehearsal_preview'&&body.view==='host'
   ?{preview:{tournament:event,state:hostState,playerMap:names}}:body.view==='player'?rehearsalPlayer(body):{error:'Unexpected rehearsal operation'};
 },
 tournivalRegistration:body=>body.action==='get'?{success:true,event}:{
 success:true,event,personalPath:'/tournival/player/trp_demo',
 registration:{id:'registration-demo',status:'pending_payment',paymentStatus:'pending',
 checkoutUrl:'https://example.com/sandbox-payment-only',amountDue:5}},
 tournivalPlayerPortal:()=>({success:true,stage:window.__prizeTest?'results':'live',finalised:!!window.__prizeTest,...(window.__prizeTest||{}),event,player:{id:'p0',name:'Test Player 1',registrationStatus:'confirmed',
  paymentStatus:'paid',checkedIn:true},displayNames:names,matches:[{id:'Q1',round:1,court:1,status:'completed',
  teamA:['p0','p1'],teamB:['p2','p3'],result:{scoreA:8,scoreB:5}},{id:'Q2',round:2,court:null,status:'waiting',teamA:['p0','p4'],teamB:['p5','p6']},...(new URLSearchParams(location.search).has('waiting')?[]:[{id:'Q3',round:3,court:3,status:'playing',teamA:['p0','p7'],teamB:['p8','p9']}])],
 allMatches:[{id:"Q2",round:2,status:"waiting",teamA:["p0","p4"],teamB:["p5","p6"]},{id:"Q1",round:1,court:1,status:"completed",teamA:["p0","p1"],teamB:["p2","p3"],result:{scoreA:8,scoreB:5,winner:"A"}},...(new URLSearchParams(location.search).has("waiting")?[]:[{id:"Q3",round:3,court:3,status:"called",teamA:["p0","p7"],teamB:["p8","p9"]}])],bracket:[],knockout:[],revision:4}),
 tournivalPublicRead:body=>body.clientRevision===4?{success:true,unchanged:true,revision:4}:
 {success:true,event,state,playerMap:names,revision:4}
};
base44.functions.invoke=async(name,body)=>{
 if(!responses[name])throw Error('Unexpected backend call '+name);
 return {data:responses[name](body)};
};
const kind=new URLSearchParams(location.search).get('kind')||'register';
const initial=scenario.has('account-access')?'/tournival/host/event_test?referee=Final_0':kind==='host-preview'?'/tournival/host/event_test?preview=1':kind==='rehearsal-host-preview'?'/tournival/rehearsal/test/host?preview=1':kind==='rehearsal-player'?'/tournival/rehearsal/test/player/p0':kind==='rehearsal-host'?'/tournival/rehearsal/test/host':kind==='player'?'/tournival/player/trp_mock':kind==='hall'?'/tournival/live/test':kind==='host'?'/tournival/host/th_mock':'/tournival/register/trn_mock';
createRoot(document.getElementById('root')).render(<AppearanceProvider><MemoryRouter initialEntries={[initial]}>
 <Routes>
  <Route path="/tournival/register/:token" element={<PublicTournivalRegistration/>}/>
  <Route path="/tournival/player/:token" element={<PublicTournivalPlayer/>}/>
  <Route path="/tournival/live/:id" element={<PublicTournivalHall/>}/>
  <Route path="/tournival/host/:token" element={<PublicTournivalHost/>}/>
  <Route path="/tournival/rehearsal/:id/:view/:playerId" element={<TournivalRehearsalPreview/>}/>
  <Route path="/tournival/rehearsal/test/host" element={<PublicTournivalHost rehearsalId="test"/>}/>
 </Routes>
 </MemoryRouter></AppearanceProvider>);
