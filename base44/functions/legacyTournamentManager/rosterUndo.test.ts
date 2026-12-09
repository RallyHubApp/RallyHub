import {saveRehearsalReplacement,saveRehearsalReplacementUndo} from './rehearsalRoster.ts';
import {validateTournivalStateTransition as validate} from './tournivalStateValidation.ts';

const assert=(ok:unknown,message='Assertion failed')=>{if(!ok)throw Error(message);};
const equal=(a:unknown,b:unknown)=>assert(JSON.stringify(a)===JSON.stringify(b),JSON.stringify({a,b}));
const result={scoreA:11,scoreB:6,winner:'A'};
function sample(){
 const scope={tenant_id:'tenant-test',club_id:'club-test'};
 const tournament={id:'event',tenant_id:scope.tenant_id,host_club_id:scope.club_id};
 const players=['outgoing','a','b','c','d','e','f','g'];
 const replacements=Array.from({length:4},(_,i)=>({
  id:'target-'+i,round:i+1,order:0,courtNumber:1,teamA:[players[0],players[1]],teamB:[players[2],players[3]],
  status:i===0?'playing':'waiting',court:i===0?1:null,actualMatchStartedAt:null,revision:1
 }));
 const unaffected={id:'other',round:1,order:1,courtNumber:2,teamA:['d','e'],teamB:['f','g'],status:'completed',court:null,actualMatchStartedAt:100,revision:1,result};
 const state={rehearsal:true,numCourts:2,numRounds:4,playerIds:players,seedOrder:players,
  rounds:replacements.map(m=>({roundNumber:m.round,courts:m.round===1?[m,unaffected]:[m]})),
  matches:[...replacements,unaffected],results:{1:{2:result}},revision:5};
 const rows=players.map(playerId=>({id:'r-'+playerId,playerId,name:playerId,status:'confirmed',paymentStatus:'simulated',checkedIn:true}));
 const priorObserver={id:'reserved',playerId:'incoming',name:'Incoming player',status:'waitlisted',paymentStatus:'pending',checkedIn:false};
 const payload={state,rows:[...rows,priorObserver],checks:{other:'keep'}};
 let record={id:'record',tournament_id:'event',tenant_id:scope.tenant_id,revision:5,payload_json:JSON.stringify(payload)};
 let writes=0;
 const store={updateMany:async(criteria:any,{$set}:any)=>{
  if(criteria.id!==record.id||criteria.tournament_id!==record.tournament_id||criteria.tenant_id!==record.tenant_id||criteria.revision!==record.revision)return {updated:0};
  record={...record,...$set};writes++;return {updated:1};
 }};
 const entities={
  Player:{filter:async()=>[{...scope,id:'incoming',person_id:'member',status:'Active'}]},
  Person:{filter:async()=>[{tenant_id:scope.tenant_id,id:'member',full_name:'Incoming player'}]},
  ClubMembership:{filter:async()=>[{...scope,person_id:'member',membership_status:'active'}]}
 };
 const args=(more={})=>({store,entities,tournament,record,body:{expectedRevision:record.revision,outgoing:'outgoing',incoming:'incoming',...more},decode:JSON.parse,encode:JSON.stringify,validate});
 const read=()=>JSON.parse(record.payload_json);
 return {args,read,initial:payload,writes:()=>writes,mutate:(fn:(value:any)=>void)=>{const copy=read();fn(copy);record={...record,payload_json:JSON.stringify(copy)};}};
}
async function rejected(action:()=>Promise<unknown>,pattern:RegExp){
 let found=false;try{await action();}catch(e){found=pattern.test(String(e));}assert(found,'Expected rejection '+pattern);
}
Deno.test('undo restores the prior rehearsal roster and unplayed fixtures, not unrelated scores or checks',async()=>{
 const data=sample();
 await saveRehearsalReplacement(data.args());
 await saveRehearsalReplacementUndo(data.args());
 const after=data.read();
 equal(after.rows,data.initial.rows);
 equal(after.state.seedOrder,data.initial.state.seedOrder);
 equal(after.state.playerIds,data.initial.state.playerIds);
 equal(after.state.results,data.initial.state.results);
 equal(after.checks,data.initial.checks);
 for(const match of data.initial.state.matches){
   const current=after.state.matches.find((m:any)=>m.id===match.id);
   equal(current,{...match,revision:match.id==='other'?match.revision:match.revision+2});
 }
 assert(!('rosterUndoAttendance' in after));
 await rejected(()=>saveRehearsalReplacementUndo(data.args()),/no replacement/);
 equal(data.writes(),2);
});
Deno.test('undo refuses a started fixture, a newer roster operation or a stale revision',async()=>{
 const started=sample();await saveRehearsalReplacement(started.args());
 started.mutate((p:any)=>{p.state.matches[0].actualMatchStartedAt=500;});
 await rejected(()=>saveRehearsalReplacementUndo(started.args()),/already started/);
 equal(started.writes(),1);
 const later=sample();await saveRehearsalReplacement(later.args());
 later.mutate((p:any)=>p.state.rosterHistory.push({action:'late',playerId:'a'}));
 await rejected(()=>saveRehearsalReplacementUndo(later.args()),/no replacement/);
 equal(later.writes(),1);
 const stale=sample();await saveRehearsalReplacement(stale.args());
 await rejected(()=>saveRehearsalReplacementUndo(stale.args({expectedRevision:5})),/revision or scope changed/);
 equal(stale.writes(),1);
});
