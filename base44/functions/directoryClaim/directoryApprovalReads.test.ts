import { pendingDirectoryApprovals } from './directoryApprovalReads.ts';
import { directoryBusyResponse, directoryRetryAfter } from '../../shared/directoryRateLimit.ts';

function equal(a: unknown,b: unknown){
  if(JSON.stringify(a)!==JSON.stringify(b))throw Error('got '+JSON.stringify(a)+'; expected '+JSON.stringify(b));
}

Deno.test('one listing approval only reads the two pending queues',async()=>{
  const counts:string[]=[];
  const claims={filter:async(q:any)=>{counts.push('claims');equal(q,{status:'pending'});return []}};
  const requests={filter:async(q:any)=>{counts.push('requests');equal(q,{status:'pending'});return [{id:'request'}]}};
  const invites={filter:async()=>{throw Error('No invitation read required')}};
  equal(await pendingDirectoryApprovals({DirectoryClaim:claims,DirectoryListingRequest:requests,DirectoryClaimInvitation:invites},true),
    {claims:[],listingRequests:[{id:'request'}],invitations:[]});
  equal(counts,['claims','requests']);
});

Deno.test('pending claims retain relevant original invitation evidence without reading all records',async()=>{
  let inviteReads=0;
  const claims={filter:async()=>[{id:'claim-a',listing_slug:'listing-a'},{id:'claim-b',listing_slug:'listing-a'}]};
  const requests={filter:async()=>[]};
  const invites={filter:async(q:any)=>{inviteReads++;equal(q,{listing_slug:{$in:['listing-a']}});return [{listing_slug:'listing-a',status:'used'}]}};
  const rows=await pendingDirectoryApprovals({DirectoryClaim:claims,DirectoryListingRequest:requests,DirectoryClaimInvitation:invites},true);
  equal(("invitations" in rows?rows.invitations:null),[{listing_slug:'listing-a',status:'used'}]);
  equal(inviteReads,1);
  await pendingDirectoryApprovals({DirectoryClaim:claims,DirectoryListingRequest:requests,DirectoryClaimInvitation:invites});
  equal(inviteReads,1);
});

Deno.test('provider throttling preserves the wait and never becomes an empty approval queue',async()=>{
  const busy=new Error('Rate limit exceeded: entity_list allows 140 requests per 60s. Retry after 12s.');
  equal(directoryRetryAfter(busy),12);
  equal(directoryRetryAfter({response:{status:429,headers:{'retry-after':'9'}}}),9);
  equal(directoryRetryAfter({response:{status:429}}),60);
  equal(directoryRetryAfter(new Error('Other lookup error')),0);
  const response=directoryBusyResponse(12);
  equal(response.status,429);equal(response.headers.get('Retry-After'),'12');
  equal((await response.json()).code,'DIRECTORY_RATE_LIMIT');
  const claims={filter:async()=>{throw busy}};
  const requests={filter:async()=>[]};
  const error=await pendingDirectoryApprovals({DirectoryClaim:claims,DirectoryListingRequest:requests},true).catch(e=>e);
  equal(error,busy);
});
