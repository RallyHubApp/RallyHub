import {createApprovedBatchWake} from '../base44/functions/communicationsEngine/approvedBatchWake.ts';
const scope={kind:'tenant',tenantId:'qa_tenant',clubId:'qa_club'} as const;
const other={...scope,clubId:'qa_other'};
const wakeNonce='qa_verified_approval_wake_nonce_01';
const issue='2026-12-15T13:03:00Z',expires='2026-12-15T13:04:00Z';
const reference=Date.parse('2026-12-15T13:03:30Z');
const ids=['broadcast-1','urgent-1','urgent-2','broadcast-2'];
const grant={scope,batchId:'qa_batch',wakeNonce,origin:'committed_centre_approval_batch' as const,approvedAttemptIds:ids,issuedAt:issue,expiresAt:expires};
const rows=ids.map(id=>({id,scope,approvalBatchId:grant.batchId,status:'queued' as const,
 approvalMarker:id.startsWith('urgent')?'outbound_approved_priority_v1' as const:'outbound_approved_v1' as const}));
const req={scope,batchId:grant.batchId,wakeNonce};
const equal=(a:unknown,b:unknown)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(JSON.stringify([a,b]));};
const defer=()=>{let go!:()=>void;const wait=new Promise<void>(r=>go=r);return {wait,go};};
Deno.test('one scoped active lease, urgent first, one fair slot per lane, no caller-selected attempts',async()=>{
 const started=defer(),release=defer(),calls:string[][]=[];
 const wake=createApprovedBatchWake({
  now:()=>reference,resolveCommittedApprovalGrant:async()=>grant,loadApprovedJobs:async()=>rows,
  handOffToScopedWorker:async(_scope,ids)=>{calls.push([...ids]);started.go();await release.wait;}
 });
 const first=wake(req);
 await started.wait;
 equal((await wake(req)).state,'coalesced');
 equal((await wake({...req,scope:other})).state,'held');
 equal((await wake({...req,attemptIds:['injected']} as any)).state,'held');
 release.go();
 equal(await first,{state:'handed_off',count:2});equal(calls,[['urgent-1','broadcast-1']]);
});
Deno.test('expired, cross-scope, historical and excess rows cannot wake a dispatcher',async()=>{
 const variants=[
  {grant:null,rows},
  {grant:{...grant,approvedAttemptIds:['old-unapproved']},rows},
  {grant:{...grant,approvedAttemptIds:Array.from({length:9},(_,i)=>'too-many-'+i)},rows},
  {grant:{...grant,expiresAt:'2026-12-15T13:03:25Z'},rows},
  {grant:{...grant,scope:other},rows},
  {grant,rows:[{...rows[0],scope:other}]},
  {grant,rows:[{...rows[0],approvalMarker:'historical_queued'}]},
  {grant,rows:[rows[0],rows[0]]},
 ];
 for(const x of variants){
  const wake=createApprovedBatchWake({
   now:()=>reference,resolveCommittedApprovalGrant:async()=>x.grant,
   loadApprovedJobs:async()=>x.rows as any,
   handOffToScopedWorker:async()=>{throw Error('must not dispatch');}
  });
  equal((await wake(req)).state,'held');
 }
});
Deno.test('deadline never steals an in-flight lease; outcomes do not imply email delivery',async()=>{
 const started=defer(),release=defer(),expired=defer();
 const wake=createApprovedBatchWake({
  now:()=>reference,workBudgetMs:20,resolveCommittedApprovalGrant:async()=>grant,loadApprovedJobs:async()=>rows,
  handOffToScopedWorker:async(_scope,_ids,signal)=>{
    signal.addEventListener('abort',expired.go,{once:true});started.go();
    // Simulates a worker that refuses to settle until the harness releases it.
    await release.wait;
  }
 });
 const first=wake(req);
 await started.wait;await expired.wait;
 equal((await wake(req)).state,'coalesced');
 release.go();equal((await first).state,'handoff_unverified');
});
