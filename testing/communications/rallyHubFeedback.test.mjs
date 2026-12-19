import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {openMemberSessionSqliteBackend} from '../ccc/memberSessionSqliteBackend.mjs';
import {createRallyHubFeedbackGateway} from '../../base44/shared/rallyHubFeedbackGateway.mjs';

const scope={tenantId:'tenant',clubId:'club',realm:'private',mode:'yellow'};
const radio=(label,type='single_choice')=>({label,type,required:true,options:['Yes','No']});
function setup(t){
 const dir=mkdtempSync(join(tmpdir(),'rh-feedback-')),file=join(dir,'feedback.sqlite');
 let backend=openMemberSessionSqliteBackend(file);
 t.after(()=>{backend.close();rmSync(dir,{recursive:true,force:true})});
 const runtime={now:20,audience:['a','b','c']};
 function route(s=scope){
  const gateway=createRallyHubFeedbackGateway({scope:s,backend,clock:()=>runtime.now,authorize:async request=>{
   const id=request.headers.get('x-user');
   return {authenticated:true,...s,accountId:id,personId:id,canManageFeedback:id==='admin',
    canVote:['a','b','c'].includes(id),audiencePersonIds:runtime.audience};
  }});
  return async (kind,id,type,data={})=>{
   const r=await gateway(new Request('https://yellow.example.test/feedback',{method:'POST',
    headers:{'x-user':id},body:JSON.stringify({action:'rallyhub_'+kind,type,...data})}));
   return {http:r.status,...await r.json()};
  };
 }
 return {route,runtime,restart:()=>{backend.close();backend=openMemberSessionSqliteBackend(file);}};
}

test('standalone multi-question poll: choice-only answers, private ballots, changes and club isolation',async t=>{
 const f=setup(t);let send=f.route();
 const fields={title:'Club preferences',questions:[radio('Morning?'),radio('Any of these?', 'multiple_choice')],
  resultsVisibility:'after_vote',operationId:'create'};
 assert.equal((await send('poll','b','create',fields)).http,404);
 assert.equal((await send('poll','admin','create',{...fields,operationId:'not-text',questions:[{type:'text',label:'Text'}]})).status,'invalid_questions');
 const id=(await send('poll','admin','create',fields)).item.id;
 assert.deepEqual((await send('poll','a','list')).items,[]);
 assert.equal((await send('poll','admin','open',{itemId:id,operationId:'open',revision:0})).item.status,'open');
 const ballot=(u,op,rev,answers)=>send('poll',u,'answer',{itemId:id,operationId:op,ballotRevision:rev,answers});
 assert.equal((await ballot('a','bad',0,{q1:['o1','o2'],q2:['o1']})).status,'invalid_answers');
 const [a,b]=await Promise.all([ballot('a','a',0,{q1:['o1'],q2:['o1','o2']}),ballot('b','b',0,{q1:['o2'],q2:['o1']})]);
 assert.deepEqual([a.http,b.http],[200,200]);
 assert.equal((await ballot('a','edit',1,{q1:['o2'],q2:['o1']})).item.results.questions[0].counts[1].votes,2);
 assert.equal((await ballot('a','edit',1,{q1:['o2'],q2:['o1']})).status,'already_saved');
 assert.equal((await ballot('a','stale',1,{q1:['o1'],q2:['o2']})).http,409);
 f.restart();send=f.route();
 assert.deepEqual((await send('poll','a','list')).items[0].answers,{q1:['o2'],q2:['o1']});
 assert.equal(Object.hasOwn((await send('poll','c','list')).items[0],'results'),false);
 assert.equal((await send('poll','a','withdraw',{itemId:id,operationId:'withdraw',ballotRevision:2})).item.submitted,false);
 assert.deepEqual((await f.route({...scope,tenantId:'tennis'})('poll','a','list')).items,[]);
 assert.deepEqual((await f.route({...scope,clubId:'sister-club'})('poll','a','list')).items,[]);
 assert.doesNotMatch(JSON.stringify((await send('poll','admin','list')).items),/recipient_person_ids|accountId|submitted_at|ballots/);
});
test('survey: full responses, per-question metrics, and written feedback limited to managers',async t=>{
 const {route,runtime}=setup(t);const send=route();
 const created=await send('survey','admin','create',{operationId:'new',title:'Club feedback',resultsVisibility:'closed_only',closesAt:60,
  questions:[radio('Was the lesson useful?'),{label:'What should change?',type:'text',required:false}]});
 const id=created.item.id;
 await send('survey','admin','open',{itemId:id,operationId:'open',revision:0});
 assert.equal((await send('survey','a','answer',{itemId:id,operationId:'invalid',ballotRevision:0,answers:{q2:'No choice'}})).status,'invalid_answers');
 await send('survey','a','answer',{itemId:id,operationId:'first',ballotRevision:0,answers:{q1:['o1'],q2:'Add a beginner group.'}});
 await send('survey','b','answer',{itemId:id,operationId:'second',ballotRevision:0,answers:{q1:['o2']}});
 const admin=(await send('survey','admin','list')).items[0].results;
 assert.deepEqual([admin.invited,admin.responses,admin.completionRate],[3,2,66.7]);
 assert.deepEqual(admin.questions[0].counts.map(c=>c.percent),[50,50]);
 assert.deepEqual(admin.questions[1],{id:'q2',answered:1,skipped:1,written:['Add a beginner group.']});
 assert.equal(Object.hasOwn((await send('survey','b','list')).items[0],'results'),false);
 runtime.now=60;
 const member=(await send('survey','b','list')).items[0];
 assert.equal(member.status,'closed');assert.equal(member.results.responses,2);
 assert.doesNotMatch(JSON.stringify(member),/beginner group|written|recipient_person_ids|ballots/);
 assert.equal((await send('survey','a','withdraw',{itemId:id,operationId:'late',ballotRevision:1})).http,404);
 runtime.audience=['a','c'];
 assert.deepEqual((await send('survey','b','list')).items,[]);
});
