import {createMemberSessionPaymentSettlement} from './memberSessionPaymentSettlement.mjs';
import {createMemberSessionTransactionalStore} from './memberSessionTransactionalStore.mjs';
import {createMemberSessionIsolatedGateway} from './memberSessionIsolatedGateway.mjs';
import {createVerifiedMemberSessionAdapter} from './verifiedMemberSessionAdapter.mjs';

const key='yellow-member-sessions-v1';
const clone=structuredClone;
const fail=status=>({status,body:{success:false}});
const token=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(v);
export const PAID_REHEARSAL_SCOPE=Object.freeze({mode:'yellow',tenantId:'journey4-synthetic',clubId:'journey4-synthetic',rehearsalId:'hosted-member-sessions-paid-v1',season:'2027'});
export const PAID_REHEARSAL_ACCOUNT=Object.freeze({provider:'sumup',tenantId:'journey4-synthetic',clubId:'journey4-synthetic',merchantAccountId:'MG0WZQRY',credentialSecretName:'SUMUP_YELLOW_SANDBOX_API_KEY'});
const same=(a,b)=>Object.keys(b).every(k=>a?.[k]===b[k]);

// Staged hosted-room adapter. Mount only in an explicitly isolated
// application with a platform-verified identity and server-owned room/scope.
// No external payment, messaging or live entitlement lookups in this room.
// Commit before replying; all callers share a single serial executor.
export function createMemberSessionPrivateRoom({storage,scope,clock=Date.now,paidRehearsal=false}){
 if(scope?.mode!=='yellow'||typeof storage?.get!=='function'||typeof storage?.put!=='function')
  throw Error('A private booking room is required.');
 if(paidRehearsal&&!same(scope,PAID_REHEARSAL_SCOPE))throw Error('Incorrect paid rehearsal scope.');
 const confirmedScope=clone(scope);
 const paidCaller=(args,identity)=>paidRehearsal&&identity?.type==='service'&&token(args?.verifiedUserId);
 const sameIntent=(intent)=>same(intent,PAID_REHEARSAL_SCOPE)&&intent.provider==='sumup'&&intent.merchantAccountId===PAID_REHEARSAL_ACCOUNT.merchantAccountId&&intent.amountMinor===550&&intent.currency==='EUR'&&token(intent.sessionId)&&token(intent.personId);

 const roomId=JSON.stringify([scope.tenantId,scope.clubId,scope.rehearsalId,scope.season]);
 let tail=Promise.resolve();
 function serial(work){
  const next=tail.then(work);
  tail=next.catch(()=>{});
  return next;
 }
 function execute(work){
  return serial(async()=>{
   let state=(await storage.get(key))??null, dirty=false;
   const assertScope=id=>{if(id!==roomId)throw Error('Incorrect booking room.');};
   const backend={
    read(id){assertScope(id);return clone(state);},
    transact(id,modify){
     assertScope(id);
     const result=modify(clone(state));
     if(result.next){state=result.next;dirty=true;}
     return result.value;
    },
   };
   const value=await work(createMemberSessionTransactionalStore(backend,{clock}));
   if(dirty)await storage.put(key,clone(state));
   return value;
  });
 }
 return Object.freeze({
  // Only a privileged platform caller may supply the isolated rehearsal seed.
  async initialize(seed,identity){
   if(identity?.type!=='service')return fail(403);
   if(paidRehearsal&&(!same(seed?.merchant,PAID_REHEARSAL_ACCOUNT)||!Array.isArray(seed?.sessions)||seed.sessions.length<1||seed.sessions.length>12||seed.sessions.some(s=>s.feeMinor!==550||s.currency!=='EUR')))return fail(400);
   return execute(store=>({status:200,body:{success:true,created:store.initialize(confirmedScope,seed)}})).catch(()=>fail(503));
  },
  async run(input,identity){
   if(identity?.type!=='authenticated'||typeof identity.userId!=='string')return fail(403);
   if(input?.action==='checkout')return fail(503);
   return execute(async store=>{
    const route=createMemberSessionIsolatedGateway({scope:confirmedScope,clock,store,
     ...(paidRehearsal?{startCheckout:async()=>({status:'unavailable'})}:{}),
     authenticate:async()=>({authenticated:true,accountId:identity.userId,
      tenantId:confirmedScope.tenantId,clubId:confirmedScope.clubId})});
    const response=await route(new Request('https://yellow.invalid/session',{
     method:'POST',body:JSON.stringify(input),
    }));
    return {status:response.status,body:await response.json()};
   }).catch(()=>fail(503));
  },
  // These RPCs are service-only; each returns only after its own durable
  // transaction has committed. The network provider is never inside execute.
  async sportingImportSourceForTarget(args,identity){
   if(identity?.type!=='service'||!token(args?.verifiedUserId)||!same(args.scope,confirmedScope))return {status:'not_available'};
   return execute(store=>store.sportingImportSourceForTarget(confirmedScope,args.verifiedUserId,args.input)).catch(()=>({status:'not_available'}));
  },
  async sportingImportSource(args,identity){
   if(identity?.type!=='service'||!token(args?.verifiedUserId)||!same(args.scope,confirmedScope))return {status:'not_available'};
   return execute(store=>store.sportingImportSource(confirmedScope,args.verifiedUserId,args.input)).catch(()=>({status:'not_available'}));
  },
  async dueScheduler(identity){
   if(identity?.type!=='service'||!paidRehearsal)return null;
   return execute(store=>({counts:store.runDueInvitations(confirmedScope),nextDueAt:store.nextDueAt(confirmedScope)})).catch(()=>null);
  },
  async sandboxRefundContext(args,identity){
   if(!paidCaller(args,identity)||!token(args.sessionId)||!token(args.personId))return null;
   return execute(store=>store.sandboxRefundContext(confirmedScope,args.verifiedUserId,args)).catch(()=>null);
  },
  async claimSandboxRefund(args,identity){
   if(!paidCaller(args,identity))return {status:'not_available'};
   return execute(store=>store.claimSandboxRefund(confirmedScope,args.verifiedUserId,args)).catch(()=>({status:'review_required'}));
  },
  async commitSandboxRefund(args,identity){
   if(!paidCaller(args,identity))return {status:'not_available'};
   return execute(store=>store.commitSandboxRefund(confirmedScope,args.verifiedUserId,args)).catch(()=>({status:'review_required'}));
  },
  async checkoutContext(args,identity){
   if(!paidCaller(args,identity)||!token(args.id)||!Number.isSafeInteger(args.revision))return null;
   try{return await execute(async store=>{
    const verified=createVerifiedMemberSessionAdapter({ports:store.memberPorts(confirmedScope,args.verifiedUserId),clock,startCheckout:async context=>{
     const {session:s,identity:i,snapshotMark}=context;
     const row=s.rows?.[i.personId];
     if(row?.status!=='payment_due'||row.cancelRequested||s.feeMinor!==550||s.currency!=='EUR')return null;
     return {identity:i,snapshotMark,session:{id:s.id,tenantId:s.tenantId,clubId:s.clubId,rehearsalId:s.rehearsalId,revision:s.revision,startsAt:s.startsAt,feeMinor:s.feeMinor,currency:s.currency,eligiblePersonIds:[i.personId],rows:{[i.personId]:{status:row.status,cancelRequested:row.cancelRequested,paymentReference:row.paymentReference,acceptOperationId:row.acceptOperationId,expiresAt:row.expiresAt}}}};
    }});
    return verified.checkout(undefined,{id:args.id,revision:args.revision});
   });}catch{return null;}
  },
  async claimCheckout(args,identity){
   if(!paidCaller(args,identity)||args.guard?.accountId!==args.verifiedUserId||!sameIntent(args.intent)||!token(args.intent.checkoutReference)||args.intent.checkoutReference.length>64)return null;
   const i=args.intent;
   return execute(store=>store.checkoutRepository.claim(confirmedScope,args.guard,{...PAID_REHEARSAL_SCOPE,provider:'sumup',merchantAccountId:PAID_REHEARSAL_ACCOUNT.merchantAccountId,sessionId:i.sessionId,personId:i.personId,paymentOperationId:i.paymentOperationId,amountMinor:550,currency:'EUR',holdUntil:i.holdUntil,checkoutReference:i.checkoutReference})).catch(()=>null);
  },
  // Provider I/O happens in the trusted app server, never in the room's
  // serial transaction. The room rebinds every proof to the current saved
  // member payment, then commits the booking and notification intent itself.
  async paymentContext(args,identity){
   if(!paidCaller(args,identity)||!token(args.sessionId))return null;
   return execute(store=>store.memberPaymentContext(confirmedScope,args.verifiedUserId,args.sessionId)).catch(()=>null);
  },
  async recoverDiscoveredCheckout(args,identity){
   if(!paidCaller(args,identity)||!token(args.sessionId)||!token(args.proof?.recordId))return null;
   return execute(store=>store.recoverDiscoveredCheckout(confirmedScope,args.verifiedUserId,args.sessionId,args.proof)).catch(()=>null);
  },
  async settleProviderProof(args,identity){
   if(!paidCaller(args,identity)||!token(args.sessionId)||!token(args.paymentRecordId))return {status:'review_required'};
   return execute(async store=>{
    const current=store.memberPaymentContext(confirmedScope,args.verifiedUserId,args.sessionId);
    if(!current||current.paymentRecordId!==args.paymentRecordId)return {status:'review_required'};
    const settle=createMemberSessionPaymentSettlement({loadCheckout:store.loadCheckout,resolveAccount:store.resolveAccount,
     commit:store.commitSettlement,commitUnpaid:store.commitUnpaidSettlement,clock,retrievePayment:async(provider,id,account)=>{
      if(provider!=='sumup'||id!==current.providerCheckoutId||!same(account,PAID_REHEARSAL_ACCOUNT))return null;
      return args.proof;
     }});
    return settle(confirmedScope,current.paymentRecordId);
   }).catch(()=>({status:'review_required'}));
  },
  async recordCheckout(args,identity){
   if(!paidCaller(args,identity)||args.guard?.accountId!==args.verifiedUserId||!sameIntent(args.saved)||!token(args.saved.id)||!token(args.checkout?.providerCheckoutId)||!['PENDING','PAID'].includes(args.checkout.providerStatus))return null;
   try{const u=new URL(args.checkout.checkoutUrl);if(u.origin!=='https://checkout.sumup.com'||u.username||u.password||!/^\/pay\/[a-zA-Z0-9_-]+\/?$/.test(u.pathname))return null;}catch{return null;}
   return execute(store=>store.checkoutRepository.recordProviderCheckout(confirmedScope,args.guard,args.saved,{providerCheckoutId:args.checkout.providerCheckoutId,checkoutUrl:args.checkout.checkoutUrl,providerStatus:args.checkout.providerStatus})).catch(()=>null);
  },
 });
}