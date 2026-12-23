// Server-only read-only SumUp adapter. Uses only the trusted account's secret
// and verifies authoritative transaction details before any booking can settle.
// See https://developer.sumup.com/api/checkouts/get/ and /api/transactions/get/.
const token=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v);
const minor=v=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v*100-Math.round(v*100))<1e-6?Math.round(v*100):null;
const upper=v=>typeof v==='string'?v.toUpperCase():'';
const reversal=new Set(['REFUND','CHARGE_BACK','CHARGEBACK','PAYOUT_DEDUCTION']);
const unsafeStatus=new Set(['REFUNDED','REFUND_FAILED','REFUND_PENDING','CHARGEBACK','CHARGE_BACK','CANCEL_FAILED','CANCELLED','FAILED','NON_COLLECTION','PENDING','REPORTED_FRAUD','RETRIEVAL_REQUEST']);
const review=()=>({provider:'sumup',normalizedStatus:'unknown'});
function cleanTransaction(tx, linked, checkout, merchant){
 if(!tx||tx.id!==linked.id||tx.transaction_code!==linked.transaction_code||
    upper(tx.status)!=='SUCCESSFUL'||tx.merchant_code!==merchant||
    minor(tx.amount)!==minor(checkout.amount)||tx.currency!==checkout.currency)return false;
 if(tx.simple_status!=null&&!['SUCCESSFUL','PAID_OUT'].includes(upper(tx.simple_status)))return false;
 if(tx.refunded_amount!=null&&minor(tx.refunded_amount)!==0)return false;
 for(const list of [tx.events,tx.transaction_events]){
   if(list!=null&&!Array.isArray(list))return false;
   if((list??[]).some(e=>!e||reversal.has(upper(e.type??e.event_type))||unsafeStatus.has(upper(e.status))&&upper(e.type??e.event_type)!=='PAYOUT'))return false;
 }
 return true;
}
// Only EXPIRED is provider-terminal. FAILED is a failed attempt and must
// not release the seat; PENDING may still settle even after the local clock.
const unpaidStates=new Set(['FAILED','CANCELLED']);
function cleanUnpaidAttempt(tx,linked,checkout,merchant){
 if(!tx||tx.id!==linked.id||tx.transaction_code!==linked.transaction_code||
    upper(tx.status)!==upper(linked.status)||!unpaidStates.has(upper(tx.status))||
    tx.merchant_code!==merchant||minor(tx.amount)!==minor(checkout.amount)||tx.currency!==checkout.currency)return false;
 if(tx.simple_status!=null&&!unpaidStates.has(upper(tx.simple_status)))return false;
 if(tx.refunded_amount!=null&&minor(tx.refunded_amount)!==0)return false;
 for(const list of [tx.events,tx.transaction_events]){
   if(list!=null&&!Array.isArray(list))return false;
   if((list??[]).some(e=>!e||reversal.has(upper(e.type??e.event_type))||['SUCCESSFUL','PAID_OUT','PENDING','REFUNDED','CHARGEBACK'].includes(upper(e.status))))return false;
 }
 return true;
}
export function createSumUpMemberPaymentEvidenceReader({readSecret,fetchImpl=fetch}){
 return async function retrieve(provider,checkoutId,account){
  if(provider!=='sumup'||account?.provider!=='sumup'||!token(checkoutId)||
     !token(account.merchantAccountId)||!token(account.credentialSecretName))return review();
  try{
   const secret=await readSecret(account.credentialSecretName);
   if(typeof secret!=='string'||!secret)return review();
   const headers={Authorization:'Bearer '+secret}, merchant=account.merchantAccountId;
   const reply=await fetchImpl('https://api.sumup.com/v0.1/checkouts/'+encodeURIComponent(checkoutId),{method:'GET',headers,redirect:'error'});
   if(!reply.ok)return review();
   const c=await reply.json();
   if(c?.id!==checkoutId||c.merchant_code!==merchant||!token(c.checkout_reference)||!['EUR','GBP'].includes(c.currency)||!(minor(c.amount)>0))return review();
   const raw={id:c.id,checkout_reference:c.checkout_reference,merchant_code:c.merchant_code,amount:c.amount,currency:c.currency};
   const base={provider:'sumup',merchantAccountId:merchant,raw};
   if(c.status==='PENDING')return {...base,normalizedStatus:'pending'};
   if(c.status==='EXPIRED'){
    // An absent or contradictory attempt list is not proof of no payment.
    // Avoid unbounded network reads; resolve ambiguous histories manually.
    if(!Array.isArray(c.transactions)||c.transactions.length>20||
       !Number.isFinite(Date.parse(c.valid_until))||
       c.transaction_id!=null||c.transaction_code!=null)return review();
    const seen=new Set();
    for(const linked of c.transactions){
     if(!token(linked?.id)||!token(linked.transaction_code)||seen.has(linked.id)||
        linked.merchant_code!==merchant||minor(linked.amount)!==minor(c.amount)||
        linked.currency!==c.currency||!unpaidStates.has(upper(linked.status)))return review();
     seen.add(linked.id);
     const url=new URL('https://api.sumup.com/v2.1/merchants/'+encodeURIComponent(merchant)+'/transactions');
     url.searchParams.set('id',linked.id);
     const detail=await fetchImpl(url.toString(),{method:'GET',headers,redirect:'error'});
     if(!detail.ok||!cleanUnpaidAttempt(await detail.json(),linked,c,merchant))return review();
    }
    return {...base,raw:{...raw,valid_until:c.valid_until},normalizedStatus:'expired_unpaid'};
   }
   if(c.status!=='PAID'||!Array.isArray(c.transactions))return review();
   const success=c.transactions.filter(t=>upper(t?.status)==='SUCCESSFUL');
   if(success.length!==1)return review();
   const [linked]=success;
   if(!token(linked.id)||!token(linked.transaction_code)||linked.merchant_code!==merchant||
      minor(linked.amount)!==minor(c.amount)||linked.currency!==c.currency||
      (c.transaction_id!=null&&c.transaction_id!==linked.id)||
      (c.transaction_code!=null&&c.transaction_code!==linked.transaction_code))return review();
   const txUrl=new URL('https://api.sumup.com/v2.1/merchants/'+encodeURIComponent(merchant)+'/transactions');
   txUrl.searchParams.set('id',linked.id);
   const detail=await fetchImpl(txUrl.toString(),{method:'GET',headers,redirect:'error'});
   if(!detail.ok||!cleanTransaction(await detail.json(),linked,c,merchant))return review();
   return {...base,normalizedStatus:'paid',transactionId:linked.id,transactionCode:linked.transaction_code};
  }catch{return review();}
 };
}
