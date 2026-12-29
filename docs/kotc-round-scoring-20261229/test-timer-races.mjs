import assert from 'node:assert/strict';
process.env.KOTC_BROWSER_HARNESS='1';
const m=await import('./test-round-rehearsal.mjs');let n=0;const eq=(a,b)=>{assert.deepEqual(a,b);n++};
const raw=async(name,role,body)=>{const r=await m.api[name](new Request('https://isolated.invalid/'+name,{method:'POST',headers:{'content-type':'application/json','x-role':role},body:JSON.stringify({sessionId:'fixture',roundId:m.rr().id,expectedProposalRevision:1,expectedSessionRevision:m.s().revision,...body})}));return {status:r.status,body:await r.json()}};
const timer=(action,role='host',remainingSeconds=420)=>raw('kotcTimer',role,{action,remainingSeconds});
for(let i=0;i<30;i++){
 await m.seed(4,1);eq((await raw('startKotcRound','host',{slotParticipantIds:{},scoringMode:'timed',commandId:'start'})).status,200);
 const initial=m.s().timer_state_json??null;eq((await timer('get')).status,200);eq(m.s().timer_state_json??null,initial);
 eq((await timer('start')).status,200);const before=m.s().timer_state_json;
 const [a,b]=await Promise.all([timer('pause'),timer('reset','admin')]);
 eq([a.status,b.status].sort(),[200,409]);eq(JSON.parse(m.s().timer_state_json).roundId,m.rr().id);
 const saved=m.s().timer_state_json;eq((await timer('get')).status,200);eq(m.s().timer_state_json,saved);
 eq((await timer('get','player')).status,403);
}
for(const after of [false,true]){
 await m.seed(4,1);eq((await raw('startKotcRound','host',{slotParticipantIds:{},scoringMode:'timed',commandId:'start'})).status,200);
 m.injectFault('KotcSession',(_,patch)=>!!patch.timer_state_json,after);
 const r=await timer('start');eq(r.status,after?200:409);if(after)eq(JSON.parse(m.s().timer_state_json).running,true);else eq(m.s().timer_state_json??null,null);
}
console.log('PASS',n,'timer read-only polling, competing controls, role restrictions and lost acknowledgement assertions');
