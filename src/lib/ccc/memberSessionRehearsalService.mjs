import {capacityView,changeSession} from './memberSessionJourney.mjs';
import {memberSessionCards,planMemberNotices} from './memberSessionReadModel.mjs';

import {hasExistingBooking,projectSessionAudience} from './memberSessionAudience.mjs';

const exact=(s,g)=>s.tenantId===g.tenantId&&s.clubId===g.clubId&&s.rehearsalId===g.rehearsalId;
const memberActions=new Set(['accept','decline','cancel']);
const saneKey=v=>typeof v==='string'&&/^[\w-]{1,100}$/.test(v);
function fail(status, message){return Object.assign(new Error(message),{status});}

/**
 * Rehearsal orchestration only. A dedicated repository must enforce atomic scoped compare-and-swap
 * and store the updated state and its outbox together. Do not bind a live collection or sender.
 * A grant is server-resolved; browser payload never selects the account, scoped roles or time.
 */
export function createRehearsalBookingService({repository,resolveGrant,clock=Date.now}){
 if(repository?.purpose!=='isolated-rehearsal')throw Error('An isolated rehearsal repository is required');
 const grant=async context=>{
  const g=await resolveGrant(context);
  if(!g||g.mode!=='yellow'||!g.tenantId||!g.clubId||!g.rehearsalId||!g.accountId||
     !['member','admin','fixture_service'].includes(g.role)||
     (g.role==='member'&&!g.personId))throw fail(403,'Rehearsal access required.');
  return g;
 };
 const applyAudience=(s,groups)=>s.invitationGroupId
  ? projectSessionAudience(s,groups)
  : s;
 const audience=g=>repository.listGroups?.(g)??[];
 const list=async g=>{
  const [rows,groups]=await Promise.all([repository.list(g),audience(g)]);
  return rows.filter(s=>exact(s,g)).map(s=>applyAudience(s,groups));
 };
 const get=async(g,id)=>{
  if(!saneKey(id))throw fail(404,'Rehearsal session unavailable.');
  const s=await repository.get(g,id);
  if(!s||!exact(s,g)||s.id!==id)throw fail(404,'Rehearsal session unavailable.');
  return applyAudience(s,await audience(g));
 };
 const mutate=async(g,s,a)=>{
  const next=changeSession(s,a);
  if(next!==s&&!await repository.compareAndSwap(g,s.id,s.revision,next)){
   const current=await get(g,s.id);
   if(current.processed.includes(a.operationId))return current;
   throw fail(409,'The session changed. Check the latest places and try again.');
  }
  return next;
 };
 const readMember=(s,g,now)=>({role:'member',sessions:memberSessionCards(s,g,now)});
 return {
  async snapshot(context){
   const g=await grant(context);
   if(g.role==='fixture_service')throw fail(403,'Browser rehearsal access required.');
   const rows=await list(g);
   const now=clock();
   if(g.role==='member')return readMember(rows,g,now);
   return {role:'admin',sessions:rows.map(s=>({id:s.id,title:s.title,...capacityView(s,now),
    roster:Object.values(s.rows).filter(r=>['confirmed','offered','waiting','payment_due','payment_review'].includes(r.status))
      .map(r=>({label:s.labels?.[r.personId]||'Test member',status:r.status}))}))};
  },
  async respond(context,body){
   const g=await grant(context);
   if(g.role!=='member'||!memberActions.has(body?.type)||!saneKey(body?.operationId)||
      !Number.isSafeInteger(body.revision))throw fail(403,'Member rehearsal action unavailable.');
   const s=await get(g,body.id);
   if(!s.eligiblePersonIds.includes(g.personId)&&!(body.type==='cancel'&&hasExistingBooking(s,g.personId)))throw fail(404,'Rehearsal session unavailable.');
   const now=clock(),operationId=JSON.stringify(['member',g.accountId,body.operationId,body.type]);
   const next=await mutate(g,s,{type:body.type,personId:g.personId,expectedRevision:body.revision,
    tenantId:g.tenantId,clubId:g.clubId,sessionId:s.id,actor:{type:'member',personId:g.personId},now,operationId});
   const rows=(await list(g)).filter(other=>other.id!==s.id);
   return readMember([...rows,next],g,now);
  },
  async simulatePaidCheckout(context,{id,personId,reference,paymentOperationId,amountMinor,currency}){
   const g=await grant(context);
   if(g.role!=='fixture_service'||!saneKey(reference))throw fail(403,'Simulated payment is restricted to the fixture service.');
   const s=await get(g,id), now=clock();
   return mutate(g,s,{type:'verified_payment',expectedRevision:s.revision,tenantId:g.tenantId,clubId:g.clubId,
    sessionId:s.id,personId,now,actor:{type:'service'},operationId:JSON.stringify(['fixture-payment',reference]),
    reference,paymentOperationId,amountMinor,currency});
  },
  async previewOutbox(context,id,fixtureAccounts){
   const g=await grant(context);
   if(g.role!=='fixture_service')throw fail(403,'Only the fixture service may inspect notice intents.');
   return planMemberNotices(await get(g,id),fixtureAccounts);
  }
 };
}
