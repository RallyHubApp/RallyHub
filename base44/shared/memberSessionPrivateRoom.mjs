import {createMemberSessionTransactionalStore} from './memberSessionTransactionalStore.mjs';
import {createMemberSessionIsolatedGateway} from './memberSessionIsolatedGateway.mjs';

const key='yellow-member-sessions-v1';
const clone=structuredClone;
const fail=status=>({status,body:{success:false}});

// Staged hosted-room adapter. Mount only in an explicitly isolated
// application with a platform-verified identity and server-owned room/scope.
// No external payment, messaging or live entitlement lookups in this room.
// Commit before replying; all callers share a single serial executor.
export function createMemberSessionPrivateRoom({storage,scope,clock=Date.now}){
 if(scope?.mode!=='yellow'||typeof storage?.get!=='function'||typeof storage?.put!=='function')
  throw Error('A private booking room is required.');
 const confirmedScope=clone(scope);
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
   return execute(store=>({status:200,body:{success:true,created:store.initialize(confirmedScope,seed)}})).catch(()=>fail(503));
  },
  async run(input,identity){
   if(identity?.type!=='authenticated'||typeof identity.userId!=='string')return fail(403);
   if(input?.action==='checkout')return fail(503);
   return execute(async store=>{
    const route=createMemberSessionIsolatedGateway({scope:confirmedScope,clock,store,
     authenticate:async()=>({authenticated:true,accountId:identity.userId,
      tenantId:confirmedScope.tenantId,clubId:confirmedScope.clubId})});
    const response=await route(new Request('https://yellow.invalid/session',{
     method:'POST',body:JSON.stringify(input),
    }));
    return {status:response.status,body:await response.json()};
   }).catch(()=>fail(503));
  },
 });
}
