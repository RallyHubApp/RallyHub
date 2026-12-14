import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
const env=new Map([['SAFETY_COMPETITION_WRITES_ENABLED','true']]);
let handle,mock;
globalThis.Deno={env:{get:key=>env.get(key)},serve:fn=>{handle=fn;}};
globalThis.__fakeIncidentSdk=()=>mock;
const {outputFiles}=await build({
  entryPoints:[fileURLToPath(new URL('../../base44/functions/clubSafety/entry.ts',import.meta.url))],
  bundle:true,format:'esm',write:false,platform:'node',
  plugins:[{name:'fictional-safety-fixture',setup(b){
    b.onResolve({filter:/^npm:/},()=>({path:'sdk',namespace:'test-fixture'}));
    b.onLoad({filter:/.*/,namespace:'test-fixture'},()=>({contents:'export const createClientFromRequest=()=>globalThis.__fakeIncidentSdk();'}));
  }}]
});
await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const scope={tenant_id:'tenant-test',club_id:'club-test'};
const host={id:'host-test',active_tenant_id:scope.tenant_id,active_club_id:scope.club_id,approval_status:'approved'};
const admin={...host,id:'admin-test'};
const sample={type:'near_miss',description:'Fictional practice record for automated software tests.',people:[],actions:'None',outcome:'None',witnesses:'',supplies:'',operationId:'fixture-operation-01'};
function fixture({user=host,venue=true,profile=null,practice=false,interclubPractice=false,hostGrant=true,interclubGrant=true}={}){
 const store={
   Venue:venue?[{...scope,id:'venue-test',name:'Test venue'}]:[],
   SafetyVenueProfile:profile?[{...scope,...profile,venue_id:'venue-test'}]:[],
   KotcSession:[{...scope,id:'kotc-test',tournament_id:'parent-kotc',...(practice?{demo_mode:true}:{})}],
   Tournament:[
     {tenant_id:scope.tenant_id,host_club_id:scope.club_id,id:'parent-kotc',format:'King of the Court',...(venue?{venue_id:'venue-test'}:{})},
     {tenant_id:scope.tenant_id,host_club_id:scope.club_id,id:'parent-cup',format:'Club Challenge',...(venue?{venue_id:'venue-test'}:{})},
   ],
   KotcSessionAccess:hostGrant?[{...scope,session_id:'kotc-test',user_id:host.id,status:'active',role:'session_host'}]:[],
   ClubChallengeEvent:[{tenant_id:scope.tenant_id,host_club_id:scope.club_id,id:'interclub-test',tournament_id:'parent-cup'}],
   TournamentUserAccess:interclubGrant?[{tenant_id:scope.tenant_id,user_id:host.id,tournament_id:'parent-cup',status:'active',role:'event_host'}]:[],
   ClubChallengeAudit:interclubPractice?[{tenant_id:scope.tenant_id,challenge_event_id:'interclub-test',action:'practice_roster_loaded'}]:[],
   ClubChallengeParticipant:[],
   ClubChallengeScorer:[],
   ClubUserAccess:[{...scope,user_id:admin.id,status:'active',permission_bundle:'club_admin'}],
   TenantUserAccess:[],
   SafetyIncident:[],
 };
 const writes=[];
 const matches=(row,q)=>Object.entries(q).every(([k,v])=>row[k]===v);
 mock={auth:{me:async()=>user},asServiceRole:{entities:new Proxy({},{
   get:(_target,key)=>({
     filter:async(q)=>{if(!Array.isArray(store[key]))throw Error('Unexpected fixture table '+String(key));return store[key].filter(x=>matches(x,q));},
     create:async(row)=>{assert.equal(key,'SafetyIncident');const copy={...row,id:'fixture-'+(store[key].length+1)};store[key].push(copy);writes.push('reserve');return copy;},
     updateMany:async(q,patch)=>{assert.equal(key,'SafetyIncident');const records=store[key].filter(x=>matches(x,q));for(const row of records)Object.assign(row,patch.$set);if(records.length)writes.push('submit');return {success:true,updated:records.length};}
   })
 })}};
 return {store,writes};
}
async function request(source,action,fields={}){
 const sessionId=source==='kotc'?'kotc-test':'interclub-test';
 const res=await handle(new Request('https://fictional.example.invalid/clubSafety',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({source,sessionId,action,...fields})}));
 return {status:res.status,...await res.json()};
}
for(const source of ['kotc','interclub']) test(source+' authorised host can validate and submit without a venue safety profile',async()=>{
 const {store,writes}=fixture();
 const payload={...sample,incidentAt:new Date().toISOString(),venue_id:'not-from-the-server'};
 const context=await request(source,'context');
 assert.equal(context.venue.id,'venue-test');assert.equal(context.profile,null);
 assert.equal((await request(source,'validate',payload)).submissionEnabled,true);
 assert.deepEqual(writes,[]);
 const slot=await request(source,'reserve',payload);
 assert.equal(slot.success,true);
 const report=await request(source,'submit',{...payload,slotId:slot.slotId});
 assert.equal(report.success,true);assert.equal(store.SafetyIncident[0].venue_id,'venue-test');
 assert.equal(store.SafetyIncident[0].session_id,source==='kotc'?'kotc-test':'interclub-test');
 const retry=await request(source,'submit',{...payload,slotId:slot.slotId});
 assert.equal(retry.duplicate,true);assert.deepEqual(writes,['reserve','submit']);
 assert.equal((await request(source,'event_reports')).status,403);
 mock.auth.me=async()=>admin;
 const view=await request(source,'event_reports');
 assert.equal(view.rows.length,1);assert.equal(view.rows[0].id,report.id);
});
test('a report can be attached to a genuinely unlinked venue without trusting client venue ID',async()=>{
 const {store}=fixture({venue:false});
 const payload={...sample,incidentAt:new Date().toISOString(),venue_id:'fake-venue'};
 const slot=await request('kotc','reserve',payload);
 assert.equal(slot.status,200);
 assert.equal((await request('kotc','submit',{...payload,slotId:slot.slotId})).success,true);
 assert.equal(store.SafetyIncident[0].session_id,'kotc-test');
 assert.ok(!('venue_id' in store.SafetyIncident[0]));
});
test('members without a host grant and practice routes cannot reserve or submit',async()=>{
 for(const [source,opts,status] of [['kotc',{hostGrant:false},403],['interclub',{interclubGrant:false},403],['kotc',{practice:true},409],['interclub',{interclubPractice:true},409]]){
  const {writes}=fixture(opts);
  for(const action of ['validate','reserve','submit'])assert.equal((await request(source,action,{...sample,incidentAt:new Date().toISOString()})).status,status);
  assert.deepEqual(writes,[]);
 }
});
test('reporting toggle and emergency brake do not expose emergency details or allow inventory changes',async()=>{
 const {writes}=fixture({profile:{verified_at:'2026-01-01',eircode:'not signed off'}});
 const payload={...sample,incidentAt:new Date().toISOString()};
 assert.equal((await request('kotc','context')).profile,null);
 assert.equal((await request('kotc','validate',{...payload,stockItems:[{itemId:'demo-stock',quantity:1}]})).status,409);
 env.set('SAFETY_WRITES_ENABLED','false');
 try{assert.equal((await request('kotc','validate',payload)).submissionEnabled,false);
  assert.equal((await request('kotc','reserve',payload)).status,409);
 }finally{env.delete('SAFETY_WRITES_ENABLED');}
 assert.deepEqual(writes,[]);
});

