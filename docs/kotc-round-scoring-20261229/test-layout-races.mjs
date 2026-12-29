import assert from 'node:assert/strict';
process.env.KOTC_BROWSER_HARNESS='1';
const m=await import('./test-round-rehearsal.mjs');let n=0;const eq=(a,b)=>{assert.deepEqual(a,b);n++};
const raw=async(name,role,body)=>{const r=await m.api[name](new Request('https://isolated.invalid/'+name,{method:'POST',headers:{'content-type':'application/json','x-role':role},body:JSON.stringify({sessionId:'fixture',roundId:m.rr().id,expectedProposalRevision:1,expectedSessionRevision:m.s().revision,...body})}));return {status:r.status,body:await r.json()}};
const start=(map,mode='timed',id='start')=>raw('startKotcRound','host',{slotParticipantIds:map,scoringMode:mode,commandId:id});
const select=()=>raw('kotcCommand','admin',{commandType:'update_prestart_scoring_mode',scoringMode:'first_court_to_target',commandId:'select'});
const adjust=map=>raw('kotcCommand','admin',{commandType:'adjust_proposed_round',slotParticipantIds:map,commandId:'adjust'});
const layout=()=>m.all('KotcRoundSlot').map(s=>[s.id,s.participant_id]);
const swapped=()=>{const slots=m.all('KotcRoundSlot');return {[slots[0].id]:slots[2].participant_id,[slots[2].id]:slots[0].participant_id}};
const assertConsistent=()=>{for(const court of m.ms()){const slots=m.all('KotcRoundSlot').filter(s=>s.round_id===court.round_id&&s.ladder_court_rank===court.ladder_court_rank);eq(court.team_a_participant_ids,slots.filter(s=>s.team_side==='A').map(s=>s.participant_id));eq(court.team_b_participant_ids,slots.filter(s=>s.team_side==='B').map(s=>s.participant_id));}eq(m.rr().setup_write_id??null,null);eq(m.rr().setup_write_json??null,null)};
for(let i=0;i<30;i++){
 await m.seed(8,2);const before=layout(),map=swapped();
 const [a,b]=await Promise.all([start(map),select()]);
 eq([a.status,b.status].sort(),[200,409]);if(a.status===200){eq(m.rr().status,'started');eq(layout()[0][1],map[before[0][0]]);}else{eq(m.rr().status,'proposed');eq(layout(),before);}assertConsistent();
}
for(let i=0;i<30;i++){
 await m.seed(8,2);const map=swapped(),before=layout();const [a,b]=await Promise.all([start(map),adjust(map)]);
 eq([a.status,b.status].sort(),[200,409]);eq(layout()[0][1],map[before[0][0]]);eq(m.rr().status,a.status===200?'started':'proposed');assertConsistent();
}
for(const [entity,after] of [['KotcRoundSlot',false],['KotcMatch',false],['KotcRoundSlot',true],['KotcMatch',true]]){
 await m.seed(8,2);const map=swapped();
 m.injectFault(entity,(_,patch)=>!!patch.assignment_revision||!!patch.team_a_participant_ids,after);
 const first=await start(map);if(after){eq(first.status,200);assertConsistent();continue;}
 eq(first.status,409);eq(m.rr().status,'proposed');eq(typeof m.rr().setup_write_id,'string');eq((await select()).status,409);
 eq((await start(map,'timed','other-command')).status,409);
 const retry=await start(map);if(retry.status!==200)console.log('retry failure',entity,retry.body);eq(retry.status,200);eq(m.rr().status,'started');assertConsistent();
}
console.log('PASS',n,'layout race/recovery assertions (60 concurrent actual handler starts, format saves and layout edits; four child faults)');
for(let i=0;i<30;i++){
 await m.seed(8,2);const slots=m.all('KotcRoundSlot'),map=swapped();
 const lock=()=>raw('setKotcPairLock','admin',{participant1Id:slots[2].participant_id,participant2Id:slots[1].participant_id,locked:true,slotParticipantIds:map,commandId:'pair-lock'});
 const [a,b]=await Promise.all([start(map),lock()]);
 eq([a.status,b.status].sort(),[200,409]);assertConsistent();
}
await m.seed(8,2);const map=swapped();
m.injectFault('KotcMatch',(_,patch)=>!!patch.team_a_participant_ids);
eq((await start(map)).status,409);
const pub=await m.readPublic();eq(pub.current_round.setup_saving,true);eq(pub.current_matches.length,0);eq(pub.bench.length,0);eq('setup_write_json' in pub.current_round,false);
eq((await start(map)).status,200);eq((await m.readPublic()).current_matches.length,2);
console.log('PASS',n,'combined layout, pair lock races and public partial-layout hold assertions');
await m.seed(8,2);const adjMap=swapped();
m.injectFault('KotcMatch',(_,patch)=>!!patch.team_a_participant_ids);
eq((await adjust(adjMap)).status,409);eq(m.rr().status,'proposed');eq((await select()).status,409);
const recovered=await adjust(adjMap);if(recovered.status!==200)console.log('adjust recovery',recovered.body);eq(recovered.status,200);eq(m.rr().proposal_revision,2);assertConsistent();eq(m.all('KotcCommandLog').filter(x=>x.command_id==='adjust').length,1);
console.log('PASS',n,'combined layout and exact interrupted adjustment recovery assertions');
for(let i=0;i<20;i++){
 await m.seed(8,2);const map=swapped();
 const reset=()=>raw('endKotcSession','admin',{action:'reset_setup',commandId:'reset'});
 const [a,b]=await Promise.all([start(map),reset()]);
 eq([a.status,b.status].sort(),[200,409]);eq(m.rr().status,a.status===200?'started':'abandoned');eq(m.rr().setup_write_id??null,null);
}
console.log('PASS',n,'combined layout, pair, reset and recovery assertions');
