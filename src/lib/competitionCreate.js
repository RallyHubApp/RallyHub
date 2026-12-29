import {ENGINE,formats,exactOne,exactRows} from './competitionReleaseAuthority.js';
const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v);
const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const validGrant=(g,now)=>g.status==='active'&&(!g.starts_at||Date.parse(g.starts_at)<=now)&&(!g.ends_at||Date.parse(g.ends_at)>now);
const fail=(status,error)=>({status,body:{success:false,error}}),ok=t=>({status:200,body:{success:true,tournament:{id:t.id,name:t.name,format:t.format,competition_engine:t.competition_engine,status:t.status}}});
const digest=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(v)))),b=>b.toString(16).padStart(2,'0')).join('');
export async function competitionCreateRoomId(user,op){
 const d=await digest(['competition-create-v1',user.id,user.active_tenant_id,user.active_club_id,op]);return d.slice(0,8)+'-'+d.slice(8,12)+'-'+d.slice(12,16)+'-'+d.slice(16,20)+'-'+d.slice(20,32);
}
export function normalizeCreate(input){
 const allowed=['action','operationId','name','format','mode','location','venueId','startDate','endDate','description','maxPlayers'];
 if(!input||Object.keys(input).some(k=>!allowed.includes(k))||input.action!=='create'||!key(input.operationId)||!formats.includes(input.format)||!['Singles','Fixed Partners','Random Partners'].includes(input.mode)||input.format==='Compass Draw'&&input.mode==='Random Partners')throw Error('Choose a supported competition format.');
 const text=(x,max)=>typeof x==='string'&&x.trim().length<=max?x.trim():null;
 const name=text(input.name,120),location=text(input.location??'',160),description=text(input.description??'',2000);
 if(!name||location===null||description===null||input.venueId!=null&&!key(input.venueId)||input.startDate&&!date(input.startDate)||input.endDate&&!date(input.endDate)||input.startDate&&input.endDate&&input.endDate<input.startDate||input.maxPlayers!=null&&(!Number.isInteger(input.maxPlayers)||input.maxPlayers<4||input.maxPlayers>32))throw Error('Review competition details.');
 return {name,format:input.format,partnership_type:input.mode,location,description,...(input.venueId?{venue_id:input.venueId}:{}),...(input.startDate?{start_date:input.startDate}:{}),...(input.endDate?{end_date:input.endDate}:{}),...(input.maxPlayers!=null?{max_players:input.maxPlayers}:{})};
}
export async function createNativeCompetition({e,storage,user,input,clock=Date.now}){
 try{
  if(!key(user?.id)||!key(user.active_tenant_id)||!key(user.active_club_id)||user.role!=='admin'&&(user.approval_status!=='approved'||user.active_club_role!=='club_admin'))return fail(403,'Club administrator access required.');
  let fields;try{fields=normalizeCreate(input)}catch(e){return fail(400,e.message)}const scope={tenant_id:user.active_tenant_id,host_club_id:user.active_club_id};
  if(user.role!=='admin'){
   const policy=await exactOne(e.TenantAccessPolicy,{tenant_id:scope.tenant_id});if(policy&&policy.enforcement_mode!=='legacy_full_access')return fail(403,'Competition entitlement requires review.');
   const grants=await exactRows(e.ClubUserAccess,{tenant_id:scope.tenant_id,club_id:scope.host_club_id,user_id:user.id},51);
   if(grants.some(g=>['revoked','suspended'].includes(g.status))||grants.filter(g=>validGrant(g,clock())&&g.permission_bundle==='club_admin').length!==1)return fail(403,'Current club administrator grant required.');
  }
  if(fields.venue_id&&!await exactOne(e.Venue,{id:fields.venue_id,tenant_id:scope.tenant_id,club_id:scope.host_club_id,status:'active'}))return fail(403,'Choose a venue belonging to this club.');
  const creationKey=await digest([scope,user.id,input.operationId]),hash=await digest(fields);
  const q={...scope,competition_engine:ENGINE,competition_creation_key:creationKey};
  let saved=await storage.get('competition-create-v1');
  if(saved&&(!key(saved.creationKey)||saved.creationKey!==creationKey||saved.hash!==hash))return fail(409,'Creation request changed; open the saved competition.');
  const lookup=()=>exactOne(e.Tournament,q);
  let t=await lookup();
  const valid=t=>t&&t.competition_creation_key===creationKey&&Object.entries(fields).every(([k,v])=>t[k]===v)&&t.counts_toward_leaderboard===false&&t.counts_toward_performance_analytics===false;
  // Replay remains safe even after play starts; the same creation key cannot mint another event.
  if(t){
   if(!saved||saved.hash!==hash||saved.id&&saved.id!==t.id)return fail(409,'Creation requires review.');
   if(!saved.id&&!valid(t))return fail(409,'Saved draft requires review.');
   if(!saved.id)await storage.put('competition-create-v1',{...saved,id:t.id});
   return ok(t);
  }
  if(saved)return fail(503,'Creation is held for review. Retry the exact saved request; no second event will be created.');
  await storage.put('competition-create-v1',{creationKey,hash,id:null});
  const read=await storage.get('competition-create-v1');if(read?.creationKey!==creationKey||read?.hash!==hash)return fail(503,'Creation claim not verified.');
  try{await e.Tournament.create({...fields,...q,status:'Draft',player_ids:[],partner_pairs:[],inter_club:false,counts_toward_leaderboard:false,counts_toward_performance_analytics:false,event_public_visible:false,event_member_visible:false,event_publish_status:'draft',event_booking_enabled:false,dupr_context_enabled:false});}catch{}
  t=await lookup();if(!valid(t))return fail(503,'Creation is held for exact recovery. Do not start a second request.');
  await storage.put('competition-create-v1',{creationKey,hash,id:t.id});return ok(t);
 }catch(e){if(e?.known)return fail(e.status,e.message);if(e?.status===429)return fail(503,'Service temporarily busy; recover the exact saved request.');return fail(503,'Competition creation unavailable; check the saved request.');}
}
