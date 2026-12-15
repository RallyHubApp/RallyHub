import {isStrictCommsScope,sameCommsScope,type Scope} from './communicationsContract.ts';

type TenantScope=Extract<Scope,{kind:'tenant'}>;
type VerifiedWake={scope:TenantScope;batchId:string;wakeNonce:string;
 origin:'committed_centre_approval_batch';approvedAttemptIds:readonly string[];issuedAt:string;expiresAt:string};
type ApprovedJob={id:string;scope:TenantScope;approvalBatchId:string;status:'queued';approvalMarker:'outbound_approved_v1'|'outbound_approved_priority_v1'};
type Deps={
 // Backed by trusted server proof; never supply a resolver that echoes HTTP input.
 resolveCommittedApprovalGrant:(batchId:string,wakeNonce:string,signal:AbortSignal)=>Promise<VerifiedWake|null>;
 // Return only approved attempts for requested scope/IDs. The actual sender
 // worker still rechecks scope, eligibility, sender, CAS and receipt.
 loadApprovedJobs:(scope:TenantScope,ids:readonly string[],signal:AbortSignal)=>Promise<readonly ApprovedJob[]>;
 handOffToScopedWorker:(scope:TenantScope,attemptIds:readonly string[],signal:AbortSignal)=>Promise<void>;
 now?:()=>number;
 workBudgetMs?:number;
};
const id=(value:unknown):value is string=>typeof value==='string'&&/^[a-zA-Z0-9._:-]{1,120}$/.test(value);
const nonce=(value:unknown):value is string=>typeof value==='string'&&/^[a-zA-Z0-9_-]{20,128}$/.test(value);
const approved=(value:unknown)=>value==='outbound_approved_v1'||value==='outbound_approved_priority_v1';
const maxBatch=8,maxHandoff=2,grantLifetimeMs=15*60*1000;
const canonical=(scope:TenantScope)=>JSON.stringify([scope.tenantId,scope.clubId]);

/**
 * Isolated in-memory prototype. It deliberately ships no route/native trigger,
 * gateway code, queue changes or cross-process lease. Do not activate in live
 * multi-instance scheduling without a measured, fenced durable equivalent.
 */
export function createApprovedBatchWake(deps:Deps){
 const held=new Set<string>();
 const now=deps.now||Date.now;
 const requestedBudget=deps.workBudgetMs??12_000;
 const workBudgetMs=Number.isFinite(requestedBudget)?Math.max(1,Math.min(25_000,requestedBudget)):12_000;
 return async (request:{scope:TenantScope;batchId:string;wakeNonce:string})=>{
  if(!request||Object.keys(request).some(k=>!['scope','batchId','wakeNonce'].includes(k))||
    !isStrictCommsScope(request.scope)||request.scope.kind!=='tenant'||!id(request.batchId)||!nonce(request.wakeNonce))
    return {state:'held' as const,count:0};
  const key=canonical(request.scope);
  let ownsLease=false;
  const controller=new AbortController();
  const watchdog=setTimeout(()=>controller.abort(),workBudgetMs);
  try{
   const grant=await deps.resolveCommittedApprovalGrant(request.batchId,request.wakeNonce,controller.signal);
   if(controller.signal.aborted)return {state:'deadline_held' as const,count:0};
   const t=now(),issued=Date.parse(grant?.issuedAt||''),expires=Date.parse(grant?.expiresAt||'');
   if(!grant||grant.origin!=='committed_centre_approval_batch'||grant.wakeNonce!==request.wakeNonce||grant.batchId!==request.batchId||
     !sameCommsScope(request.scope,grant.scope)||![t,issued,expires].every(Number.isFinite)||issued>t||expires<=t||expires-issued>grantLifetimeMs||
     !Array.isArray(grant.approvedAttemptIds)||grant.approvedAttemptIds.length<1||grant.approvedAttemptIds.length>maxBatch||
     grant.approvedAttemptIds.some(x=>!id(x))||new Set(grant.approvedAttemptIds).size!==grant.approvedAttemptIds.length)
     return {state:'held' as const,count:0};
   // No unverified request can hold the scope. Acquisition is synchronous
   // after proof and before the next await, so only one scoped worker enters.
   if(held.has(key))return {state:'coalesced' as const,count:0};
   held.add(key);
   ownsLease=true;
   const rows=await deps.loadApprovedJobs(grant.scope,grant.approvedAttemptIds,controller.signal);
   if(controller.signal.aborted)return {state:'deadline_held' as const,count:0};
   if(now()>=expires)return {state:'held' as const,count:0};
   if(!Array.isArray(rows)||rows.length>maxBatch||new Set(rows.map(r=>r.id)).size!==rows.length||
    rows.some(r=>!sameCommsScope(r.scope,grant.scope)||r.approvalBatchId!==grant.batchId||!grant.approvedAttemptIds.includes(r.id)||r.status!=='queued'||!approved(r.approvalMarker)))
     return {state:'held' as const,count:0};
   // When both lanes have work, one urgent slot and one ordinary slot.
   const priority=rows.filter(r=>r.approvalMarker==='outbound_approved_priority_v1');
   const bulk=rows.filter(r=>r.approvalMarker==='outbound_approved_v1');
   const ids=[priority[0],bulk[0],priority[1],bulk[1]].filter(Boolean).slice(0,maxHandoff).map(r=>r.id);
   if(!ids.length)return {state:'nothing_approved' as const,count:0};
   // Bound dispatch admission, not post-contact delivery. If a worker ignores
   // the abort signal the lease remains held until it settles; never steal it
   // and run a second worker while the first may still be operating.
   await deps.handOffToScopedWorker(grant.scope,ids,controller.signal);
   if(controller.signal.aborted)return {state:'handoff_unverified' as const,count:0};
   return {state:'handed_off' as const,count:ids.length};
  }catch{
   return {state:'handoff_unverified' as const,count:0};
  }finally{
   clearTimeout(watchdog);
   if(ownsLease)held.delete(key);
  }
 };
}
