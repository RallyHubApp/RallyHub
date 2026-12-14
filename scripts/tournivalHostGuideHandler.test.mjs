import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
let fn,user,writes=0;
globalThis.Deno={env:{get:()=>undefined},serve:x=>{fn=x}};
const registrations=Array.from({length:15},(_,i)=>({player_id:'p'+i,registration_status:'confirmed',payment_status:'not_required'}));
const rehearsal=registrations.map(x=>({playerId:x.player_id,status:'confirmed',paymentStatus:'not_required',checkedIn:true}));
rehearsal.push({playerId:'test16',status:'confirmed',paymentStatus:'simulated',checkedIn:true});
globalThis.__fakeGuideSdk=()=>({auth:{me:async()=>user},asServiceRole:{entities:new Proxy({},{
 get:(_,key)=>({
   filter:async(q)=>key==='Tournament'?[{id:'sample',tenant_id:'tenant-test',host_club_id:'club-test',format:'Tournival'}]:
    key==='TournivalRegistration'?registrations:key==='TournamentRehearsal'?[{expires_at:'2099-12-01',payload_json:JSON.stringify({rows:rehearsal})}]:[],
   update:async()=>{writes++;throw Error('guide must not write')},
   updateMany:async()=>{writes++;throw Error('guide must not write')},
   create:async()=>{writes++;throw Error('guide must not write')}
 })
})}});
const {outputFiles}=await build({entryPoints:[fileURLToPath(new URL('../base44/functions/legacyTournamentManager/entry.ts',import.meta.url))],bundle:true,format:'esm',write:false,platform:'node',
 plugins:[{name:'mock-base44-sdk',setup(b){
 b.onResolve({filter:/^npm:/},()=>({path:'sdk',namespace:'guide-test'}));
 b.onLoad({filter:/.*/,namespace:'guide-test'},()=>({contents:'export const createClientFromRequest=()=>globalThis.__fakeGuideSdk();'}));
 }}]});
await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
async function proposed({rehearsal=false,planningPlayers=null}={}){
 const response=await fn(new Request('https://fictional.example.invalid/manager',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
  tournamentId:'sample',action:'tournival_setup_recommendation',rehearsal,planningPlayers,availableCourts:4,venueMinutes:90,changeoverMinutes:2,actualPlayers:99
 })}));return {status:response.status,...await response.json()};
}
test('real handler reads the scoped roster and yellow check-ins; it cannot change anything',async()=>{
 user={id:'host',role:'admin'};
 const a=await proposed();assert.equal(a.status,200);assert.equal(a.recommendation.actualPlayers,15);assert.equal(a.recommendation.primary,null);assert.equal(a.recommendation.fallback.kind,'kotc');
 const b=await proposed({rehearsal:true});assert.equal(b.recommendation.actualPlayers,16);assert.equal(b.recommendation.primary.playoffFormat,'compass');
 const c=await proposed({planningPlayers:16});assert.equal(c.recommendation.actualPlayers,15);assert.ok(c.recommendation.hypothetical);
 user={id:'member',role:'user',approval_status:'approved'};assert.equal((await proposed()).status,403);
 assert.equal(writes,0);
});

