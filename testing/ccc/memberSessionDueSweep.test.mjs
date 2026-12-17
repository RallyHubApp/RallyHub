import {test} from 'node:test';
import assert from 'node:assert/strict';
import {planDueRehearsalSessionChanges} from '../../src/lib/ccc/memberSessionDueSweep.mjs';
const scope={tenantId:'t',clubId:'c',rehearsalId:'r',mode:'yellow'};
const group={...scope,id:'g',active:true,personIds:['offered','payment','waiting']};
const fixture=()=>({...scope,id:'s',invitationGroupId:'g',eligiblePersonIds:group.personIds,capacity:2,feeMinor:700,currency:'EUR',holdMs:30,startsAt:400,revision:0,processed:[],outbox:[],
 rows:{offered:{personId:'offered',status:'offered',expiresAt:70},payment:{personId:'payment',status:'payment_due',expiresAt:70},
 waiting:{personId:'waiting',status:'waiting',queueOrder:1}}});
test('a due scan releases an expired offer to the next person but does not resell an unresolved payment',()=>{
 const s=fixture();
 assert.deepEqual(planDueRehearsalSessionChanges({sessions:[s],groups:[group]},scope,69),[]);
 const [result]=planDueRehearsalSessionChanges({sessions:[s],groups:[group]},scope,70);
 assert.deepEqual([result.expired,result.offered,result.paymentReview],[1,1,1]);
 assert.equal(result.next.rows.payment.status,'payment_review');
 assert.equal(result.next.rows.waiting.status,'offered');
 assert.equal(result.next.outbox[0].personId,'waiting');
 assert.deepEqual(planDueRehearsalSessionChanges({sessions:[result.next],groups:[group]},scope,70),[]);
});
test('no promotion when no longer eligible or when the session has started; other scope is ignored',()=>{
 const s=fixture();const closed={...group,personIds:['offered','payment']};
 assert.equal(planDueRehearsalSessionChanges({sessions:[s],groups:[closed]},scope,70)[0].offered,0);
 assert.equal(planDueRehearsalSessionChanges({sessions:[s],groups:[group]},scope,401)[0].offered,0);
 assert.deepEqual(planDueRehearsalSessionChanges({sessions:[{...s,clubId:'other'}],groups:[group]},scope,70),[]);
 assert.throws(()=>planDueRehearsalSessionChanges({sessions:[s],groups:[group]},{...scope,mode:'red'},70),/Yellow/);
});
