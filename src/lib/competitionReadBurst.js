import {ENGINE,formats,eligible,exactOne,nativeDirectory} from './competitionReleaseAuthority.js';
import {unpack,view} from './competitionReleaseService.js';
const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v);
const time=(r,now)=>r?.status==='active'&&(!r.starts_at||Number.isFinite(Date.parse(r.starts_at))&&Date.parse(r.starts_at)<=now)&&(!r.ends_at||Number.isFinite(Date.parse(r.ends_at))&&Date.parse(r.ends_at)>now);
const fail=(status,error)=>({status,body:{success:false,error}});
const ok=body=>({status:200,body:{success:true,...body}});
const unique=xs=>[...new Set(xs)];
const exact=(xs)=>xs.length===1?xs[0]:null;
const match=(r,q)=>Object.entries(q).every(([k,v])=>r?.[k]===v);
const deny=()=>fail(403,'Verified club access required.');
const scopedFilter=async(table,q,keyField,ids,max)=>{
 if(!ids.length)return [];
 const rows=await table.filter({...q,[keyField]:{$in:ids}},'id',max);
 if(!Array.isArray(rows)||rows.length>=max||new Set(rows.map(r=>r.id)).size!==rows.length||rows.some(r=>!match(r,q)||!ids.includes(r[keyField])))throw Error('Incomplete scoped read inventory');
 return rows;
};
export function validBurstCaller(u,s){
 return key(u?.id)&&key(s?.tenant_id)&&key(s?.club_id)&&key(s?.tournament_id)&&u.active_tenant_id===s.tenant_id&&u.active_club_id===s.club_id&&(u.role==='admin'||u.approval_status==='approved');
}
export async function competitionReadBurst({e,users,scope,clock=Date.now,rehearsal=false}){
 if(!Array.isArray(users)||users.length<1||users.length>32)return [];
 const out=new Array(users.length).fill(null),good=users.map((u,i)=>validBurstCaller(u,scope)?i:null).filter(i=>i!==null);
 for(let i=0;i<users.length;i++)if(!good.includes(i))out[i]=deny();
 if(!good.length)return out;
 try{
  const tq={id:scope.tournament_id,tenant_id:scope.tenant_id,host_club_id:scope.club_id};
  const tournament=await exactOne(e.Tournament,tq);
  if(!tournament||tournament.competition_engine!==ENGINE||!formats.includes(tournament.format)){for(const i of good)out[i]=fail(404,'Native competition not available.');return out;}
  if(tournament.status==='Cancelled'){for(const i of good)out[i]=fail(409,'Competition is cancelled.');return out;}
  const now=clock(),ids=unique(good.filter(i=>users[i].role!=='admin').map(i=>users[i].id));
  // One fresh canonical batch per burst; no cached grant or Person link is reused in another read.
  const [policy,row,grants,eventGrants]=await Promise.all([
    exactOne(e.TenantAccessPolicy,{tenant_id:scope.tenant_id}),
    exactOne(e.CompetitionSession,scope),
    scopedFilter(e.ClubUserAccess,{tenant_id:scope.tenant_id,club_id:scope.club_id},'user_id',ids,501),
    scopedFilter(e.TournamentUserAccess,{tenant_id:scope.tenant_id,tournament_id:scope.tournament_id},'user_id',ids,321)
  ]);
  const contexts=new Map(),participant=[];
  for(const i of good){
   const u=users[i],ctx={scope,tournament};
   if(u.role==='admin'){contexts.set(i,{...ctx,role:'admin'});continue;}
   if(policy&&policy.enforcement_mode!=='legacy_full_access'){out[i]=fail(403,'Competition entitlement requires review.');continue;}
   const gs=grants.filter(g=>g.user_id===u.id),g=exact(gs.filter(g=>time(g,now)));
   if(gs.some(g=>['suspended','revoked'].includes(g.status))||!g){out[i]=deny();continue;}
   if(g.permission_bundle==='club_admin'&&u.active_club_role==='club_admin'){contexts.set(i,{...ctx,role:'admin'});continue;}
   const hs=eventGrants.filter(h=>h.user_id===u.id);
   if(hs.some(h=>['suspended','revoked'].includes(h.status))){out[i]=deny();continue;}
   if(hs.filter(h=>h.tournament_club_id===scope.club_id&&time(h,now)&&['event_host','event_manager'].includes(h.role)).length===1){contexts.set(i,{...ctx,role:'host'});continue;}
   if(g.permission_bundle!=='member'||g.relationship_type!=='member'||!key(g.person_id)||!key(g.player_id)){out[i]=deny();continue;}
   participant.push({i,u,g,ctx});
  }
  const pids=unique(participant.map(x=>x.g.person_id)),playerIds=unique(participant.map(x=>x.g.player_id));
  const [people,players]=await Promise.all([
   scopedFilter(e.Person,{tenant_id:scope.tenant_id},'id',pids,33),
   scopedFilter(e.Player,{tenant_id:scope.tenant_id,club_id:scope.club_id},'id',playerIds,33)
  ]);
  for(const {i,u,g,ctx} of participant){
   const p=exact(people.filter(p=>p.id===g.person_id&&p.linked_user_id===u.id)),player=exact(players.filter(p=>p.id===g.player_id&&p.person_id===g.person_id));
   if(!p||!player||!eligible(player)){out[i]=deny();continue;}
   contexts.set(i,{...ctx,role:'player',playerId:player.id,personId:p.id});
  }
  const state=row&&contexts.size?await unpack(row,{scope,tournament}):null;
  const directory=state&&!state.state&&[...contexts.values()].some(x=>x.role!=='player')?await nativeDirectory(e,scope):null;
  await Promise.all([...contexts].map(async([i,ctx])=>{
   try{out[i]=ok(await view(e,ctx,row,{rehearsal,unpacked:state,directory}));}
   catch(err){out[i]=err.known?fail(err.status,err.message):fail(503,'Competition unavailable.');}
  }));
  return out.map(x=>x??deny());
 }catch(err){for(const i of good)if(!out[i])out[i]=err.known?fail(err.status,err.message):fail(503,'Competition temporarily unavailable. Refresh after a short pause.');return out;}
}
export async function competitionReadRoomId(scope){
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(['rallyhub-scoped-competition-read-burst-v1',scope.tenant_id,scope.club_id,scope.tournament_id])));
 const a=Array.from(new Uint8Array(digest).slice(0,16),x=>x.toString(16).padStart(2,'0')).join('');return a.slice(0,8)+'-'+a.slice(8,12)+'-'+a.slice(12,16)+'-'+a.slice(16,20)+'-'+a.slice(20,32);
}
// Per-event request coalescing for 150ms. This is NOT a cached authorization:
// every batch gets fresh source and exact grants; separate scopes never merge.
export function makeReadBurstQueue(run,{delay=400,max=32,maxPending=128}={}){
 const queues=new Map();
 return (scope,user)=>{
  if(!validBurstCaller(user,scope))return Promise.resolve(deny());
  const k=JSON.stringify(scope);let q=queues.get(k);
  if(!q){q={scope,items:[],timer:null};queues.set(k,q);}
  if(q.items.length>=maxPending)return Promise.resolve(fail(503,'Too many reads. Refresh after a short pause.'));
  return new Promise(resolve=>{
   q.items.push({user,resolve});
   if(q.timer==null)q.timer=setTimeout(flush,delay);
   function flush(){
    q.timer=null;const items=q.items.splice(0,max);
    if(q.items.length)q.timer=setTimeout(flush,delay);else queues.delete(k);
    Promise.resolve().then(()=>run(scope,items.map(x=>x.user))).then(result=>{
     for(let i=0;i<items.length;i++)items[i].resolve(result[i]??fail(503,'Competition unavailable.'));
    }).catch(()=>{for(const x of items)x.resolve(fail(503,'Competition unavailable.'));});
   }
  });
 };
}
