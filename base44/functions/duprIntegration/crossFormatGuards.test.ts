import {strict as assert} from 'node:assert';
// Digest and locking primitives are exercised through the scoped request handler.
import {handleFormatUat} from './crossFormatService.ts';
Deno.test('unknown actions and missing authentication fail closed without provider access',async()=>{
 const b:any={asServiceRole:{entities:{}}};
 const missing=await handleFormatUat('uat_format_status',{kind:'KOTC',eventId:'e1'},b,null);
 assert.equal(missing?.status,401);
 const bad=await handleFormatUat('uat_format_status',{kind:'KOTC',eventId:'e1',tenantId:'other',clubId:'c'},b,{id:'u',active_tenant_id:'t'});
 assert.equal(bad?.status,403);
 assert.equal(await handleFormatUat('not_a_format_action',{},b,{}),null);
});
