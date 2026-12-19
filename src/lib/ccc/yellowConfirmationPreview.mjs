import {createMemberSessionCentreHandoff} from '../../../base44/shared/memberSessionCentreHandoff.mjs';

const purpose='member_session_confirmation';
const status={paid:'Booked & paid',waived:'Booked · payment waived',not_required:'Booked · no payment needed'};
export function previewConfirmation(fields){
 if(!Object.hasOwn(status,fields?.payment_status)||typeof fields.session_title!=='string')return null;
 const paid=fields.payment_status==='paid';
 if(paid&&(!Number.isSafeInteger(fields.payment_amount_minor)||fields.payment_amount_minor<=0||
    !['EUR','GBP'].includes(fields.payment_currency)||!Number.isFinite(Date.parse(fields.payment_recorded_at))))return null;
 const payment=paid?{
  amount:new Intl.NumberFormat('en-IE',{style:'currency',currency:fields.payment_currency}).format(fields.payment_amount_minor/100),
  recordedAt:fields.payment_recorded_at,
 }:null;
 return {heading:status[fields.payment_status],title:fields.session_title,payment};
}

const own=(o,k)=>Object.hasOwn(o,k)?o[k]:null;
const recoverNotice=(session,item)=>session?.outbox?.find(n=>n.key===item.sourceNoticeKey&&n.kind==='booking_confirmation'&&n.personId===item.recipientUserId);
function eligible(ledger,accountId,scope){
 const member=own(ledger.members,accountId);
 return own(ledger.accounts,accountId)?.active===true&&member?.person?.id===accountId&&
  member.access?.user_id===accountId&&member.access?.person_id===accountId&&
  member.access?.tenant_id===scope.tenantId&&member.access?.club_id===scope.clubId&&member.access?.status==='active'&&
  member.membership?.membership_status==='paid_active'&&member.membership?.person_id===accountId&&
  member.membership?.tenant_id===scope.tenantId&&member.membership?.club_id===scope.clubId;
}
function current(ledger,session,notice,scope){
 const row=notice&&own(session?.rows??{},notice.personId);
 if(row?.status!=='confirmed'||session.active!==true||session.cancelled||
    session.tenantId!==scope.tenantId||session.clubId!==scope.clubId||session.rehearsalId!==scope.rehearsalId||
    !eligible(ledger,notice.personId,scope))return false;
 if(session.feeMinor===0||row.paymentWaived===true)return notice.key===JSON.stringify([session.id,notice.personId,notice.kind,row.acceptOperationId]);
 const p=Object.values(ledger.payments).find(p=>p.personId===notice.personId&&p.sessionId===session.id&&
   p.status==='paid'&&p.providerTransactionId===row.paymentReference&&p.amountMinor===row.paymentReceipt?.amountMinor&&p.currency===row.paymentReceipt?.currency);
 return !!p&&notice.key===JSON.stringify([session.id,notice.personId,notice.kind,p.providerTransactionId]);
}

// Synthetic role and storage are injected by the locked existing browser room.
// Nothing here connects to a notification service or uses a real brand/recipient.
export function createYellowConfirmationPreview({scope,clock,read,save,claimQueue,practiceIds}){
 const fixtureIds=new Set(practiceIds);
 const scoped={tenant_id:scope.tenantId,club_id:scope.clubId};
 const handoff=createMemberSessionCentreHandoff({clock,claimQueue,
  resolveMember:async(_scope,personId)=>eligible(read(),personId,scope)&&fixtureIds.has(personId)?
   {...scoped,person_id:personId,user_id:personId,active:true,verified:true}:null,
  resolveHost:async()=>null,
  findApprovedTemplates:async(_scope,p)=>p===purpose?[{...scoped,module:'MemberSessions',purpose,
   title:'Practice only',id:'practice-template',brand_kit_id:'practice-brand',status:'approved',owner_scope:'tenant',
   approved_at:'fixture',approved_by_user_id:'practice_admin'}]:[],
  confirmApprovedBrand:async(_scope,id)=>id==='practice-brand',
 });
 async function prepare(){
  const ledger=read();
  for(const s of ledger.sessions)for(const n of s.outbox){
   if(n.kind!=='booking_confirmation'||!fixtureIds.has(n.personId)||!current(ledger,s,n,scope))continue;
   if(ledger.queue.some(q=>q.sourceNoticeKey===n.key))continue;
   await handoff(scope,s,n);
  }
 }
 function view(accountId,host){
  const ledger=read();
  if(host?own(ledger.accounts,accountId)?.role!=='admin':!eligible(ledger,accountId,scope))return [];
  return ledger.queue.filter(q=>q.purpose===purpose&&fixtureIds.has(q.recipientUserId)&&
   (host||q.recipientUserId===accountId&&q.status==='simulated_delivery')).flatMap(q=>{
   const preview=previewConfirmation(q.fields);
   return preview?[{...preview,status:q.status,sessionId:q.sourceId,
    ...(host?{to:own(ledger.members,q.recipientUserId)?.person?.full_name??'Practice member'}:{})}]:[];
  });
 }
 function simulate(accountId){
  const ledger=read();
  if(own(ledger.accounts,accountId)?.role!=='admin')return null;
  let delivered=0,suppressed=0;
  for(const q of ledger.queue){
   if(q.purpose!==purpose||q.status!=='queued')continue;
   const s=ledger.sessions.find(s=>s.id===q.sourceId);
   if(current(ledger,s,recoverNotice(s,q),scope)&&q.templateId==='practice-template'&&q.brandKitId==='practice-brand'&&previewConfirmation(q.fields)){
    q.status='simulated_delivery';delivered++;
   }else{q.status='suppressed';suppressed++;}
  }
  if(delivered||suppressed){ledger.revision++;save(ledger);}
  return {delivered,suppressed};
 }
 return {prepare,view,simulate};
}
