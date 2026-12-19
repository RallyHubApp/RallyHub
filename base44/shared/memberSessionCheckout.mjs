const token=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(value);
const ref=value=>typeof value==='string'&&/^[a-zA-Z0-9_-]{1,64}$/.test(value);
const urlOk=value=>{
 try{
  const url=new URL(value);
  return url.origin==='https://checkout.sumup.com'&&!url.username&&!url.password&&/^\/pay\/[a-zA-Z0-9_-]+\/?$/.test(url.pathname);
 }catch{return false}
};
const response=status=>({status});
const matchesAccount=(a,x)=>a?.provider==='sumup'&&a.tenantId===x.tenantId&&a.clubId===x.clubId&&
 token(a.merchantAccountId)&&token(a.credentialSecretName);
const matchesIntent=(r,x)=>r?.provider==='sumup'&&r.tenantId===x.tenantId&&r.clubId===x.clubId&&r.sessionId===x.sessionId&&
 r.personId===x.personId&&r.paymentOperationId===x.paymentOperationId&&r.merchantAccountId===x.merchantAccountId&&
 r.amountMinor===x.amountMinor&&r.currency===x.currency&&token(r.id)&&ref(r.checkoutReference);
const result=(r,url)=>({status:'checkout_ready',url,expiresAt:r.holdUntil});
const absoluteRedirect=(value,origin)=>{
 try{const u=new URL(value);return u.protocol==='https:'&&u.origin===origin&&!u.username&&!u.password&&!u.hash?u.toString():null}catch{return null}
};

/** Hosted checkout egress is injected. Only the member-session adapter below
 * binds provider-side expiry to the committed seat hold. Repositories
 * must atomically recheck identity, group, session, hold and merchant while
 * uniquely claiming by member/session/acceptOperationId. A timed-out POST
 * keeps its claim. Not finding it on the first lookup never permits a new POST.
 */
export function createMemberSessionCheckout({repository,resolveAccount,createCheckout,lookupByReference,
 trustedReturnOrigin,redirectUrl,returnUrl,clock=Date.now,makeReference=()=>`rhs-${crypto.randomUUID()}`}){
 if(repository?.purpose!=='private-yellow-member-checkouts')throw Error('An isolated checkout repository is required.');
 const redirect=absoluteRedirect(redirectUrl,trustedReturnOrigin);
 const callback=returnUrl==null?undefined:absoluteRedirect(returnUrl,trustedReturnOrigin);
 if(!redirect||callback===null)throw Error('A trusted Yellow return destination is required.');
 return async function startCheckout({identity,session,snapshotMark}){
  const scope=identity?.scope, now=clock(), personId=identity?.personId;
  if(scope?.mode!=='yellow')return response('unavailable');
  if(![scope?.tenantId,scope?.clubId,scope?.rehearsalId,identity?.accountId,personId,session?.id].every(token)||
     ![identity.actorMark,identity.accessMark,identity.masterMark,snapshotMark].every(x=>typeof x==='string'&&x.length>0)||
     session.tenantId!==scope.tenantId||session.clubId!==scope.clubId||session.rehearsalId!==scope.rehearsalId||
     !Number.isSafeInteger(session.revision)||!Number.isSafeInteger(session.feeMinor)||session.feeMinor<=0||
     !Number.isSafeInteger(session.startsAt)||now>=session.startsAt||!['EUR','GBP'].includes(session.currency)||
     !session.eligiblePersonIds?.includes(personId))return response('unavailable');
  const row=Object.hasOwn(session.rows??{},personId)?session.rows[personId]:null;
  if(row?.status!=='payment_due'||row.cancelRequested||row.paymentReference||
     typeof row.acceptOperationId!=='string'||!row.acceptOperationId||
     !Number.isSafeInteger(row.expiresAt)||now>=row.expiresAt)return response('unavailable');
  const account=await resolveAccount(scope);
  if(!matchesAccount(account,scope))return response('unavailable');
  const intent={...scope,sessionId:session.id,personId,paymentOperationId:row.acceptOperationId,provider:'sumup',
    merchantAccountId:account.merchantAccountId,amountMinor:session.feeMinor,currency:session.currency,holdUntil:row.expiresAt};
  const reference=makeReference();
  if(!ref(reference))return response('unavailable');
  const permit={accountId:identity.accountId,actorMark:identity.actorMark,accessMark:identity.accessMark,
    masterMark:identity.masterMark,snapshotMark,sessionRevision:session.revision};
  const claim=await repository.claim(scope,permit,{...intent,checkoutReference:reference});
  const saved=claim?.payment;
  if(!claim||!matchesIntent(saved,intent)||saved.holdUntil!==intent.holdUntil||clock()>=intent.holdUntil)
   return response('review_required');
  if(claim.outcome==='existing'&&saved.status==='pending'&&token(saved.providerCheckoutId)&&urlOk(saved.checkoutUrl))
   return result(saved,saved.checkoutUrl);
  if(saved.status!=='creating')return response('review_required');
  let checkout;
  if(claim.outcome==='claimed'&&saved.checkoutReference===reference){
   try{
    checkout=await createCheckout({provider:'sumup',account,amount:intent.amountMinor/100,currency:intent.currency,
     reference:saved.checkoutReference,description:'RallyHub session booking',redirectUrl:redirect,returnUrl:callback,
     holdUntil:saved.holdUntil});
   }catch{return response('review_required')}
  }else if(claim.outcome==='existing'){
   // An identical request must not repeat the external creation side effect.
   let found;
   try{found=await lookupByReference(account,saved.checkoutReference)}catch{return response('review_required')}
   if(!Array.isArray(found)||found.length!==1)return response('review_required');
   const [raw]=found;
   if(!raw||raw.checkout_reference!==saved.checkoutReference||raw.merchant_code!==intent.merchantAccountId||
      (raw.status==='PENDING'&&Date.parse(raw.valid_until)!==intent.holdUntil)||
      raw.currency!==intent.currency||typeof raw.amount!=='number'||Math.abs(raw.amount*100-intent.amountMinor)>1e-6)
    return response('review_required');
   checkout={provider:'sumup',checkoutId:raw.id,checkoutUrl:raw.hosted_checkout_url,reference:raw.checkout_reference,
    providerStatus:raw.status,merchantAccountId:raw.merchant_code};
  }else return response('review_required');
  if(checkout?.provider!=='sumup'||checkout.merchantAccountId!==intent.merchantAccountId||
     checkout.reference!==saved.checkoutReference||!token(checkout.checkoutId)||!urlOk(checkout.checkoutUrl)||
     !['PENDING','PAID'].includes(checkout.providerStatus))return response('review_required');
  // Record provider discovery even if the seat was just cancelled or the hold
  // expired. The repository must still keep the link private in that case.
  const recorded=await repository.recordProviderCheckout(scope,permit,saved,{
   providerCheckoutId:checkout.checkoutId,checkoutUrl:checkout.checkoutUrl,providerStatus:checkout.providerStatus,
  });
  if(recorded?.saved!==true||recorded.canExpose!==true||checkout.providerStatus!=='PENDING'||clock()>=intent.holdUntil)
   return response('review_required');
  return result(saved,checkout.checkoutUrl);
 };
}

// Server-only exact-reference lookup; trusted secret name comes from account
// configuration. This adapter does not log the response, which may contain PII.
export function createSumUpReferenceLookup({readSecret,fetchImpl=fetch}){
 return async function lookup(account,reference){
  if(account?.provider!=='sumup'||!token(account.credentialSecretName)||!ref(reference))throw Error('Payment lookup unavailable.');
  const credential=await readSecret(account.credentialSecretName);
  if(typeof credential!=='string'||!credential)throw Error('Payment lookup unavailable.');
  const url=new URL('https://api.sumup.com/v0.1/checkouts');
  url.searchParams.set('checkout_reference',reference);
  const response=await fetchImpl(url,{headers:{Authorization:'Bearer '+credential},redirect:'error'});
  if(!response.ok)throw Error('Payment lookup unavailable.');
  const body=await response.json();
  if(!Array.isArray(body)||body.length>1)throw Error('Checkout reference needs review.');
  return body;
 };
}

// Member-session-only transport. This does not change the live guest checkout
// helper. A timed-out POST is deliberately not retried by this transport.
export function createSumUpMemberCheckoutTransport({readSecret,fetchImpl=fetch,clock=Date.now}){
 return async function create(input){
  const {account,reference,amount,currency,holdUntil,description,redirectUrl,returnUrl}=input??{};
  if(input?.provider!=='sumup'||account?.provider!=='sumup'||
     !token(account.merchantAccountId)||!token(account.credentialSecretName)||!ref(reference)||
     !Number.isFinite(amount)||amount<=0||Math.abs(amount*100-Math.round(amount*100))>1e-6||
     !['EUR','GBP'].includes(currency)||!Number.isSafeInteger(holdUntil)||
     holdUntil<=clock()||holdUntil>8.64e15)throw Error('Checkout unavailable.');
  const credential=await readSecret(account.credentialSecretName);
  if(typeof credential!=='string'||!credential||holdUntil<=clock())throw Error('Checkout unavailable.');
  const validUntil=new Date(holdUntil).toISOString();
  const response=await fetchImpl('https://api.sumup.com/v0.1/checkouts',{
   method:'POST',redirect:'error',
   headers:{Authorization:'Bearer '+credential,'Content-Type':'application/json'},
   body:JSON.stringify({merchant_code:account.merchantAccountId,checkout_reference:reference,amount,currency,
    description,redirect_url:redirectUrl,return_url:returnUrl,valid_until:validUntil,hosted_checkout:{enabled:true}})
  });
  if(!response.ok)throw Error('Checkout requires reconciliation.');
  const raw=await response.json();
  if(raw?.merchant_code!==account.merchantAccountId||raw.checkout_reference!==reference||raw.currency!==currency||
     typeof raw.amount!=='number'||Math.abs(raw.amount*100-amount*100)>1e-6||
     !token(raw.id)||!['PENDING','PAID'].includes(raw.status))
   throw Error('Checkout response requires reconciliation.');
  // Never expose a newly created pending URL for a second or longer window.
  // An ambiguous response is recovered via the already saved exact reference.
  if(raw.status==='PENDING'&&Date.parse(raw.valid_until)!==holdUntil)
   throw Error('Checkout expiry requires reconciliation.');
  return {provider:'sumup',merchantAccountId:raw.merchant_code,checkoutId:raw.id,
   checkoutUrl:raw.hosted_checkout_url,providerStatus:raw.status,reference:raw.checkout_reference};
 };
}
