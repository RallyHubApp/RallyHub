/** Synthetic Centre delivery guard. This reducer never calls an external provider.
 * Commit the state and action before the simulated provider reply. An adapter
 * must persist the state using revision CAS; a loss after claim is not a retry.
 */
const enough=value=>typeof value==='string' && value.trim().length>0 && value.length<=240;
const scoped=(ledger,command)=>ledger.scope.mode==='yellow'&&command.scope?.mode==='yellow'&&
 ['tenantId','clubId','rehearsalId'].every(k=>enough(ledger.scope[k])&&ledger.scope[k]===command.scope[k]);
const rejection=(state,reason)=>({state,changed:false,reason});
const finish=(state,items)=>({state:{...state,revision:state.revision+1,items},changed:true});
const maxAttempts=3;

export function changeRehearsalNoticeOutbox(state,command){
 if(!state?.scope||!command||!scoped(state,command))return rejection(state,'wrong_scope');
 if(command.revision!==state.revision)return rejection(state,'changed_since_read');
 const {key,type}=command;
 if(!enough(key))return rejection(state,'invalid_intent');
 const existing=state.items.find(i=>i.key===key);
 if(type==='queue'){
  if(existing)return rejection(state,'duplicate_intent');
  return finish(state,[...state.items,{key,status:'queued',attempt:0,deliveryRef:null,receiptId:null}]);
 }
 if(!existing)return rejection(state,'intent_missing');
 const update=updates=>finish(state,state.items.map(i=>i===existing?{...i,...updates}:i));
 if(type==='claim'){
  if(!['queued','known_unsent'].includes(existing.status))return rejection(state,'reconcile_before_retry');
  if(existing.attempt>=maxAttempts)return rejection(state,'retry_limit');
  if(!enough(command.deliveryRef)||state.items.some(i=>i.deliveryRef===command.deliveryRef))return rejection(state,'delivery_ref_in_use');
  const attempt=existing.attempt+1;
  return update({attempt,status:'sending',deliveryRef:command.deliveryRef,receiptId:null});
 }
 if(command.attempt!==existing.attempt||command.deliveryRef!==existing.deliveryRef)
  return rejection(state,'wrong_attempt');
 // A simulated acceptance receipt can be recorded after a timeout, without
 // issuing another send. Reject another intent's receipt.
 if(type==='record_receipt'){
  if(existing.status==='simulated_accepted'&&existing.receiptId===command.receiptId)
   return rejection(state,'duplicate_receipt');
  if(!['sending','unverified_provider_outcome'].includes(existing.status)||
     command.proof!=='simulator_acceptance'||!enough(command.receiptId)||
     state.items.some(i=>i.receiptId===command.receiptId))return rejection(state,'receipt_not_verified');
  return update({status:'simulated_accepted',receiptId:command.receiptId});
 }
 if(type==='mark_unknown'){
  return existing.status==='sending'?update({status:'unverified_provider_outcome'}):rejection(state,'no_pending_attempt');
 }
 if(type==='record_known_unsent'){
  // "Not found", absent delivery callback and a transport timeout are not
  // negative proof; only definitive rejection from the simulator is allowed.
  if(!['sending','unverified_provider_outcome'].includes(existing.status)||
     command.proof!=='simulator_definitive_pre_accept_rejection')return rejection(state,'not_proven_unsent');
  return update({status:'known_unsent'});
 }
 return rejection(state,'unknown_command');
}
