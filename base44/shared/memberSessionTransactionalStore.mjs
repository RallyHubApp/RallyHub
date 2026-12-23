import {prepareSessionGuestHandoff} from './memberSessionGuestHandoff.mjs';
import {changeVolunteerTasks,projectVolunteerTasks} from './memberSessionVolunteer.mjs';
import {prepareSessionSportingHandoff} from './memberSessionSportingHandoff.mjs';
import {addSessionComment,discussionAvailable,hostNoticeTargets,HOST_NOTICE_AUDIENCES,planHostSessionMessage} from './memberSessionCollaboration.mjs';
import {applyMemberSessionHostOperation,sessionAttendanceStatus} from './memberSessionHostOperations.mjs';
import {prepareManualSessionRefund} from './memberSessionRefundReview.mjs';
import {planMemberInvitationSchedule,planMemberSessionExpiry} from './memberSessionInvitationSchedule.mjs';
import {capacityView,changeSession} from '../../src/lib/ccc/memberSessionJourney.mjs';
import {projectSessionAudience} from '../../src/lib/ccc/memberSessionAudience.mjs';

const token=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(v);
const object=(o,k)=>Object.hasOwn(o,k)?o[k]:null;
const copy=structuredClone;
const match=(a,b)=>a.tenantId===b.tenantId&&a.clubId===b.clubId&&a.rehearsalId===b.rehearsalId&&a.season===b.season;
const scopeId=s=>JSON.stringify([s.tenantId,s.clubId,s.rehearsalId,s.season]);
const mark=s=>'r'+s.revision;
const scoped=(r,s)=>r?.tenant_id===s.tenantId&&r?.club_id===s.clubId;

export function createMemberSessionTransactionalStore(backend,{clock=Date.now,uuid=crypto.randomUUID.bind(crypto)}={}){
 function room(scope){
  if(scope?.mode&&scope.mode!=='yellow')throw Error('Not a Yellow scope.');
  if(![scope?.tenantId,scope?.clubId,scope?.rehearsalId,scope?.season].every(token))throw Error('Invalid scope.');
  return scopeId(scope);
 }
 function read(scope){
  const state=backend.read(room(scope));
  if(!state||!match(state.scope,scope))throw Error('Yellow booking storage is not initialized.');
  return state;
 }
 // Backend contract: serializable read/modify/write of ONE scope row. Callback
 // is synchronous, side-effect-free, and runs before committing the new row.
 // All staged entitlement, occurrence and checkout changes use this boundary.
 function change(scope,fx){
  return backend.transact(room(scope),state=>{
   if(!state||!match(state.scope,scope))throw Error('Yellow booking storage is not initialized.');
   const old=state.revision;
   const update=fx(state);
   if(update.write!==true)return {value:update.value};
   state.revision=old+1;
   return {next:state,value:update.value};
  });
 }
 function find(s,id){return s.sessions.find(r=>r.id===id);}
 const hostAccess=(state,accountId,session)=>{
  const a=object(state.accounts,accountId);
  return Boolean(session&&a?.active&&(a.role==='admin'||(a.role==='host'&&session.hostUserId===accountId)));
 };
 function activeMasterIds(s){
  const valid=new Set(), duplicates=new Set();
  const now=clock();
  for(const [id,g] of Object.entries(s.members)){
   const a=object(s.accounts,id), p=g?.person, m=g?.membership, grant=g?.access;
   if(!a?.active||a.role!=='member'||!p||!token(p.id)||p.tenant_id!==s.scope.tenantId||
      (p.linked_user_id!=null&&p.linked_user_id!==id)||!scoped(m,s.scope)||m.person_id!==p.id||
      m.membership_season!==s.scope.season||m.membership_status!=='paid_active'||m.relationship_type!=='member'||
      m.include_in_rallyhub===false||!scoped(grant,s.scope)||grant.status!=='active'||
      grant.user_id!==id||grant.person_id!==p.id||grant.relationship_type!=='member'||grant.permission_bundle!=='member'||
      (grant.starts_at!=null&&!(Date.parse(grant.starts_at)<=now))||
      (grant.ends_at!=null&&!(Date.parse(grant.ends_at)>now)))continue;
   if(valid.has(p.id))duplicates.add(p.id);
   valid.add(p.id);
  }
  for(const id of duplicates)valid.delete(id);
  return valid;
 }
 const source=(state,row)=>({...row,verifiedMasterPersonIds:[...activeMasterIds(state)]});
 const stored=row=>{const {verifiedMasterPersonIds,...record}=row;return record;};
 function checked(s,guard,sessionId){
  const g=object(s.members,guard.accountId);
  const a=object(s.accounts,guard.accountId);
  const row=find(s,sessionId);
  const version=mark(s);
  const now=clock();
  if(!a?.active||a.role!=='member'||!g||!scoped(g.access,s.scope)||!scoped(g.membership,s.scope)||
     g.access.user_id!==guard.accountId||g.access.person_id!==g.membership.person_id||g.access.status!=='active'||
     g.access.relationship_type!=='member'||g.access.permission_bundle!=='member'||
     (g.access.starts_at!=null&&!(Date.parse(g.access.starts_at)<=now))||
     (g.access.ends_at!=null&&!(Date.parse(g.access.ends_at)>now))||
     g.person?.tenant_id!==s.scope.tenantId||g.person.id!==g.access.person_id||
     (g.person.linked_user_id!=null&&g.person.linked_user_id!==guard.accountId)||
     g.membership.membership_season!==s.scope.season||g.membership.membership_status!=='paid_active'||
     g.membership.relationship_type!=='member'||g.membership.include_in_rallyhub===false||
     !row||row.active!==true||row.cancelled===true||row.status==='cancelled'||
     row.revision!==guard.sessionRevision||[guard.actorMark,guard.accessMark,guard.masterMark,
      guard.bundleMark??guard.snapshotMark].some(v=>v!==version))return null;
  return {personId:g.access.person_id,row:projectSessionAudience(source(s,row),s.groups)};
 }
 const no=value=>({value});
 const yes=value=>({write:true,value});
 const store={
  initialize(scope,seed){
   if(scope?.mode!=='yellow'||!seed||!Array.isArray(seed.sessions)||!Array.isArray(seed.groups)||
      seed.sessions.length>120||seed.groups.length>50||
      [...seed.sessions,...seed.groups].some(r=>!token(r.id)||!match({...r,season:scope.season},scope))||
      [seed.sessions,seed.groups].some(input=>new Set(input.map(r=>r.id)).size!==input.length))
    throw Error('Invalid isolated booking records.');
   // Initialization is service-owned, non-destructive and unique per scope.
   return backend.transact(room(scope),current=>current?no(false):{next:{
    scope:copy(scope),revision:0,accounts:copy(seed.accounts),members:copy(seed.members),sessions:copy(seed.sessions),
    groups:copy(seed.groups),merchant:copy(seed.merchant),policies:copy(seed.policies??{}),payments:{},queue:[],refundReviews:{},sportLinks:copy(seed.sportLinks??{}),sportsPlayers:copy(seed.sportsPlayers??[]),sportHandoffs:{},guestConfig:copy(seed.guestConfig??{}),guestHandoffs:{},
   },value:true});
  },
  // Composition layer supplies the platform-verified user, never request JSON.
  memberPorts(scope,authenticatedAccountId){
   return {purpose:'isolated-member-session-fixture',
    resolveActor:async()=>{
     const state=read(scope), auth=object(state.accounts,authenticatedAccountId);
     if(!auth?.active||auth.role!=='member')return null;
     return {...scope,mode:'yellow',accountId:authenticatedAccountId,role:'member',authenticated:true,mark:mark(state)};
    },
    readClubAccess:async(s,accountId)=>{
     if(!match(s,scope)||accountId!==authenticatedAccountId)throw Error('Invalid access request.');
     const state=read(s), doc=object(state.members,accountId);
     return {mark:mark(state),rows:doc?[doc.access]:[]};
    },
    readMasterMember:async(s,personId)=>{
     if(!match(s,scope))throw Error('Invalid access request.');
     const state=read(s), doc=object(state.members,authenticatedAccountId);
     return {mark:mark(state),people:doc?.person?.id===personId?[doc.person]:[],memberships:doc?.membership?.person_id===personId?[doc.membership]:[]};
    },
    readSessionBundle:async(s,{sessionId}={})=>{
     if(!match(s,scope))throw Error('Invalid access request.');
     const state=read(s);
     return {mark:mark(state),complete:true,sessions:(sessionId?state.sessions.filter(r=>r.id===sessionId):state.sessions).map(r=>source(state,r)),groups:state.groups};
    },
    compareAndSwap:async(s,guard,next)=>{
     if(!match(s,scope)||guard.accountId!==authenticatedAccountId)return false;
     return change(s,state=>{
      const found=checked(state,guard,guard.sessionId);
      if(!found||found.personId!==guard.personId||next.id!==found.row.id||next.revision!==found.row.revision+1||
         !match({...next,season:scope.season},scope))return no(false);
      state.sessions=state.sessions.map(r=>r.id===next.id?stored(next):r);
      return yes(true);
     });
    },
   };
  },
  revokeFixtureAccount(scope,accountId){
   return change(scope,s=>{
    if(!object(s.accounts,accountId)?.active)return no(false);
    s.accounts[accountId]={...s.accounts[accountId],active:false};
    return yes(true);
   });
  },
  resolveAccount:async scope=>read(scope).merchant,
  checkoutRepository:{
   purpose:'private-yellow-member-checkouts',
   async claim(scope,guard,intent){
    return change(scope,s=>{
     const allowed=checked(s,guard,intent.sessionId), row=allowed?.row;
     const booking=row?.rows&&object(row.rows,intent.personId);
     if(!allowed||allowed.personId!==intent.personId||!row?.eligiblePersonIds.includes(intent.personId)||
        booking?.status!=='payment_due'||booking.cancelRequested||booking.expiresAt<=clock()||booking.expiresAt!==intent.holdUntil||
        booking.acceptOperationId!==intent.paymentOperationId||row.feeMinor!==intent.amountMinor||row.currency!==intent.currency||
        s.merchant?.merchantAccountId!==intent.merchantAccountId)return no(null);
     const paymentKey=JSON.stringify([intent.sessionId,intent.personId,intent.paymentOperationId]);
     const existing=object(s.payments,paymentKey);
     if(existing)return no({outcome:'existing',payment:copy(existing)});
     if(Object.values(s.payments).some(p=>p.checkoutReference===intent.checkoutReference))return no(null);
     const payment={...intent,id:uuid(),status:'creating'};
     s.payments[paymentKey]=payment;
     return yes({outcome:'claimed',payment:copy(payment)});
    });
   },
   async recordProviderCheckout(scope,guard,saved,checkout){
    return change(scope,s=>{
     const key=JSON.stringify([saved.sessionId,saved.personId,saved.paymentOperationId]);
     const record=object(s.payments,key);
     if(!record||record.id!==saved.id||record.checkoutReference!==saved.checkoutReference||
        (record.providerCheckoutId&&record.providerCheckoutId!==checkout.providerCheckoutId)||
        Object.values(s.payments).some(p=>p.id!==saved.id&&p.providerCheckoutId===checkout.providerCheckoutId))return no(null);
     const current=find(s,record.sessionId), a=object(s.accounts,guard.accountId), g=object(s.members,guard.accountId);
     const booking=current&&object(current.rows,record.personId);
     // claim() increments the aggregate revision. Before exposing a newly
     // created link, recheck all current records, not the pre-claim mark.
     const version=mark(s);
     const still=checked(s,{...guard,actorMark:version,accessMark:version,masterMark:version,
      snapshotMark:version},record.sessionId);
     const canExpose=a?.active&&g?.access?.person_id===record.personId&&still?.row?.eligiblePersonIds.includes(record.personId)&&
      booking?.status==='payment_due'&&!booking.cancelRequested&&booking.acceptOperationId===record.paymentOperationId&&
      booking.expiresAt===record.holdUntil&&clock()<record.holdUntil&&s.merchant?.merchantAccountId===record.merchantAccountId;
     const next={...record,...checkout,status:'pending'};
     if(['paid','closed_unpaid'].includes(record.status))return no({saved:true,canExpose:false});
     s.payments[key]=next;
     return yes({saved:true,canExpose:canExpose===true});
    });
   },
  },
  // Server-only lookup by verified signed-in account and exact occurrence.
  // Never pick a payment or identity from caller-supplied payment references.
  memberPaymentContext(scope,accountId,sessionId){
   const state=read(scope), auth=object(state.accounts,accountId), master=object(state.members,accountId);
   if(!auth?.active||auth.role!=='member'||!master?.person?.id||!activeMasterIds(state).has(master.person.id))return null;
   const session=find(state,sessionId), row=session&&object(session.rows,master.person.id);
   if(!row||!row.acceptOperationId)return null;
   const key=JSON.stringify([sessionId,master.person.id,row.acceptOperationId]);
   const p=object(state.payments,key);
   if(!p||p.personId!==master.person.id||p.sessionId!==sessionId||!token(p.id)||
      p.merchantAccountId!==state.merchant?.merchantAccountId||
      !['creating','pending','payment_review','paid','closed_unpaid'].includes(p.status)||
      (p.status==='creating'?!token(p.checkoutReference):!token(p.providerCheckoutId)))return null;
   return {paymentRecordId:p.id,providerCheckoutId:p.providerCheckoutId??null,checkoutReference:p.checkoutReference,status:p.status,
    holdUntil:p.holdUntil,cancelRequested:row.cancelRequested===true,amountMinor:p.amountMinor,currency:p.currency};
  },
  // Recovery after an ambiguous provider POST may bind one discovered exact
  // reference, but only to the same committed owner and only after the hold
  // expired or cancellation began. No new checkout or exposed payment URL.
  recoverDiscoveredCheckout(scope,accountId,sessionId,proof){
   if(scope?.mode!=='yellow'||![accountId,sessionId,proof?.id,proof?.recordId,proof?.checkoutReference].every(token)||
      !['PAID','PENDING','FAILED','EXPIRED'].includes(proof.providerStatus))return null;
   return change(scope,s=>{
    const auth=object(s.accounts,accountId), master=object(s.members,accountId), row=find(s,sessionId);
    if(!auth?.active||auth.role!=='member'||!master?.person?.id||!activeMasterIds(s).has(master.person.id))return no(null);
    const booking=row&&object(row.rows,master.person.id);
    if(!booking||!['payment_due','payment_review'].includes(booking.status)||booking.paymentReference!=null||
       typeof booking.acceptOperationId!=='string')return no(null);
    const k=JSON.stringify([sessionId,master.person.id,booking.acceptOperationId]), p=object(s.payments,k);
    if(!p||p.id!==proof.recordId||p.status!=='creating'||p.providerCheckoutId!=null||
       p.checkoutReference!==proof.checkoutReference||p.merchantAccountId!==proof.merchantAccountId||
       p.merchantAccountId!==s.merchant?.merchantAccountId||p.amountMinor!==proof.amountMinor||
       p.currency!==proof.currency||!Number.isSafeInteger(p.holdUntil)||
       (clock()<p.holdUntil&&booking.cancelRequested!==true)||
       (proof.providerStatus==='PENDING'&&proof.validUntil!==p.holdUntil)||
       Object.values(s.payments).some(r=>r.id!==p.id&&r.providerCheckoutId===proof.id))return no(null);
    s.payments[k]={...p,status:'pending',providerStatus:proof.providerStatus,providerCheckoutId:proof.id};
    return yes({paymentRecordId:p.id,providerCheckoutId:proof.id});
   });
  },
  async loadCheckout(scope,id){
   const state=read(scope), p=Object.values(state.payments).find(row=>row.id===id);
   if(!p)return null;
   const row=find(state,p.sessionId);
   return row?{payment:p,session:projectSessionAudience(source(state,row),state.groups),storageMark:mark(state)}:null;
  },
  async commitSettlement(scope,saved,next,reference){
   return change(scope,s=>{
    if(mark(s)!==saved.storageMark)return no(false);
    const key=JSON.stringify([saved.payment.sessionId,saved.payment.personId,saved.payment.paymentOperationId]);
    const p=object(s.payments,key), row=find(s,next.id);
    if(!row||!p||p.id!==saved.payment.id||!['pending','payment_review'].includes(p.status)||p.merchantAccountId!==s.merchant?.merchantAccountId||
       row.revision+1!==next.revision||!match({...next,season:scope.season},scope)||
       Object.values(s.payments).some(record=>record.providerTransactionId===reference))return no(false);
    s.sessions=s.sessions.map(r=>r.id===next.id?stored(next):r);
    s.payments[key]={...p,status:'paid',providerTransactionId:reference};
    return yes(true);
   });
  },
  async commitUnpaidSettlement(scope,saved,next){
   return change(scope,s=>{
    if(mark(s)!==saved.storageMark)return no(false);
    const key=JSON.stringify([saved.payment.sessionId,saved.payment.personId,saved.payment.paymentOperationId]);
    const p=object(s.payments,key), row=find(s,next.id), before=row&&object(row.rows,saved.payment.personId);
    const after=object(next.rows,saved.payment.personId);
    if(!p||!row||p.id!==saved.payment.id||p.providerCheckoutId!==saved.payment.providerCheckoutId||
       p.merchantAccountId!==s.merchant?.merchantAccountId||!['pending','payment_review'].includes(p.status)||
       p.providerTransactionId!=null||p.holdUntil>clock()||
       !before||!['payment_due','payment_review'].includes(before.status)||before.paymentReference!=null||
       before.acceptOperationId!==p.paymentOperationId||after?.paymentReference!=null||
       !['expired','cancelled'].includes(after?.status)||row.revision+1!==next.revision||
       !match({...next,season:scope.season},scope))return no(false);
    s.sessions=s.sessions.map(r=>r.id===next.id?stored(next):r);
    const {checkoutUrl,...record}=p;
    s.payments[key]={...record,status:'closed_unpaid',closedAt:clock()};
    return yes(true);
   });
  },
  nextDueAt(scope){
   const state=read(scope),now=clock(),deadlines=[];
   for(const session of state.sessions){
    if(session.active!==true||session.cancelled||!['scheduled','registration_open','registration_closed','in_progress'].includes(session.status))continue;
    for(const row of Object.values(session.rows)){
     // Provider-backed payment holds are retained for authoritative recovery;
     // the actor only schedules their transition to visible review.
     if(['scheduled','registration_open'].includes(session.status)&&['offered','payment_due'].includes(row.status)&&Number.isSafeInteger(row.expiresAt))deadlines.push(Math.max(now+1000,row.expiresAt));
     if(['payment_due','payment_review'].includes(row.status)&&((row.status==='payment_review'&&row.cancelRequested===true)||(Number.isSafeInteger(row.expiresAt)&&row.expiresAt<=now))&&row.paymentReference==null&&
        !object(state.payments,JSON.stringify([session.id,row.personId,row.acceptOperationId])))deadlines.push(now+1000);
    }
    const policy=object(state.policies,session.id);
    if(policy?.approved===true&&policy.activityRevision===session.activityRevision&&policy.sessionId===session.id&&
       policy.tenantId===scope.tenantId&&policy.clubId===scope.clubId&&policy.rehearsalId===scope.rehearsalId&&session.startsAt>now){
      const authorised=projectSessionAudience(source(state,session),state.groups);
      if(authorised.eligiblePersonIds.length&&Number.isSafeInteger(policy.opensAt)&&policy.opensAt>now&&policy.opensAt<session.startsAt)deadlines.push(policy.opensAt);
      if(policy.reminderEnabled===true&&Number.isSafeInteger(policy.remindAt)&&policy.remindAt>now&&policy.remindAt<session.startsAt&&
        !session.processed.includes(JSON.stringify(['native-session',session.id,'reminder'])))deadlines.push(policy.remindAt);
      if(planMemberInvitationSchedule({session:source(state,session),groups:state.groups,policy,scope,now}))deadlines.push(now+1000);
    }
   }
   return deadlines.length?Math.min(...deadlines):null;
  },
  runDueInvitations(scope){
   if(scope?.mode!=='yellow')throw Error('A private service scheduler is required.');
   return change(scope,s=>{
    const now=clock();
    let updated=0, invitations=0, reminders=0;
    s.sessions=s.sessions.map(session=>{
     const policy=object(s.policies,session.id);
     const args={session:source(s,session),groups:s.groups,policy,scope,now};
     // If the member never obtained a durable checkout claim, provider
     // creation was never authorized. Release under the same CAS boundary.
     // An existing creating claim is ambiguous: never treat it as unpaid.
     const unclaimed=Object.values(session.rows).find(r=>['payment_due','payment_review'].includes(r.status)&&
      r.paymentReference==null&&token(r.personId)&&typeof r.acceptOperationId==='string'&&r.acceptOperationId.length>0&&
      (r.status==='payment_review'&&r.cancelRequested===true||Number.isSafeInteger(r.expiresAt)&&r.expiresAt<=now)&&
      !object(s.payments,JSON.stringify([session.id,r.personId,r.acceptOperationId])));
     const canRelease=unclaimed&&session.active===true&&!session.cancelled&&
       ['scheduled','registration_open','registration_closed','in_progress'].includes(session.status)&&now>=session.updatedAt;
     const next=canRelease?changeSession(projectSessionAudience(args.session,s.groups),{
      ...scope,sessionId:session.id,personId:unclaimed.personId,now,
      expectedRevision:session.revision,operationId:JSON.stringify(['unclaimed-checkout-expiry',session.id,unclaimed.personId,unclaimed.acceptOperationId]),
      type:'reconcile_unpaid',actor:{type:'service'},paymentOperationId:unclaimed.acceptOperationId,
     }):planMemberSessionExpiry(args)??planMemberInvitationSchedule(args);
     if(!next)return session;
     // Both open and remind each produce one domain revision. Don't fold
     // two stages into a single CAS or reuse the same reminder twice.
     updated++;
     for(const notice of next.outbox.slice(session.outbox.length)){
      if(notice.kind==='weekly_invitation')invitations++;
      if(notice.kind==='unanswered_reminder')reminders++;
     }
     return stored(next);
    });
    const counts={updated,invitations,reminders};
    return updated?yes(counts):no(counts);
   });
  },
  queueHostMessage(scope,accountId,input){
   if(scope?.mode!=='yellow'||![accountId,input?.sessionId].every(token))return {status:'not_available'};
   return change(scope,s=>{
    const row=find(s,input.sessionId);
    if(!hostAccess(s,accountId,row))return no({status:'not_available'});
    const scoped=projectSessionAudience(source(s,row),s.groups);
    const {next,...output}=planHostSessionMessage(scoped,input,{accountId,now:clock()});
    if(!next)return no(output);
    s.sessions=s.sessions.map(r=>r.id===row.id?stored(next):r);
    return yes(output);
   });
  },
  discussion(scope,accountId,input){
   if(scope?.mode!=='yellow'||![accountId,input?.sessionId].every(token))return {status:'not_available'};
   return change(scope,s=>{
    const row=find(s,input.sessionId), author=object(s.accounts,accountId), master=object(s.members,accountId);
    if(!row||!author?.active)return no({status:'not_available'});
    const host=hostAccess(s,accountId,row);
    const scoped=projectSessionAudience(source(s,row),s.groups);
    if(!host&&!discussionAvailable(scoped,master?.person?.id))return no({status:'not_available'});
    if(input.type==='read')return no({status:'ok',comments:(row.comments??[]).map((c,i)=>({
     id:i+1,displayName:c.displayName,text:c.text,at:c.at,
    }))});
    if(input.type!=='post')return no({status:'not_available'});
    const {next,...output}=addSessionComment(row,input,{accountId,displayName:host?(author.displayName??'Session host'):master.person.full_name,
     now:clock()});
    if(!next)return no(output);
    s.sessions=s.sessions.map(r=>r.id===row.id?next:r);
    return yes(output);
   });
  },
  volunteerTasks(scope,accountId,input){
   if(scope?.mode!=='yellow'||![accountId,input?.sessionId].every(token))return {status:'not_available'};
   return change(scope,s=>{
    const row=find(s,input.sessionId), author=object(s.accounts,accountId), master=object(s.members,accountId);
    if(!row||!author?.active)return no({status:'not_available'});
    const host=hostAccess(s,accountId,row);
    const projected=projectSessionAudience(source(s,row),s.groups);
    const personId=master?.person?.id;
    if(!host&&!discussionAvailable(projected,personId))return no({status:'not_available'});
    if(input.type==='read'){
     const names=host?new Map(Object.values(s.members).map(m=>[m.person.id,m.person.full_name])):new Map();
     return no({status:'ok',revision:row.revision,tasks:projectVolunteerTasks(row,{host,personId,names})});
    }
    const {next,...output}=changeVolunteerTasks(row,input,{host,personId,accountId,now:clock(),rehearsalId:scope.rehearsalId});
    if(!next)return no(output);
    s.sessions=s.sessions.map(r=>r.id===row.id?next:r);
    return yes(output);
   });
  },
  // Private server-to-server native competition import source. No staging
  // record, no browser-supplied candidate IDs and no contact details.
  sportingImportSourceForTarget(scope,accountId,input){
   if(scope?.mode!=='yellow'||![accountId,input?.targetId].every(token)||
      !['kotc','interclub','tournival'].includes(input.format))return {status:'not_available'};
   const state=read(scope);
   const matches=state.sessions.filter(row=>{
    if(!hostAccess(state,accountId,row))return false;
    const link=object(state.sportLinks,row.id);
    return link?.approved===true&&link.target_id===input.targetId&&link.format===input.format&&
     (input.format!=='interclub'||link.side===input.side);
   });
   if(matches.length!==1)return {status:matches.length?'choose_exact_occurrence':'not_available'};
   const row=matches[0];
   const response=store.sportingImportSource(scope,accountId,{...input,occurrenceId:row.id,selection:'confirmed'});
   return response.status==='ready'?{...response,title:String(row.title||'Club session').slice(0,100),startsAt:row.startsAt}:response;
  },
  sportingImportSource(scope,accountId,input){
   if(scope?.mode!=='yellow'||![accountId,input?.occurrenceId,input?.targetId].every(token)||
      !['kotc','interclub','tournival'].includes(input.format)||input.selection!=='confirmed')return {status:'not_available'};
   const s=read(scope), row=find(s,input.occurrenceId);
   if(!hostAccess(s,accountId,row))return {status:'not_available'};
   const link=object(s.sportLinks,row.id);
   if(link?.target_id!==input.targetId||link?.format!==input.format||
      (input.format==='interclub'&&link.side!==input.side))return {status:'not_available'};
   const scoped=projectSessionAudience(source(s,row),s.groups);
   const names=new Map(Object.values(s.members).map(m=>[m.person.id,m.person.full_name]));
   const result=prepareSessionSportingHandoff({session:scoped,scope,link,players:s.sportsPlayers,names,
    eligiblePersonIds:scoped.eligiblePersonIds,selection:'confirmed',directImport:true});
   return result.handoff?{status:'ready',handoff:result.handoff}:{status:result.status};
  },
  sportingRoster(scope,accountId,input){
   if(scope?.mode!=='yellow'||![accountId,input?.sessionId].every(token))return {status:'not_available'};
   return change(scope,s=>{
    const row=find(s,input.sessionId);
    if(!hostAccess(s,accountId,row))return no({status:'not_available'});
    const scoped=projectSessionAudience(source(s,row),s.groups);
    const names=new Map(Object.values(s.members).map(m=>[m.person.id,m.person.full_name]));
    const {handoff,...preview}=prepareSessionSportingHandoff({session:scoped,scope,link:object(s.sportLinks,row.id),
     players:s.sportsPlayers,names,eligiblePersonIds:scoped.eligiblePersonIds});
    if(input.type==='read'||!handoff)return no(preview);
    if(input.type!=='stage'||row.revision!==input.revision)return no({status:'conflict'});
    const key=JSON.stringify([handoff.occurrenceId,handoff.targetId,handoff.revision]);
    if(object(s.sportHandoffs,key))return no({status:'already_staged',preview:preview.preview});
    s.sportHandoffs[key]={...handoff,preparedBy:accountId,preparedAt:clock()};
    return yes({status:'staged',preview:preview.preview});
   });
  },
  guestHandoff(scope,accountId,input){
   if(scope?.mode!=='yellow'||![accountId,input?.sessionId].every(token))return {status:'not_available'};
   return change(scope,s=>{
    const row=find(s,input.sessionId), auth=object(s.accounts,accountId);
    if(!hostAccess(s,accountId,row)||auth.canManageGuests!==true)return no({status:'not_available'});
    const config=object(s.guestConfig,row.id);
    if(!config?.policy||!Array.isArray(config.requests))return no({status:'not_available'});
    const now=clock();
    const available=config.requests.map(request=>{
     const {handoff,status}=prepareSessionGuestHandoff({scope,session:row,policy:config.policy,link:config.link,request,now});
     return {request,preview:{id:request.id,name:String(request.full_name??'Guest').trim().slice(0,100),status},handoff};
    }).filter(e=>e.preview.status!=='request_not_eligible');
    if(input.type==='read')return no({status:'ok',revision:row.revision,rows:available.map(e=>e.preview)});
    if(input.type!=='stage'||row.revision!==input.revision)return no({status:'conflict'});
    const entry=available.find(e=>e.request.id===input.guestRequestId);
    if(!entry||!entry.handoff)return no({status:entry?.preview.status??'not_available'});
    const key=JSON.stringify([row.id,entry.request.id]);
    if(object(s.guestHandoffs,key))return no({status:'already_staged'});
    s.guestHandoffs[key]={...entry.handoff,preparedAt:now,preparedBy:accountId};
    return yes({status:'staged'});
   });
  },
  hostCancelBooking(scope,accountId,input){
   if(scope?.mode!=='yellow'||![accountId,input?.sessionId,input?.personId,input?.operationId].every(token)||
      input.confirmAtMemberRequest!==true||typeof input.reason!=='string')return {status:'not_available'};
   const reason=input.reason.trim().replace(/[\x00-\x1F\x7F]/g,'').slice(0,200);
   if(reason.length<5)return {status:'not_available'};
   return change(scope,s=>{
    const row=find(s,input.sessionId), auth=object(s.accounts,accountId);
    if(!hostAccess(s,accountId,row)||auth.canManageBookings!==true||!row.active||row.cancelled)return no({status:'not_available'});
    const operationId=JSON.stringify(['host-cancel',accountId,input.operationId]);
    if(row.processed.includes(operationId))return no({status:'already_saved'});
    if(input.revision!==row.revision)return no({status:'conflict'});
    const booking=object(row.rows,input.personId);
    if(!booking||!['confirmed','payment_due','payment_review'].includes(booking.status)||booking.cancelRequested)
     return no({status:'not_available'});
    const projected=projectSessionAudience(source(s,row),s.groups);
    const next=changeSession(projected,{...scope,sessionId:row.id,personId:input.personId,now:clock(),
     type:'cancel',operationId,expectedRevision:row.revision,actor:{type:'authorised_host',accountId,reason}});
    s.sessions=s.sessions.map(r=>r.id===row.id?stored(next):r);
    return yes({status:next.rows[input.personId].cancelRequested?'payment_review':'cancelled'});
   });
  },
  overrideBooking(scope,accountId,{sessionId,personId,revision,operationId,decision,reason}){
   if(scope?.mode!=='yellow'||![accountId,sessionId,personId,operationId].every(token)||typeof reason!=='string')return {status:'not_available'};
   reason=reason.trim().replace(/[\x00-\x1F\x7F]/g,'').slice(0,200);
   if(reason.length<5)return {status:'not_available'};
   return change(scope,s=>{
    const row=find(s,sessionId), auth=object(s.accounts,accountId);
    if(!hostAccess(s,accountId,row)||!row.active||row.cancelled)return no({status:'not_available'});
    if(auth.role!=='admin'&&!(auth.role==='host'&&decision==='book_without_payment'&&auth.canWaiveSessionPayment===true))return no({status:'not_available'});
    if(!activeMasterIds(s).has(personId))return no({status:'not_available'});
    const op=JSON.stringify(['operator-booking',accountId,operationId]);
    if(row.processed.includes(op))return no({status:'already_saved'});
    if(row.revision!==revision)return no({status:'conflict'});
    try{
     const prepared={...row,oneOffPersonIds:[...new Set([...(row.oneOffPersonIds??[]),personId])]};
     const next=changeSession(projectSessionAudience(source(s,prepared),s.groups),{...scope,sessionId,personId,expectedRevision:revision,
      operationId:op,now:clock(),type:'operator_override',decision,actor:{type:'authorised_operator',accountId,reason}});
     s.sessions=s.sessions.map(r=>r.id===row.id?stored(next):r);
     return yes({status:'saved'});
    }catch(error){return no({status:{'Resolve payment first':'payment_review_required','No place available':'session_full'}[error.message]??'not_available'});}
   });
  },
  async claimCentreIntent(scope,intent){
   return change(scope,s=>{
    const row=find(s,intent.sourceId);
    if(!row||row.revision!==intent.sourceRevision||!row.outbox.some(n=>n.key===intent.sourceNoticeKey))return no({status:'review_required'});
    const notice=row.outbox.find(n=>n.key===intent.sourceNoticeKey);
    if(notice.kind==='host_capacity_waitlist_offer'&&
       (intent.recipientUserId!==row.hostUserId||!hostAccess(s,row.hostUserId,row)||
        intent.purpose!=='member_session_host_capacity_offer'))return no({status:'review_required'});
    if(notice.kind.startsWith('host_targeted_')){
     const projected=projectSessionAudience(source(s,row),s.groups);
     const recipient=Object.entries(s.members).find(([,m])=>m.person.id===notice.personId);
     if(!hostAccess(s,notice.authoredBy,row)||row.startsAt<=clock()||recipient?.[0]!==intent.recipientUserId||
        !hostNoticeTargets(projected,notice.audience,[notice.personId],clock()).includes(notice.personId))
      return no({status:'review_required'});
    }
    if(s.queue.some(q=>q.sourceNoticeKey===intent.sourceNoticeKey))return no({status:'already_queued'});
    s.queue.push({...copy(intent),status:'queued'});
    return yes({status:'queued'});
   });
  },
  // Both the host roster and the command independently use the canonical
  // original transaction, never a value supplied by the browser.
  refundState(s,row,accountId,personId){
   const author=object(s.accounts,accountId);
   if(!hostAccess(s,accountId,row)||author.canRefundSession!==true)return {eligible:false,reason:'refund_permission_required'};
   const booking=object(row.rows,personId);
   const matches=Object.values(s.payments).filter(p=>p.sessionId===row.id&&p.personId===personId&&
    p.status==='paid'&&p.providerTransactionId&&p.providerTransactionId===booking?.paymentReference);
   const p=matches.length===1?matches[0]:null;
   return prepareManualSessionRefund({session:row,personId,
    grant:{...s.scope,sessionId:row.id,authenticated:true,active:true,canRefundSession:true},
    verifiedPayment:p?{...p,reference:p.providerTransactionId,verified:true}:null});
  },
  queueRefundReview(scope,accountId,{sessionId,personId,revision}){
   if(scope?.mode!=='yellow'||![accountId,sessionId,personId].every(token)||!Number.isSafeInteger(revision))return {status:'not_available'};
   return change(scope,s=>{
    const author=object(s.accounts,accountId), row=find(s,sessionId);
    if(!row||!author?.active||author.canRefundSession!==true||
       !(author.role==='admin'||(author.role==='host'&&row.hostUserId===accountId)))return no({status:'not_available'});
    if(row.revision!==revision)return no({status:'conflict'});
    const review=store.refundState(s,row,accountId,personId);
    if(!review.eligible)return no({status:review.reason});
    const key=review.request.idempotencyKey;
    if(object(s.refundReviews,key))return no({status:'already_queued'});
    s.refundReviews[key]={...review.request,requestedBy:accountId,requestedAt:clock(),status:'manual_review'};
    return yes({status:'queued'});
   });
  },
  sandboxRefundContext(scope,accountId,{sessionId,personId}){
   if(scope?.mode!=='yellow'||![accountId,sessionId,personId].every(token))return null;
   const state=read(scope),row=find(state,sessionId);
   if(!row)return null;
   const review=store.refundState(state,row,accountId,personId);
   if(!review.eligible)return null;
   const saved=object(state.refundReviews,review.request.idempotencyKey);
   const p=Object.values(state.payments).find(x=>x.id===review.request.paymentRecordId);
   if(!saved||!p||p.merchantAccountId!==state.merchant?.merchantAccountId)return null;
   return {sessionId,personId,paymentRecordId:p.id,providerCheckoutId:p.providerCheckoutId,checkoutReference:p.checkoutReference,
    transactionId:p.providerTransactionId,merchantAccountId:p.merchantAccountId,amountMinor:p.amountMinor,currency:p.currency,
    refundStatus:saved.status,transactionCode:saved.transactionCode??null,revision:row.revision};
  },
  claimSandboxRefund(scope,accountId,input){
   if(scope?.mode!=='yellow'||![accountId,input?.sessionId,input?.personId,input?.paymentRecordId,input?.transactionCode].every(token)||
      input.confirmed!==true||!Number.isSafeInteger(input.revision)||typeof input.reason!=='string')return {status:'not_available'};
   const reason=input.reason.trim().replace(/[\x00-\x1F\x7F]/g,'').slice(0,200);
   if(reason.length<5)return {status:'not_available'};
   return change(scope,s=>{
    const row=find(s,input.sessionId);
    if(!row||row.revision!==input.revision)return no({status:'conflict'});
    const review=store.refundState(s,row,accountId,input.personId);
    if(!review.eligible||review.request.paymentRecordId!==input.paymentRecordId)return no({status:'not_available'});
    const key=review.request.idempotencyKey, existing=object(s.refundReviews,key);
    if(existing?.status!=='manual_review')return no({status:existing?.status==='refunded'?'already_refunded':'review_required'});
    const p=Object.values(s.payments).find(p=>p.id===input.paymentRecordId);
    if(!p||p.merchantAccountId!=='MG0WZQRY'||p.amountMinor!==550||p.currency!=='EUR')return no({status:'not_available'});
    s.refundReviews[key]={...existing,status:'sending',approvedBy:accountId,approvedAt:clock(),reason,transactionCode:input.transactionCode};
    return yes({status:'claimed'});
   });
  },
  commitSandboxRefund(scope,accountId,{sessionId,personId,proof}){
   if(scope?.mode!=='yellow'||![accountId,sessionId,personId,proof?.paymentRecordId,proof?.transactionId,proof?.transactionCode].every(token)||
     !Number.isSafeInteger(proof.refundEventId)||proof.refundEventId<=0||proof.merchantAccountId!=='MG0WZQRY'||proof.amountMinor!==550||proof.currency!=='EUR')return {status:'review_required'};
   return change(scope,s=>{
    const row=find(s,sessionId);if(!row)return no({status:'review_required'});
    const review=store.refundState(s,row,accountId,personId);
    if(!review.eligible||review.request.paymentRecordId!==proof.paymentRecordId)return no({status:'review_required'});
    const key=review.request.idempotencyKey,saved=object(s.refundReviews,key);
    if(saved?.status==='refunded')return no({status:saved.refundEventId===proof.refundEventId?'already_refunded':'review_required'});
    const pkey=Object.keys(s.payments).find(k=>s.payments[k].id===proof.paymentRecordId),p=pkey&&s.payments[pkey];
    if(!p||saved?.status!=='sending'||saved.transactionCode!==proof.transactionCode||p.providerTransactionId!==proof.transactionId||
       p.merchantAccountId!==proof.merchantAccountId||p.amountMinor!==proof.amountMinor||p.currency!==proof.currency||
       Object.values(s.refundReviews).some(r=>r.status==='refunded'&&r.refundEventId===proof.refundEventId))return no({status:'review_required'});
    const receipt={amountMinor:p.amountMinor,currency:p.currency,recordedAt:clock(),refundEventId:proof.refundEventId};
    s.refundReviews[key]={...saved,status:'refunded',refundEventId:proof.refundEventId,verifiedAt:receipt.recordedAt};
    s.payments[pkey]={...p,refundReceipt:receipt};
    const booking=object(row.rows,personId);
    const notice={key:JSON.stringify([row.id,personId,'refund_confirmed',proof.refundEventId]),kind:'refund_confirmed',personId,sessionId:row.id,sessionRevision:row.revision+1};
    const next={...row,revision:row.revision+1,outbox:[...row.outbox,notice],rows:{...row.rows,[personId]:{...booking,refundEventId:proof.refundEventId,refundReceipt:{amountMinor:receipt.amountMinor,currency:receipt.currency,recordedAt:receipt.recordedAt}}}};
    s.sessions=s.sessions.map(r=>r.id===row.id?next:r);
    return yes({status:'refunded',receipt:{amountMinor:receipt.amountMinor,currency:receipt.currency,recordedAt:receipt.recordedAt}});
   });
  },
  changeCapacity(scope,accountId,input){
   if(scope?.mode!=='yellow'||![accountId,input?.sessionId,input?.operationId].every(token)||
      !Number.isSafeInteger(input.capacity)||input.capacity<1||input.capacity>500||
      !Number.isSafeInteger(input.revision)||typeof input.reason!=='string')return {status:'not_available'};
   const reason=input.reason.trim().replace(/[\x00-\x1F\x7F]/g,'').slice(0,200);
   if(reason.length<5)return {status:'not_available'};
   return change(scope,s=>{
    const row=find(s,input.sessionId), auth=object(s.accounts,accountId);
    if(!hostAccess(s,accountId,row)||!(auth.role==='admin'||auth.canManageBookings===true)||
       row.active!==true||row.cancelled===true||!['scheduled','registration_open','registration_closed','in_progress'].includes(row.status))return no({status:'not_available'});
    const operationId=JSON.stringify(['capacity',accountId,input.operationId]);
    if(row.processed.includes(operationId))return no({status:'already_saved',capacity:row.capacity,revision:row.revision});
    if(row.revision!==input.revision)return no({status:'conflict'});
    try{
     const next=changeSession(projectSessionAudience(source(s,row),s.groups),{...scope,sessionId:row.id,
      type:'change_capacity',capacity:input.capacity,operationId,expectedRevision:row.revision,now:clock(),
      actor:{type:'authorised_host',accountId,reason}});
     if(next.capacity===row.capacity)return no({status:'unchanged',capacity:row.capacity,revision:row.revision});
     s.sessions=s.sessions.map(r=>r.id===row.id?stored(next):r);
     return yes({status:'saved',capacity:next.capacity,revision:next.revision});
    }catch(error){return no({status:error.message==='Capacity below commitments'?'below_commitments':'not_available'});}
   });
  },
  changeHostRoster(scope,accountId,input){
   if(scope?.mode!=='yellow'||![accountId,input?.sessionId].every(token))return {status:'not_available'};
   return change(scope,s=>{
    const row=find(s,input.sessionId);
    if(!hostAccess(s,accountId,row))return no({status:'not_available'});
    const {next,...outcome}=applyMemberSessionHostOperation(row,input,{
     scope,accountId,activeMasterIds:activeMasterIds(s),now:clock(),
    });
    if(!next)return no(outcome);
    s.sessions=s.sessions.map(r=>r.id===row.id?next:r);
    return yes(outcome);
   });
  },
  async readAssignedHost(scope,accountId,id){
   const s=read(scope), row=find(s,id);
   if(!hostAccess(s,accountId,row))return null;
   const rows=Object.values(row.rows).map(r=>{
    const reviewed=r.status==='cancelled'?store.refundState(s,row,accountId,r.personId):null;
    const refundState=r.status!=='cancelled'?null:r.refundDisposition==='not_refundable_within_24h'?'within_24h':
     reviewed?.eligible?(({manual_review:'queued',sending:'refund_review',refunded:'refunded'})[object(s.refundReviews,reviewed.request.idempotencyKey)?.status]||'can_request'):null;
    return {
     status:r.status,displayName:Object.values(s.members).find(m=>m.person.id===r.personId)?.person?.full_name??'Name unavailable',
     personId:r.personId,cancelRequested:r.cancelRequested===true,attendanceStatus:sessionAttendanceStatus(row,r.personId),paid:r.status==='confirmed'&&row.feeMinor>0&&typeof r.paymentReference==='string',
     refundState,refundReceipt:r.refundReceipt??null,paymentWaived:r.status==='confirmed'&&r.paymentWaived===true,
    };
   }).sort((a,b)=>a.displayName.localeCompare(b.displayName,'en-IE',{sensitivity:'base'})||a.personId.localeCompare(b.personId));
   const existing=new Set(rows.map(r=>r.personId)), eligible=activeMasterIds(s);
   const inviteCandidates=Object.values(s.members).filter(m=>eligible.has(m.person.id)&&!existing.has(m.person.id))
    .map(m=>({personId:m.person.id,displayName:m.person.full_name||'Name unavailable'}))
    .sort((a,b)=>a.displayName.localeCompare(b.displayName,'en-IE',{sensitivity:'base'})||a.personId.localeCompare(b.personId));
   const now=clock();
   const paymentRows=Object.values(s.payments).filter(p=>p.sessionId===row.id);
   const report={
    confirmed:rows.filter(r=>r.status==='confirmed').length,
    present:rows.filter(r=>r.status==='confirmed'&&r.attendanceStatus==='present').length,
    noShow:rows.filter(r=>r.status==='confirmed'&&r.attendanceStatus==='no_show').length,
    paymentPending:rows.filter(r=>r.status==='payment_due').length,
    paymentReview:rows.filter(r=>r.status==='payment_review').length,
    verifiedPayments:paymentRows.filter(p=>p.status==='paid').length,
    paidCancellations:rows.filter(r=>r.status==='cancelled'&&['host_review','not_refundable_within_24h'].includes(
      object(row.rows,r.personId)?.refundDisposition)).length,
   };
   const projected=projectSessionAudience(source(s,row),s.groups);
   const messageAudiences=Object.fromEntries(HOST_NOTICE_AUDIENCES.map(key=>[key,hostNoticeTargets(projected,key,[],now).length]));
   const operator=object(s.accounts,accountId);
   return {id:row.id,revision:row.revision,...capacityView(row,now),rows,report,
    canChangeCapacity:(operator.role==='admin'||operator.canManageBookings===true)&&row.active===true&&!row.cancelled&&['scheduled','registration_open','registration_closed','in_progress'].includes(row.status),
    canOverrideBooking:operator.role==='admin',canWaivePayment:operator.role==='admin'||operator.canWaiveSessionPayment===true,inviteCandidates,messageAudiences,
    guestHandoffAvailable:object(s.accounts,accountId)?.canManageGuests===true&&!!object(s.guestConfig,row.id),
    canCancelAtMemberRequest:object(s.accounts,accountId)?.canManageBookings===true&&row.active&&!row.cancelled,discussionAvailable:true,volunteerAvailable:true,
    sportRosterAvailable:object(s.sportLinks,row.id)?.approved===true,canQueueMessage:row.active&&!row.cancelled&&now<row.startsAt,
    canInvite:row.active===true&&!row.cancelled&&['scheduled','registration_open'].includes(row.status)&&row.startsAt>now,
    canMarkAttendance:row.active===true&&!row.cancelled&&now>=row.startsAt-30*60000,canMarkNoShow:now>=row.startsAt};
  },
 };
 return store;
}