import {createMemberSessionCheckout,createSumUpMemberCheckoutTransport,createSumUpReferenceLookup} from '../../../base44/shared/memberSessionCheckout.mjs';
import {createSumUpMemberPaymentEvidenceReader} from '../../../base44/shared/memberSessionSumUpEvidence.mjs';
import {PAID_REHEARSAL_ACCOUNT,PAID_REHEARSAL_SCOPE} from '../../../base44/shared/memberSessionPrivateRoom.mjs';
const token=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(v);
// App route uses verified platform user ID (never request body identity), a
// fixed isolated actor and the already configured sandbox secret. No live fallback.
export function createYellowPaidSessionProvider({actor,verifiedUserId,readSecret,fetchImpl=fetch,returnOrigin,clock=Date.now}){
 if(!token(verifiedUserId))throw Error('Verified member required.');
 const scoped=(args)=>({verifiedUserId,...args});
 const safeSecret=name=>name===PAID_REHEARSAL_ACCOUNT.credentialSecretName?readSecret(name):null;
 const read=createSumUpMemberPaymentEvidenceReader({readSecret:safeSecret,fetchImpl});
 const checkout=createMemberSessionCheckout({
  repository:{purpose:'private-yellow-member-checkouts',
   claim:(_scope,guard,intent)=>actor.claimCheckout(scoped({guard,intent})),
   recordProviderCheckout:(_scope,guard,saved,checkout)=>actor.recordCheckout(scoped({guard,saved,checkout}))},
  resolveAccount:async()=>PAID_REHEARSAL_ACCOUNT,
  createCheckout:createSumUpMemberCheckoutTransport({readSecret:safeSecret,fetchImpl,clock}),
  lookupByReference:createSumUpReferenceLookup({readSecret:safeSecret,fetchImpl}),
  trustedReturnOrigin:returnOrigin,redirectUrl:returnOrigin+'/',clock
 });
 return {
  async prepare(sessionId,revision){
   if(!token(sessionId)||!Number.isSafeInteger(revision))return {status:'unavailable'};
   const context=await actor.checkoutContext(scoped({id:sessionId,revision}));
   if(!context||context.identity?.accountId!==verifiedUserId)return {status:'unavailable'};
   return checkout(context);
  },
  async reconcile(sessionId){
   if(!token(sessionId))return {status:'review_required'};
   const stored=await actor.paymentContext(scoped({sessionId}));
   if(!stored||!token(stored.paymentRecordId)||!token(stored.providerCheckoutId))return {status:'review_required'};
   if(stored.status==='paid')return {status:'already_recorded'};
   const proof=await read('sumup',stored.providerCheckoutId,PAID_REHEARSAL_ACCOUNT);
   return actor.settleProviderProof(scoped({sessionId,paymentRecordId:stored.paymentRecordId,proof}));
  }
 };
}
