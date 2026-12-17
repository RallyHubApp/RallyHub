import {planDueRehearsalInvitations} from './memberWeeklyInvitationRehearsal.mjs';
import {changeSession} from './memberSessionJourney.mjs';
import {eligibleSessionPersonIds} from './memberSessionAudience.mjs';
import {createRehearsalBookingService} from './memberSessionRehearsalService.mjs';

export const yellowBookingPlayers=[{id:'p17',name:'Dummy player 1'},{id:'p18',name:'Dummy player 2'}];
const prefix='rallyhub:yellow-member-bookings:v2:';
const scope={tenantId:'yellow-fixture',clubId:'clare-fixture'};
const roomPattern=/^[a-f0-9-]{36}$/;
const key=room=>prefix+room;
const all=Array.from({length:19},(_,i)=>'p'+i);
const labels=Object.fromEntries(all.map((id,i)=>[id,i<17?'Rehearsal player '+(i+1):yellowBookingPlayers[i-17].name]));
function initialSessions(room,time){
 const groups=Object.entries({mon7:all,mon830:['p0'],ennistymon:['p17','p18']}).map(([id,personIds])=>(
  {...scope,rehearsalId:room,id,active:true,personIds}));
 const init=(id,title,invitationGroupId,feeMinor,offset)=>{
  const s={...scope,rehearsalId:room,id,title,labels,capacity:18,feeMinor,currency:'EUR',holdMs:180000,
    startsAt:time+offset,invitationGroupId,rows:{},outbox:[],processed:[],queueSequence:0,revision:0};
  return changeSession({...s,eligiblePersonIds:eligibleSessionPersonIds(s,groups)},{...scope,sessionId:id,expectedRevision:0,operationId:id+'-setup',now:time,
    actor:{type:'service'},type:'open_invitations'});
 };
 let first=init('mon7','St Joseph’s · Monday 7pm','mon7',700,3600000);
 for(let i=0;i<17;i++){
  const p='p'+i,ref='seed-payment-'+p, op='seed-booking-'+p;
  const common={...scope,personId:p,sessionId:first.id,now:time};
  first=changeSession(first,{...common,expectedRevision:first.revision,operationId:op,actor:{type:'member',personId:p},type:'accept'});
  first=changeSession(first,{...common,expectedRevision:first.revision,operationId:ref,actor:{type:'service'},
    type:'verified_payment',reference:ref,paymentOperationId:op,amountMinor:700,currency:'EUR'});
 }
 return {groups,sessions:[first,init('mon830','St Joseph’s · Monday 8:30pm','mon830',700,9000000),
  init('wed7','Ennistymon · Wednesday 7pm','ennistymon',0,10800000),
  init('wed8','Ennistymon · Wednesday 8pm','ennistymon',0,14400000)]};
}
function readRoom(room){
 if(!roomPattern.test(room||''))throw Error('Open the dummy player from the Yellow admin screen.');
 const raw=localStorage.getItem(key(room));
 if(!raw)throw Error('This practice booking is only available in the browser profile where it was created.');
 const item=JSON.parse(raw);
 if(item.room!==room||item.expiresAt<=Date.now()||!Array.isArray(item.sessions))throw Error('This rehearsal expired. Start a new one from the admin screen.');
 return item;
}
export function startYellowBooking(){
 if(!navigator.locks?.request)throw Error('Use Chrome or Edge for this two-tab rehearsal.');
 const room=crypto.randomUUID(), time=Date.now();
 localStorage.setItem(key(room),JSON.stringify({room,expiresAt:time+7200000,...initialSessions(room,time)}));
 return room;
}
// Uses one locked read of the existing synthetic rehearsal room. Only stable
// fixture keys are stored and only aggregate counts cross the UI boundary.
export function scanYellowWeeklyInvites(room){
 return navigator.locks.request(key(room),()=>{
  const state=readRoom(room), scopes={...scope,mode:'yellow',rehearsalId:room};
  const now=Date.now();
  const members=all.map(personId=>({...scopes,personId,accountId:'fictional:'+personId,active:true,verified:true}));
  const sessions=state.sessions.map(s=>({...s,invitationState:'scheduled',inviteAt:state.expiresAt-7200000}));
  const plans=planDueRehearsalInvitations({sessions,members,groups:state.groups},scopes,now);
  const known=new Set(state.weeklySimulatedKeys??[]);
  let added=0;
  for(const plan of plans)if(!known.has(plan.idempotencyKey)){known.add(plan.idempotencyKey);added++;}
  if(added)localStorage.setItem(key(room),JSON.stringify({...state,weeklySimulatedKeys:[...known]}));
  return {eligible:plans.length,simulated:added,duplicates:plans.length-added};
 });
}
export function yellowBookingClient(room,role,personId){
 if(!['admin','member'].includes(role)||(role==='member'&&!yellowBookingPlayers.some(p=>p.id===personId)))throw Error('Choose a dummy player.');
 const repository={purpose:'isolated-rehearsal',
  list:async()=>readRoom(room).sessions,
  listGroups:async()=>readRoom(room).groups??[],
  get:async(_,id)=>readRoom(room).sessions.find(s=>s.id===id),
  compareAndSwap:async(_,id,revision,next)=>navigator.locks.request(key(room),()=>{
   const state=readRoom(room), index=state.sessions.findIndex(s=>s.id===id);
   if(index<0||state.sessions[index].revision!==revision)return false;
   state.sessions[index]=next;localStorage.setItem(key(room),JSON.stringify(state));return true;
  })};
 const grant=(kind,id)=>({...scope,mode:'yellow',rehearsalId:room,role:kind,personId:id,accountId:'fictional:'+String(id||kind)});
 const service=createRehearsalBookingService({repository,resolveGrant:async grant=>grant});
 const account=grant(role,personId), simulator=grant('fixture_service');
 return {snapshot:()=>service.snapshot(account),subscribe(callback){
   const handler=e=>{if(e.key===key(room))callback();};
   window.addEventListener('storage',handler);return()=>window.removeEventListener('storage',handler);
  },respond:async body=>{
   if(role!=='member')throw Error('Use a dummy player link to respond.');
   if(body.type!=='pay')return service.respond(account,body);
   const item=await repository.get(account,body.id);
   const entry=item?.rows?.[personId];
   if(!entry||!eligibleSessionPersonIds(item,await repository.listGroups(account)).includes(personId)||item.revision!==body.revision||entry.status!=='payment_due')throw Error('Test payment no longer available.');
   await service.simulatePaidCheckout(simulator,{id:item.id,personId,reference:'test-'+body.operationId,
    paymentOperationId:entry.acceptOperationId,amountMinor:item.feeMinor,currency:item.currency});
   return service.snapshot(account);
  }};
}
