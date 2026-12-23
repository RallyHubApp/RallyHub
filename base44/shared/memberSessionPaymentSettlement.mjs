import {createSumUpMemberPaymentEvidenceReader} from './memberSessionSumUpEvidence.mjs';
import {changeSession} from '../../src/lib/ccc/memberSessionJourney.mjs';

const nonempty=value=>typeof value==='string'&&value.length>0;
const minor=value=>typeof value==='number'&&Number.isFinite(value)&&Math.abs(value*100-Math.round(value*100))<1e-6?Math.round(value*100):null;
const allowed=new Set(['payment_due','payment_review']);
const review=()=>({status:'review_required'});

/** Uses the existing SumUp retrievePayment adapter through server-only
 * dependencies. Never takes amount, merchant or person identity from a return
 * URL or webhook body. Does not issue a checkout, refund or message. */
export function createMemberSessionPaymentSettlement({loadCheckout,resolveAccount,retrievePayment,commit,commitUnpaid,clock=Date.now}){
 return async function settle(scope,paymentRecordId){
  if(scope?.mode!=='yellow'||![scope.tenantId,scope.clubId,paymentRecordId].every(nonempty))return review();
  const saved=await loadCheckout(scope,paymentRecordId);
  const p=saved?.payment, s=saved?.session;
  if(!p||!s||p.id!==paymentRecordId||p.tenantId!==scope.tenantId||p.clubId!==scope.clubId||
     s.tenantId!==scope.tenantId||s.clubId!==scope.clubId||p.sessionId!==s.id||p.provider!=='sumup'||
     ![p.providerCheckoutId,p.checkoutReference,p.merchantAccountId,p.paymentOperationId,p.personId].every(nonempty)||
     p.amountMinor!==s.feeMinor||!Number.isSafeInteger(s.feeMinor)||s.feeMinor<=0||p.currency!==s.currency)return review();
  const row=Object.hasOwn(s.rows??{},p.personId)?s.rows[p.personId]:null;
  if(!row||row.acceptOperationId!==p.paymentOperationId)return review();
  if(p.status==='closed_unpaid'&&row.status!=='confirmed'&&row.paymentReference==null)return {status:'checkout_closed'};
  if(p.status==='paid'&&nonempty(p.providerTransactionId)&&row.paymentReference===p.providerTransactionId)
   return {status:'already_recorded'};
  if(!allowed.has(row.status)||row.paymentReference!=null||!['pending','payment_review'].includes(p.status))return review();
  const account=await resolveAccount(scope);
  if(account?.provider!=='sumup'||account.tenantId!==scope.tenantId||account.clubId!==scope.clubId||
     account.merchantAccountId!==p.merchantAccountId||!nonempty(account.credentialSecretName))return review();
  let provider;
  try{provider=await retrievePayment('sumup',p.providerCheckoutId,account)}catch{return review()}
  const raw=provider?.raw;
  if(provider?.provider!=='sumup'||raw?.id!==p.providerCheckoutId||raw?.checkout_reference!==p.checkoutReference||
     raw?.merchant_code!==p.merchantAccountId||provider.merchantAccountId!==p.merchantAccountId||
     minor(raw?.amount)!==p.amountMinor||raw?.currency!==p.currency)return review();
  if(provider.normalizedStatus==='pending')return {status:'pending'};
  if(provider.normalizedStatus==='expired_unpaid'){
   const now=clock();
   if(typeof commitUnpaid!=='function'||!Number.isSafeInteger(p.holdUntil)||
      Date.parse(raw.valid_until)!==p.holdUntil||now<p.holdUntil||
      (row.status==='payment_due'&&(!Number.isSafeInteger(row.expiresAt)||now<row.expiresAt)))return review();
   const next=changeSession(s,{...scope,sessionId:s.id,personId:p.personId,now,
    expectedRevision:s.revision,operationId:JSON.stringify(['sumup-expired-unpaid',paymentRecordId,p.providerCheckoutId]),
    type:'reconcile_unpaid',actor:{type:'service'},paymentOperationId:p.paymentOperationId});
   const recorded=await commitUnpaid(scope,saved,next);
   return {status:recorded===true?'checkout_closed':'retry_read'};
  }
  if(provider.normalizedStatus!=='paid'||!nonempty(provider.transactionId))return review();
  const sameId=Object.values(s.rows).some(r=>r.paymentReference===provider.transactionId);
  if(sameId)return review();
  const next=changeSession(s,{...scope,sessionId:s.id,personId:p.personId,now:clock(),
   expectedRevision:s.revision,operationId:JSON.stringify(['sumup-paid',paymentRecordId,provider.transactionId]),
   type:'verified_payment',actor:{type:'service'},reference:provider.transactionId,
   amountMinor:p.amountMinor,currency:p.currency,paymentOperationId:p.paymentOperationId});
  // Port must commit both the provider reference and the changed booking (with
  // its email intent) atomically, prohibit transaction reuse, and fail closed
  // if the checkout, booking or tenant/account mapping changed during lookup.
  const recorded=await commit(scope,saved,next,provider.transactionId);
  if(recorded!==true)return {status:'retry_read'};
  return {status:next.rows[p.personId].status==='confirmed'?'booking_confirmed':next.rows[p.personId].status==='cancelled'?'payment_cancelled':'payment_review'};
 };
}


// Hosted provider entry points must compose through this reader; fixtures
// may continue to inject a synthetic provider into the private model.
export function createAuthoritativeMemberSessionPaymentSettlement({readSecret,fetchImpl,...ports}){
 return createMemberSessionPaymentSettlement({...ports,retrievePayment:createSumUpMemberPaymentEvidenceReader({readSecret,fetchImpl})});
}