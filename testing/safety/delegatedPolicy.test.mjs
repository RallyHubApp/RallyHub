import {test} from 'node:test';
import assert from 'node:assert/strict';
import {delegatedSafetyActor} from '../../base44/functions/clubSafety/delegatedPolicy.mjs';
const event={id:'e',tenant_id:'t',host_club_id:'c'},session={};
const link={id:'l',token_type:'host',tenant_id:'t',club_id:'c',tournament_id:'e',expires_at:'2030-01-01',safety_reporting_enabled:true};
test('explicit delegated safety grant is scoped and revocable',()=>{
 assert.equal(delegatedSafetyActor(link,event,session),'tournival-host:l');
 for(const patch of [{safety_reporting_enabled:false},{token_type:'player'},{club_id:'other'},{revoked_at:'2026-01-01'},{expires_at:'2020-01-01'}])assert.equal(delegatedSafetyActor({...link,...patch},event,session),null);
 assert.equal(delegatedSafetyActor(link,event,{rehearsal:true}),null);
});
