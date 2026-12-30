import {strict as assert} from 'node:assert';
import {manageCrossFormatUat} from './crossFormatLifecycle.ts';
const match={identifier:'RH-X-6_event1_m1',matchDate:'2026-12-30',event:'Test',location:'Court',bracket:'Round Robin',format:'DOUBLES',matchType:'RALLY',matchSource:'PARTNER',matchPlayType:'TOURNAMENT',matchCompletionType:'COMPLETED',teamA:{player1:'ABC000',player2:'ABC001',game1:11},teamB:{player1:'ABC002',player2:'ABC003',game1:8}};
function setup(){
 const row:any={id:'row1',identifier:match.identifier,status:'submitted',match_code:'1234567890',last_action_at:'2026-12-30T12:00:00Z'};
 const calls:any[]=[];
 const ledger={updateMany:async(q:any,patch:any)=>{if(Object.entries(q).some(([k,v])=>row[k]!==v))return {updated:0};Object.assign(row,patch.$set);return {updated:1};},update:async(_id:string,p:any)=>Object.assign(row,p)};
 const b:any={asServiceRole:{entities:{DuprUatSubmission:ledger}}};
 const deps:any={preflight:async()=>Response.json({ready:true,accounts:[{slot:'brian',clubAdmin:true,duprId:'ABC000'},...['ABC001','ABC002','ABC003'].map(duprId=>({duprId}))]}),token:async()=> 'test',
  request:async(url:string,opts:any)=>{calls.push({url,opts});return {status:'SUCCESS'};}};
 return {row,calls,b,deps};
}
for(const op of ['update','delete'] as const)Deno.test('guarded '+op+' uses exact acknowledged code',async()=>{
 const x=setup(),result=await manageCrossFormatUat(x.b,{role:'admin'},op==='update'?match:null,{...x.row},op,x.deps);
 assert.equal(result.status,200);assert.equal(x.calls.length,1);assert.equal(x.row.status,op==='update'?'updated':'deleted');
 assert.equal((await manageCrossFormatUat(x.b,{role:'admin'},match,{...x.row,status:'needs_reconciliation'},op,x.deps)).status,409);
});
Deno.test('uncertain provider response prevents blind retry',async()=>{
 const x=setup(),old={...x.row};x.deps.request=async()=>{throw Error('timeout')};
 assert.equal((await manageCrossFormatUat(x.b,{role:'admin'},match,old,'update',x.deps)).status,502);
 assert.equal(x.row.status,'needs_reconciliation');
 assert.equal((await manageCrossFormatUat(x.b,{role:'admin'},match,old,'update',x.deps)).status,409);
});
Deno.test('unauthorised and unverified users cannot change provider results',async()=>{
 const x=setup();assert.equal((await manageCrossFormatUat(x.b,{role:'user'},match,x.row,'delete',x.deps)).status,403);
 x.deps.preflight=async()=>Response.json({ready:false});
 assert.equal((await manageCrossFormatUat(x.b,{role:'admin'},match,x.row,'update',x.deps)).status,403);
 assert.equal(x.calls.length,0);assert.equal(x.row.status,'submitted');
});
