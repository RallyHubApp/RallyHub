import test from 'node:test';
import assert from 'node:assert/strict';
import {validInterclubSafetyGrant as valid,practiceSafetyEvent as practice} from '../../base44/functions/clubSafety/competitionPolicy.mjs';
test('only active same-tenant Interclub hosts and organisers are allowed',()=>{
 const g={tenant_id:'a',status:'active',role:'event_host'};
 assert.ok(valid(g,'a','tournament'));
 for(const patch of [{tenant_id:'b'},{role:'scorer'},{role:'player'},{status:'revoked'},{starts_at:'2099-01-01'},{ends_at:'2000-01-01'},{ends_at:'bad'}])assert.ok(!valid({...g,...patch},'a','tournament'));
 assert.ok(valid({tenant_id:'a',role:'organiser',active:true},'a','organiser'));
 for(const role of ['scorer','display','player'])assert.ok(!valid({tenant_id:'a',role,active:true},'a','organiser'));
});
test('rehearsal, demo and KOTC sandbox flags prevent real incident writes',()=>{
 for(const marker of [{rehearsal:true},{demo_mode:true},{exclude_from_aggregates:true},{description:'RALLYHUB_KOTC_SANDBOX_V1'}])assert.ok(practice(marker));
 assert.ok(!practice({id:'live'}));
 assert.ok(!practice(null));
});
