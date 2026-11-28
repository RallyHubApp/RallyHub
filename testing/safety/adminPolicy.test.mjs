import {test} from 'node:test';
import assert from 'node:assert/strict';
import {adminPayload} from '../../base44/functions/clubSafety/adminPolicy.mjs';
test('guidance cannot self approve or inject scope',()=>{const r=adminPayload('SafetyGuidance',{topic:'Fictional',content:'Draft',source_url:'https://example.org',status:'approved',tenant_id:'other',reviewed_by:'fake'});assert.equal(r.status,'draft');assert.equal(r.tenant_id,undefined);assert.equal(r.reviewed_by,undefined)});
test('stock rejects negative or fractional quantities',()=>{for(const quantity of [-1,1.5])assert.throws(()=>adminPayload('SafetyKitItem',{kit_id:'kit',item_name:'item',quantity,minimum_quantity:2,expiry:''}))});
test('incident records cannot be overwritten through configuration',()=>assert.throws(()=>adminPayload('SafetyIncident',{})));
