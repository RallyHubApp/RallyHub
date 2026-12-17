import {changeRehearsalNoticeOutbox} from './memberNoticeOutboxRehearsal.mjs';

// Models the existing Centre's atomic queued-to-sending claim without binding
// a live repository or transport. read and compareAndSwap must be atomic/scoped
// in the adapter; this worker never retries an unresolved claim.
export function createRehearsalCentreWorker({repository,simulator,makeRef}){
 if(repository?.purpose!=='isolated-rehearsal-centre'||simulator?.purpose!=='synthetic-notice-provider'||typeof makeRef!=='function')
  throw Error('A practice-only Centre repository and simulator are required.');
 function permitted(scope){
  return scope?.mode==='yellow'&&['tenantId','clubId','rehearsalId'].every(k=>typeof scope[k]==='string'&&scope[k].length>0);
 }
 async function transition(scope,key,type,fields={}){
  if(!permitted(scope))return 'wrong_scope';
  const original=await repository.read(scope);
  if(!original)return 'wrong_scope';
  const result=changeRehearsalNoticeOutbox(original,{scope,key,type,revision:original.revision,...fields});
  if(!result.changed)return result.reason;
  const saved=await repository.compareAndSwap(scope,original.revision,result.state);
  return saved?result.state.items.find(item=>item.key===key):'changed_since_read';
 }
 async function applyEvidence(scope,key,claim,result){
  const confirm={attempt:claim.attempt,deliveryRef:claim.deliveryRef};
  if(result?.attempt!==claim.attempt || result?.deliveryRef!==claim.deliveryRef)
   return transition(scope,key,'mark_unknown',confirm);
  if(result.kind==='acceptance')return transition(scope,key,'record_receipt',{...confirm,proof:'simulator_acceptance',receiptId:result.receiptId});
  if(result.kind==='definitive_pre_accept_rejection')return transition(scope,key,'record_known_unsent',{
   ...confirm,proof:'simulator_definitive_pre_accept_rejection'});
  return transition(scope,key,'mark_unknown',confirm);
 }
 return {
  enqueue:(scope,key)=>transition(scope,key,'queue'),
  async run(scope,key){
   const claim=await transition(scope,key,'claim',{deliveryRef:makeRef()});
   if(typeof claim==='string')return claim;
   let result;
   try{result=await simulator.attempt({scope,key,attempt:claim.attempt,deliveryRef:claim.deliveryRef});}
   catch{result=null;}
   return applyEvidence(scope,key,claim,result);
  },
  async reconcile(scope,key){
   if(!permitted(scope))return 'wrong_scope';
   const ledger=await repository.read(scope);
   if(!ledger||!['tenantId','clubId','rehearsalId','mode'].every(k=>ledger.scope[k]===scope[k]))return 'wrong_scope';
   const claim=ledger.items.find(item=>item.key===key);
   if(!['sending','unverified_provider_outcome'].includes(claim?.status))return 'no_pending_attempt';
   let result;
   try{result=await simulator.inspect({scope,key,attempt:claim.attempt,deliveryRef:claim.deliveryRef});}
   catch{result=null;}
   return applyEvidence(scope,key,claim,result);
  }
 };
}
