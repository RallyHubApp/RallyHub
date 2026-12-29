import assert from 'node:assert/strict';process.env.KOTC_BROWSER_HARNESS='1';
const m=await import('./test-round-rehearsal.mjs');let n=0;const eq=(a,b)=>{assert.deepEqual(a,b);n++};
const raw=async(name,role,body)=>{const r=await m.api[name](new Request('https://isolated.invalid/'+name,{method:'POST',headers:{'content-type':'application/json','x-role':role},body:JSON.stringify({sessionId:'fixture',roundId:m.rr().id,expectedProposalRevision:Number(m.rr().proposal_revision),expectedSessionRevision:m.s().revision,...body})}));return {status:r.status,body:await r.json()}};
const recover=(role='host',id=m.rr().setup_write_id)=>raw('kotcCommand',role,{commandType:'recover_legacy_proposal',commandId:'recovery',expectedHoldId:id});
const layout=()=>m.all('KotcRoundSlot').map(x=>[x.id,x.participant_id]);const matchLayout=()=>m.ms().map(x=>[x.id,x.team_a_participant_ids,x.team_b_participant_ids]);
const start=()=>raw('startKotcRound','host',{slotParticipantIds:{},scoringMode:'first_court_to_target',commandId:'start'});
for(const after of [false,true]){
 await m.seed(8,2);const slots=m.all('KotcRoundSlot'),before=layout(),beforeMatch=matchLayout();
 const map={[slots[0].id]:slots[2].participant_id,[slots[2].id]:slots[0].participant_id};
 m.injectFault('KotcMatch',(_,x)=>!!x.team_a_participant_ids,after);
 const failed=await raw('setKotcPairLock','host',{participant1Id:slots[2].participant_id,participant2Id:slots[1].participant_id,locked:true,slotParticipantIds:map,commandId:'pair-lock'});
 eq(failed.status,500);eq(JSON.parse(m.rr().setup_write_json).failed,true);eq((await start()).status,409);eq((await recover('player')).status,403);eq((await recover('host','bad')).status,409);
 const recovered=await recover();if(recovered.status!==200)console.log(recovered);eq(recovered.status,200);eq(recovered.body.reviewRequired,true);eq(m.rr().setup_write_id??null,null);if(!after){eq(recovered.body.restoredLayout,true);eq(layout(),before);eq(matchLayout(),beforeMatch);}else eq(recovered.body.restoredLayout,false);
 eq((await start()).status,200);
}
await m.seed(9,2);const before=layout(),beforeMatch=matchLayout();const outgoing=m.all('KotcRoundSlot')[0].participant_id, incoming=m.all('KotcSessionParticipant').find(p=>!before.some(x=>x[1]===p.id)).id;
m.injectFault('KotcRoundSlot',(_,x)=>!!x.participant_id);
const failed=await raw('kotcCommand','host',{commandType:'replace_proposed_player',commandId:'replace',outgoingParticipantId:outgoing,incomingParticipantId:incoming});
eq(failed.status,500);eq(JSON.parse(m.rr().setup_write_json).failed,true);
m.injectFault('KotcMatch',(_,x)=>!!x.team_a_participant_ids);
eq((await recover('admin')).status,409);eq(JSON.parse(m.rr().setup_write_json).restoreLayout,true);
eq((await recover('admin')).status,200);eq(layout(),before);eq(matchLayout(),beforeMatch);eq((await start()).status,200);
console.log('PASS',n,'confirmed legacy partial-pair and surgical substitution recovery, permission, retry and unstarted scoring guards');
