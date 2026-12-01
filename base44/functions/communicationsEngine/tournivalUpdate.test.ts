import {reasonForTournivalDelivery,validateTournivalDeliveryEligibility} from './tournivalEligibility.ts';
import {makeTournivalDeliveryKey} from './tournivalDelivery.ts';
const assert=(v:any)=>{if(!v)throw Error('Assertion failed')};
Deno.test('updates only confirmed real paid or complimentary players',()=>{
 for(const payment_status of ['paid','not_required'])assert(!reasonForTournivalDelivery('tournival_player_update',{registration_status:'confirmed',payment_status},null,false));
 for(const payment_status of ['pending','simulated','refunded'])assert(reasonForTournivalDelivery('tournival_player_update',{registration_status:'confirmed',payment_status},null,false));
 assert(reasonForTournivalDelivery('tournival_player_update',{registration_status:'confirmed',payment_status:'paid',rehearsal:true},null,false));
 assert(reasonForTournivalDelivery('tournival_player_update',{registration_status:'withdrawn',payment_status:'paid'},null,false));
});
Deno.test('update keys isolate event, operation, recipient and channel',()=>{
 const a={tenantId:'tenant',eventId:'mon',purpose:'tournival_player_update',recipientId:'update:reg:op',channel:'email'};
 const k=makeTournivalDeliveryKey(a);assert(k===makeTournivalDeliveryKey(a));
 for(const patch of [{eventId:'thu'},{recipientId:'update:reg:op2'},{recipientId:'update:reg2:op'},{channel:'whatsapp'}])assert(k!==makeTournivalDeliveryKey({...a,...patch}));
});
Deno.test('delivery guard rejects registration from another tournament',async()=>{
 const b={asServiceRole:{entities:{Tournament:{filter:async()=>[{id:'mon',format:'Tournival'}]},TournivalRegistration:{filter:async(q:any)=>q.tournament_id==='thu'?[{registration_status:'confirmed',payment_status:'paid'}]:[]}}}};
 const r=await validateTournivalDeliveryEligibility(b,{tenantId:'tenant',clubId:'club',campaign:{source_record_id:'mon',purpose:'tournival_player_update'},recipient:{source_record_id:'update:reg:op'}});
 assert(!r.eligible);
});
