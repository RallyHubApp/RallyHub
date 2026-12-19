import {planDueRehearsalSessionChanges} from './memberSessionDueSweep.mjs';
import {changeRehearsalNoticeOutbox} from './memberNoticeOutboxRehearsal.mjs';
import {planDueRehearsalInvitations} from './memberWeeklyInvitationRehearsal.mjs';
import {changeSession} from './memberSessionJourney.mjs';
import {eligibleSessionPersonIds} from './memberSessionAudience.mjs';
import {createRehearsalBookingService} from './memberSessionRehearsalService.mjs';
import {changeYellowGroup,yellowGroupEditorModel} from './yellowSessionGroupEditor.mjs';

export const yellowBookingPlayers=[{id:'p17',name:'Dummy player 1'},{id:'p18',name:'Dummy player 2'},{id:'p19',name:'Dummy player 3'}];
const prefix='rallyhub:yellow-member-bookings:v5:';
const scope={tenantId:'yellow-fixture',clubId:'clare-fixture'};
const roomPattern=/^[a-f0-9-]{36}$/;
const key=room=>prefix+room;
const all=Array.from({length:20},(_,i)=>'p'+i);
const labels=Object.fromEntries(all.map((id,i)=>[id,i<17?'Rehearsal player '+(i+1):yellowBookingPlayers[i-17].name]));
function initialSessions(room,time){
 const groups=Object.entries({mon7:all.slice(0,19),mon830:['p0'],thu7:[],thu830:[],ennistymon:['p17','p18'],corofin:[],shannon:[]}).map(([id,personIds])=>(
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
  init('wed8','Ennistymon · Wednesday 8pm','ennistymon',0,14400000),
  init('thu7','St Joseph’s · Thursday 7pm','thu7',700,18000000),
  init('thu830','St Joseph’s · Thursday 8:30pm','thu830',700,23400000),
  init('corofin','Corofin · Wednesday','corofin',0,28800000),
  init('shannon','Shannon · Tuesday','shannon',0,32400000)]};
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
  const now=Date.now()+(state.clockOffsetMs??0);
  const members=all.map(personId=>({...scopes,personId,accountId:'fictional:'+personId,active:true,verified:true}));
  const sessions=state.sessions.map(s=>({...s,invitationState:'scheduled',inviteAt:state.expiresAt-7200000}));
  const plans=planDueRehearsalInvitations({sessions,members,groups:state.groups},scopes,now);
  const legacy=new Set(state.weeklySimulatedKeys??[]);
  let ledger=state.weeklyNoticeOutbox??{scope:scopes,revision:0,items:[]};
  const command=(type,idempotencyKey,details={})=>{
   const update=changeRehearsalNoticeOutbox(ledger,{type,key:idempotencyKey,scope:scopes,revision:ledger.revision,...details});
   ledger=update.state;
   return update.changed;
  };
  const save=()=>localStorage.setItem(key(room),JSON.stringify({...state,weeklyNoticeOutbox:ledger}));
  const receipts=[];
  let blocked=0;
  for(const plan of plans){
   const id=plan.idempotencyKey;
   if(legacy.has(id))continue;
   const existing=ledger.items.find(i=>i.key===id);
   if(existing?.status==='simulated_accepted')continue;
   command('queue',id);
   const deliveryRef=crypto.randomUUID();
   if(!command('claim',id,{deliveryRef})){blocked++;continue;}
   const entry=ledger.items.find(i=>i.key===id);
   receipts.push({id,attempt:entry.attempt,deliveryRef});
  }
  // Save claims before simulated acceptance. If a rehearsal is closed here,
  // the next scan cannot blindly issue a second attempt.
  if(receipts.length){
   save();
   for(const {id,attempt,deliveryRef} of receipts){
    if(!command('record_receipt',id,{attempt,deliveryRef,proof:'simulator_acceptance',receiptId:crypto.randomUUID()}))
     throw Error('A practice receipt needs review.');
   }
   save();
  }
  return {eligible:plans.length,simulated:receipts.length,duplicates:plans.length-receipts.length-blocked,blocked};
 });
}
function subscribeRoom(room,callback){
 const storage=e=>{if(e.key===key(room))callback();};
 const local=e=>{if(e.detail===room)callback();};
 window.addEventListener('storage',storage);
 window.addEventListener('rallyhub:yellow-booking-room',local);
 return ()=>{window.removeEventListener('storage',storage);window.removeEventListener('rallyhub:yellow-booking-room',local);};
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
 const service=createRehearsalBookingService({repository,resolveGrant:async grant=>grant,clock:()=>Date.now()+(readRoom(room).clockOffsetMs??0)});
 const account=grant(role,personId), simulator=grant('fixture_service');
 return {snapshot:()=>service.snapshot(account),subscribe:callback=>subscribeRoom(room,callback),
  ...(role==='admin'?{
   groups:async()=>yellowGroupEditorModel(readRoom(room),labels),
   advanceWaitlistClock:()=>navigator.locks.request(key(room),()=>{
    const state=readRoom(room), offset=(state.clockOffsetMs??0)+181000;
    const plans=planDueRehearsalSessionChanges(state,{...scope,mode:'yellow',rehearsalId:room},Date.now()+offset);
    const updates=new Map(plans.map(plan=>[plan.sessionId,plan.next]));
    localStorage.setItem(key(room),JSON.stringify({...state,clockOffsetMs:offset,sessions:state.sessions.map(s=>updates.get(s.id)??s)}));
    window.dispatchEvent(new CustomEvent('rallyhub:yellow-booking-room',{detail:room}));
    return plans.reduce((t,p)=>({expired:t.expired+p.expired,offered:t.offered+p.offered,paymentReview:t.paymentReview+p.paymentReview}),
      {expired:0,offered:0,paymentReview:0});
   }),
   changeGroup:command=>navigator.locks.request(key(room),()=>{
    const state=readRoom(room), next=changeYellowGroup(state,command,{...scope,rehearsalId:room,labels,now:Date.now()+(state.clockOffsetMs??0)});
    if(next!==state){
     localStorage.setItem(key(room),JSON.stringify(next));
     window.dispatchEvent(new CustomEvent('rallyhub:yellow-booking-room',{detail:room}));
    }
    return yellowGroupEditorModel(next,labels);
   })
  }:{}),respond:async body=>{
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

// Browser-only synthetic transport. Every role and write comes from existing
// Yellow room controls, never from a real member, backend or provider.
export function yellowNativeFixture(room){
 const state=readRoom(room);
 const id=room;
 const nativeScope={...scope,mode:'yellow',rehearsalId:id,season:'practice'};
 const scoped={tenant_id:scope.tenantId,club_id:scope.clubId};
 return {scope:nativeScope,clock:()=>Date.now(),lock:key(room),expiresAt:state.expiresAt,
  seed:()=>{const {groups,sessions}=initialSessions(room,state.expiresAt-7200000);
   return {
    accounts:{...Object.fromEntries(all.map(p=>[p,{role:'member',active:true}])),practice_admin:{role:'admin',active:true,canManageBookings:true,canRefundSession:true}},
    members:Object.fromEntries(all.map(p=>[p,{
     person:{id:p,tenant_id:scope.tenantId,linked_user_id:p,full_name:labels[p]},
     membership:{...scoped,id:'membership-'+p,person_id:p,membership_season:'practice',membership_status:'paid_active',relationship_type:'member'},
     access:{...scoped,id:'access-'+p,user_id:p,person_id:p,status:'active',permission_bundle:'member',relationship_type:'member'},
    }])),
    groups,sessions:sessions.map(s=>({...s,active:true,status:s.id==='shannon'?'scheduled':'registration_open',activityRevision:1,hostUserId:'practice_admin'})),
    policies:{shannon:{...nativeScope,sessionId:'shannon',activityRevision:1,approved:true,
     opensAt:state.expiresAt-7200000,reminderEnabled:true,remindAt:state.expiresAt-7200000+120000}},
    merchant:{...nativeScope,provider:'sumup',merchantAccountId:'practice-merchant',credentialSecretName:'SYNTHETIC_NO_SECRET'},
   };
  }};
}
