import {createSumUpMemberPaymentEvidenceReader} from './memberSessionSumUpEvidence.mjs';
const token=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v);
const minor=value=>{const n=typeof value==='number'?value:typeof value==='string'&&/^\d+(\.\d{1,2})?$/.test(value)?Number(value):NaN;return Number.isFinite(n)&&Math.abs(n*100-Math.round(n*100))<1e-6?Math.round(n*100):null;};
const kind=e=>String(e?.type??e?.event_type??'').toUpperCase();
const complete=e=>['REFUNDED','SUCCESSFUL'].includes(String(e?.status??'').toUpperCase());
const unavailable=()=>({status:'review_required'});
function samePayment(tx,p){return tx?.id===p.transactionId&&tx.transaction_code===p.transactionCode&&tx.merchant_code===p.merchantAccountId&&minor(tx.amount)===p.amountMinor&&tx.currency===p.currency;}
function exactRefundEvent(tx,p){
 if(!samePayment(tx,p)||!Array.isArray(tx.events)||tx.events.length>100)return null;
 const events=tx.events.filter(e=>kind(e)==='REFUND');
 if(events.length!==1||tx.events.some(e=>['CHARGE_BACK','CHARGEBACK'].includes(kind(e)))||
  (tx.transaction_events!=null&&(!Array.isArray(tx.transaction_events)||tx.transaction_events.some(e=>['CHARGE_BACK','CHARGEBACK'].includes(kind(e))||kind(e)==='REFUND'&&!complete(e))))||
  (tx.refunded_amount!=null&&minor(tx.refunded_amount)!==p.amountMinor))return null;
 const r=events[0];
 return Number.isSafeInteger(r.id)&&r.id>0&&complete(r)&&minor(r.amount)===p.amountMinor&&
  (r.transaction_id==null||r.transaction_id===p.transactionId)?r:null;
}
export function createSandboxRefundTransport({account,actor,verifiedUserId,readSecret,fetchImpl=fetch}){
 if(account?.provider!=='sumup'||account.merchantAccountId!=='MG0WZQRY'||account.credentialSecretName!=='SUMUP_YELLOW_SANDBOX_API_KEY'||!token(verifiedUserId))throw Error('Isolated sandbox refund configuration required.');
 const args=x=>({verifiedUserId,...x});
 const read=createSumUpMemberPaymentEvidenceReader({readSecret,fetchImpl});
 async function verifyReceipt(p,key){
  const headers={Authorization:'Bearer '+key};
  try{
   const url=new URL('https://api.sumup.com/v2.1/merchants/'+account.merchantAccountId+'/transactions');url.searchParams.set('id',p.transactionId);
   const detail=await fetchImpl(url.href,{method:'GET',headers,redirect:'error'});
   if(!detail.ok)return null;
   const event=exactRefundEvent(await detail.json(),p);if(!event)return null;
   const receipt=new URL('https://api.sumup.com/v1.1/receipts/'+encodeURIComponent(p.transactionId));receipt.searchParams.set('mid',account.merchantAccountId);receipt.searchParams.set('tx_event_id',String(event.id));
   const response=await fetchImpl(receipt.href,{method:'GET',headers,redirect:'error'});if(!response.ok)return null;
   const body=await response.json(),r=body?.transaction_data;
   if(r?.transaction_id!==p.transactionId||r.transaction_code!==p.transactionCode||r.merchant_code!==p.merchantAccountId||r.currency!==p.currency||minor(r.amount)!==p.amountMinor||
    !Array.isArray(r.events)||r.events.filter(e=>e.id===event.id&&kind(e)==='REFUND'&&complete(e)&&minor(e.amount)===p.amountMinor&&(e.transaction_id==null||e.transaction_id===p.transactionId)).length!==1)return null;
   return {paymentRecordId:p.paymentRecordId,transactionId:p.transactionId,transactionCode:p.transactionCode,merchantAccountId:p.merchantAccountId,amountMinor:p.amountMinor,currency:p.currency,refundEventId:event.id};
  }catch{return null;}
 }
 async function finish(p,key){
  const proof=await verifyReceipt(p,key);if(!proof)return unavailable();
  return actor.commitSandboxRefund(args({sessionId:p.sessionId,personId:p.personId,proof}));
 }
 return {
  async issue({sessionId,personId,revision,reason,confirmed}){
   if(!token(sessionId)||!token(personId)||!Number.isSafeInteger(revision)||confirmed!==true||typeof reason!=='string'||reason.trim().length<5)return unavailable();
   const p=await actor.sandboxRefundContext(args({sessionId,personId}));
   if(!p||p.merchantAccountId!==account.merchantAccountId||p.amountMinor!==550||p.currency!=='EUR')return unavailable();
   if(p.refundStatus==='refunded')return {status:'already_refunded'};
   const key=await readSecret(account.credentialSecretName);if(typeof key!=='string'||!key)return unavailable();
   if(p.refundStatus==='sending')return finish(p,key); // no second POST
   if(p.refundStatus!=='manual_review')return unavailable();
   const original=await read('sumup',p.providerCheckoutId,account);
   if(original.normalizedStatus!=='paid'||original.transactionId!==p.transactionId||!token(original.transactionCode)||original.raw?.checkout_reference!==p.checkoutReference||minor(original.raw?.amount)!==p.amountMinor||original.raw?.currency!==p.currency)return unavailable();
   const claim=await actor.claimSandboxRefund(args({sessionId,personId,revision,reason,confirmed:true,transactionCode:original.transactionCode,paymentRecordId:p.paymentRecordId}));
   if(claim?.status!=='claimed')return unavailable();
   const claimed={...p,transactionCode:original.transactionCode};
   try{
    await fetchImpl('https://api.sumup.com/v1.0/merchants/'+account.merchantAccountId+'/payments/'+encodeURIComponent(p.transactionId)+'/refunds',{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:'{}',redirect:'error'});
   }catch{} // Transport failure may mean acceptance. Inspect only; never retry.
   return finish(claimed,key);
  },
  async reconcile({sessionId,personId}){
   if(!token(sessionId)||!token(personId))return unavailable();
   const p=await actor.sandboxRefundContext(args({sessionId,personId}));
   if(p?.refundStatus==='refunded')return {status:'already_refunded'};
   if(p?.refundStatus!=='sending'||p.merchantAccountId!==account.merchantAccountId||p.amountMinor!==550||p.currency!=='EUR'||!token(p.transactionCode))return unavailable();
   const key=await readSecret(account.credentialSecretName);if(typeof key!=='string'||!key)return unavailable();
   return finish(p,key);
  }
 };
}
