import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../../base44/functions/membershipApplication/entry.ts',import.meta.url),'utf8');
const readBranch=source.slice(source.indexOf("if(action==='admin_list'){"),source.indexOf("if(action==='admin_create_invite'){"));
test('approval queue is scoped and read before optional checkout links',()=>{
 const approvals=readBranch.indexOf('entities.ClubAccessRequest.filter({...scope,');
 const checkout=readBranch.indexOf('await readApplicationCheckoutLinks(');
 assert.ok(approvals>=0&&checkout>approvals);
 assert.match(readBranch,/const scope=\{tenant_id:tenantId,club_id:clubId\}/);
 assert.doesNotMatch(readBranch,/PaymentRecord\.filter|first\([^)]*'PaymentRecord'/);
});
test('checkout throttling leaves the application and approval lists available',()=>{
 assert.match(readBranch,/catch\(error:any\)\{\s+if\(!membershipReadRateLimitResponse\(error\)\)throw error;\s+paymentLinksDeferred=true;/);
 assert.match(readBranch,/counts,pendingApprovals,approvedInvitations,applications:rows,paymentLinksDeferred/);
});
test('application count does not load the email brand kit and mutation responses retain their existing contract',()=>{
 assert.match(source,/const club=action==='admin_count'\?null:await clubBrand/);
 assert.match(source,/if\(\['admin_list','admin_count'\]\.includes\(action\)\)\{\s+const limited=membershipReadRateLimitResponse\(error\)/);
});
