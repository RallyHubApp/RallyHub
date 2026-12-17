import {eligibleSessionPersonIds} from './memberSessionAudience.mjs';
import {sessionNotificationPlan} from './sessionNotificationPlan.js';

const key=(scope,sessionId,personId)=>JSON.stringify([scope.tenantId,scope.clubId,scope.rehearsalId,sessionId,personId,'weekly_invitation']);
const inScope=(row,scope)=>row?.tenantId===scope.tenantId &&
 row?.clubId===scope.clubId && row?.rehearsalId===scope.rehearsalId;
const ids=items=>Array.isArray(items)?items:[];

export function planDueRehearsalInvitations(batch,scope,now){
 if(scope?.mode!=='yellow'||!scope.tenantId||!scope.clubId||!scope.rehearsalId||!Number.isSafeInteger(now))return [];
 const all=ids(batch?.sessions).filter(row=>inScope(row,scope));
 const verified=ids(batch?.members).filter(row=>inScope(row,scope)&&row.active===true&&row.verified===true&&row.accountId&&row.personId);
 const byPerson=new Map(), byAccount=new Map(), occurrences=new Map();
 for(const row of verified){
  byPerson.set(row.personId,byPerson.has(row.personId)?null:row.accountId);
  byAccount.set(row.accountId,byAccount.has(row.accountId)?null:row.personId);
 }
 for(const s of all)if(typeof s.id==='string'&&s.id)occurrences.set(s.id,occurrences.has(s.id)?null:s);
 const due=[...occurrences.values()].filter(s=>s?.invitationState==='scheduled'&&!s.cancelled &&
  Number.isSafeInteger(s.inviteAt)&&Number.isSafeInteger(s.startsAt) && s.inviteAt<=now&&now<s.startsAt);
 const planned=[];
 for(const s of due)for(const personId of eligibleSessionPersonIds(s,batch?.groups)){
  const target=byPerson.get(personId);
  if(!target||byAccount.get(target)!==personId)continue;
  const notice=sessionNotificationPlan({event:'invitation',sessionId:s.id,title:s.title,venue:s.venue,
   startsAt:s.localScheduleLabel,memberUserIds:[target],emailFallback:false});
  planned.push({...notice,idempotencyKey:key(scope,s.id,personId)});
 }
 return planned;
}

/** One batch read per rehearsal tick; the simulated sink claims a key synchronously.
 * No contact lookup, correspondence, subscriptions or live-provider adapter.
 */
export function createWeeklyInviteRehearsal({readBatch}){
 if(typeof readBatch!=='function')throw new Error('Provide a Yellow fixture reader.');
 const sent=new Map();
 return {
  async scan(scope,now){
   if(scope?.mode!=='yellow'||!scope.tenantId||!scope.clubId||!scope.rehearsalId||!Number.isSafeInteger(now))
    return {planned:0,simulated:0,duplicates:0};
   const plans=planDueRehearsalInvitations(await readBatch(scope),scope,now);
   let simulated=0;
   for(const notice of plans){
    if(sent.has(notice.idempotencyKey))continue;
    sent.set(notice.idempotencyKey,{...notice,deliveryState:'simulated'});
    simulated++;
   }
   return {planned:plans.length,simulated,duplicates:plans.length-simulated};
  }
 };
}
