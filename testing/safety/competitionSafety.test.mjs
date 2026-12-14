import test from 'node:test';
import assert from 'node:assert/strict';
import {validInterclubSafetyGrant as valid,practiceSafetyEvent as practice,competitionSafetyWritesEnabled as enabled,verifiedCompetitionVenue as verified} from '../../base44/functions/clubSafety/competitionPolicy.mjs';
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

test('competition writes require separate explicit opt-in and obey the emergency brake',()=>{
 assert.ok(enabled('true',undefined));
 assert.ok(enabled('true','true'));
 assert.ok(!enabled('true','false'));
 assert.ok(!enabled(undefined,'true'));
 assert.ok(!enabled('false','true'));
});
test('displayed venue emergency details require sign-off, not merely a venue ID',()=>{
 assert.ok(verified({verified_at:'2026-12-10',verified_by:'verifier'}));
 for(const profile of [null,{}, {verified_at:'2026-12-10'}, {verified_at:'invalid',verified_by:'verifier'}])assert.ok(!verified(profile));
});
