import {yellowBookingPlayers,yellowNativeFixture} from './yellowBookingBrowserStore.mjs';
import {createMemberSessionIsolatedGateway} from '../../../base44/shared/memberSessionIsolatedGateway.mjs';
import {createMemberSessionTransactionalStore} from '../../../base44/shared/memberSessionTransactionalStore.mjs';
import {createMemberSessionCheckout} from '../../../base44/shared/memberSessionCheckout.mjs';
import {createMemberSessionPaymentSettlement} from '../../../base44/shared/memberSessionPaymentSettlement.mjs';

import {createYellowConfirmationPreview} from './yellowConfirmationPreview.mjs';

const eventName='rallyhub:yellow-native-booking';
const storageKey=room=>'rallyhub:yellow-native-booking:v1:'+room;
export function subscribeYellowNative(room,callback){
 const storage=e=>{if(e.key===storageKey(room))callback();};
 const local=e=>{if(e.detail===room)callback();};
 window.addEventListener('storage',storage);window.addEventListener(eventName,local);
 return ()=>{window.removeEventListener('storage',storage);window.removeEventListener(eventName,local);};
}
export function yellowNativeRequest(room,accountId){
 if(!import.meta.env.DEV||!['practice_admin',...yellowBookingPlayers.map(p=>p.id)].includes(accountId))
  throw Error('A Yellow practice role is required.');
 return async body=>{
  const {scope,seed,clock,lock}=yellowNativeFixture(room);
  const key=storageKey(room);
  let changed=false;
  const result=await navigator.locks.request(lock,async()=>{
   yellowNativeFixture(room);
   const read=()=>JSON.parse(localStorage.getItem(key));
   const save=next=>{localStorage.setItem(key,JSON.stringify(next));changed=true;};
   const store=createMemberSessionTransactionalStore({read,transact:(_,update)=>{
    const {value,next}=update(read());
    if(next)save(next);
    return value;
   }},{clock});
   if(!read())store.initialize(scope,seed());
   const startCheckout=createMemberSessionCheckout({
    repository:store.checkoutRepository,resolveAccount:store.resolveAccount,
    trustedReturnOrigin:'https://practice.invalid',redirectUrl:'https://practice.invalid/app/play',clock,
    lookupByReference:async()=>[],
    createCheckout:async({reference,account})=>({
     provider:'sumup',reference,merchantAccountId:account.merchantAccountId,
     checkoutId:'practice-'+reference,checkoutUrl:'https://checkout.sumup.com/pay/practice-'+reference,providerStatus:'PENDING',
    }),
   });
   const handle=createMemberSessionIsolatedGateway({scope,store,clock,startCheckout,
    authenticate:async()=>({authenticated:true,accountId,tenantId:scope.tenantId,clubId:scope.clubId})});
   const dispatch=async input=>(await handle(new Request('https://practice.invalid/booking',{
    method:'POST',body:JSON.stringify(input),
   }))).json();
   const notices=createYellowConfirmationPreview({scope,clock,read,save,claimQueue:store.claimCentreIntent,
    practiceIds:yellowBookingPlayers.map(p=>p.id)});
   if(body.action==='practice_confirmations'||body.action==='practice_simulate_confirmations'){
    const host=accountId==='practice_admin';
    if(body.action==='practice_simulate_confirmations'&&!host)return {success:false};
    if(host)await notices.prepare();
    const counts=body.action==='practice_simulate_confirmations'?notices.simulate(accountId):null;
    return {success:true,rows:notices.view(accountId,host),counts};
   }
   if(body.action!=='practice_checkout'){
    // The sample URL is never returned, navigated to, or shown in the UI.
    if(body.action==='checkout')return {success:false};
    const outcome=await dispatch(body);
    if(outcome.success&&['respond','host_override_booking'].includes(body.action))await notices.prepare();
    return outcome;
   }
   if(accountId==='practice_admin')return {success:false};
   const checkout=await dispatch({action:'checkout',id:body.id,revision:body.revision});
   if(!checkout.success||checkout.status!=='checkout_ready')return {success:false};
   const payment=Object.values(read().payments).find(p=>p.sessionId===body.id&&p.personId===accountId&&p.checkoutUrl===checkout.url);
   if(!payment)return {success:false};
   const settle=createMemberSessionPaymentSettlement({loadCheckout:store.loadCheckout,resolveAccount:store.resolveAccount,
    commit:store.commitSettlement,clock,retrievePayment:async()=>({provider:'sumup',normalizedStatus:'paid',
     merchantAccountId:payment.merchantAccountId,transactionId:'practice-'+payment.id,
     raw:{id:payment.providerCheckoutId,checkout_reference:payment.checkoutReference,
      merchant_code:payment.merchantAccountId,amount:payment.amountMinor/100,currency:payment.currency},
    })});
   const proof=await settle(scope,payment.id);
   if(['booking_confirmed','already_recorded'].includes(proof.status))await notices.prepare();
   return {success:['booking_confirmed','already_recorded'].includes(proof.status)};
  });
  // Other tabs see the storage event; consumers here refetch after local writes.
  if(changed)window.dispatchEvent(new CustomEvent(eventName,{detail:room}));
  return result;
 };
}
