import {nativeMatch,kotcMatch,interclubMatch,prepareCrossFormat} from './crossFormatAdapter.ts';
import {prepareTournivalDuprBatch} from './tournivalMatchAdapter.ts';
import {decodeSportState} from './sportStorage.ts';
import {submitTournivalUatBatch} from './uatService.ts';
import {manageCrossFormatUat} from './crossFormatLifecycle.ts';
import {LEGACY_FORMATS,LEGACY_RULES,prepareLegacyFormat} from './legacyFormatAdapter.ts';
import {UAT_TEST_CLUB} from './uatCore.ts';
import {kotcRoundProfile} from '../../shared/kotcRoundScoring.mjs';

/** UAT-only, server-authoritative format review. No caller-supplied scores or IDs. */
const KINDS=new Set(['KOTC','INTERCLUB','TOURNIVAL','ROUND_ROBIN','COMPASS','LEGACY']);
const key=(x:any):x is string=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(x);
const json=(v:unknown,status=200)=>Response.json(v,{status});
const fail=(status:number,error:string):never=>{throw Object.assign(Error(error),{status,known:true});};
const now=()=>new Date().toISOString();
const active=(r:any,t=Date.now())=>r?.status==='active'&&
 (!r.starts_at||Number.isFinite(Date.parse(r.starts_at))&&Date.parse(r.starts_at)<=t)&&
 (!r.ends_at||Number.isFinite(Date.parse(r.ends_at))&&Date.parse(r.ends_at)>t);
async function rows(table:any,q:any,limit=500){
 const a=await table.filter(q,'id',limit);
 if(!Array.isArray(a)||a.length>=limit)fail(409,'Too many or invalid records; review required');
 return a;
}
async function one(table:any,q:any){
 const a=await table.filter(q,'id',3);
 if(!Array.isArray(a)||a.length>1)fail(409,'Ambiguous record; review required');
 return a[0]||null;
}
function scope(body:any,user:any){
 if(!user?.id)fail(401,'Sign in first');
 const tenant=body.tenantId||user.active_tenant_id,club=body.clubId||user.active_club_id;
 if(!key(tenant)||!key(club)||!key(body.eventId)||!KINDS.has(body.kind)||user.active_tenant_id!==tenant)
  fail(403,'Verified event scope required');
 return {tenant_id:tenant,club_id:club,event_kind:body.kind,event_id:body.eventId};
}
async function canManage(e:any,s:any,user:any){
 if(user.active_club_id!==s.club_id)return false;
 const grants=await rows(e.ClubUserAccess,{tenant_id:s.tenant_id,club_id:s.club_id,user_id:user.id},51);
 if(grants.some((g:any)=>['suspended','revoked'].includes(g.status)))return false;
 if(grants.filter((g:any)=>active(g)&&g.permission_bundle==='club_admin').length===1)return true;
 if(user.role==='admin')return true;
 const access=s.event_kind==='KOTC'
  ?await rows(e.KotcSessionAccess,{tenant_id:s.tenant_id,club_id:s.club_id,session_id:s.event_id,user_id:user.id},11)
  :await rows(e.TournamentUserAccess,{tenant_id:s.tenant_id,tournament_id:s.event_id,tournament_club_id:s.club_id,user_id:user.id},11);
 return !access.some((g:any)=>['suspended','revoked'].includes(g.status))&&
  access.filter((g:any)=>active(g)&&(s.event_kind==='KOTC'?g.role==='session_host':['event_host','event_manager'].includes(g.role))).length===1;
}
const rule=(target:any,by:any)=>[11,15,21].includes(Number(target))&&[1,2].includes(Number(by))
 ?'first_'+Number(target)+'_by'+Number(by):'unsupported';
function kotcRule(round:any,session:any){
 try{
  const p=kotcRoundProfile(session,round);
  if(!p)return 'unsupported';
  if(p.mode==='first_court_to_target'&&p.target===11&&!p.winByTwo&&p.cap===null)return 'first_11_by1';
  if(p.mode!=='first_to'||Number(p.cap||0)>0)return 'unsupported';
  return rule(p.target,p.winByTwo?2:1);
 }catch{return 'unsupported';}
}
async function unpack(value:any){
 if(typeof value!=='string'||value.length>600000)fail(409,'Invalid competition state');
 if(!value.startsWith('gz1:'))return JSON.parse(value);
 const bytes=Uint8Array.from(atob(value.slice(4)),c=>c.charCodeAt(0));
 const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
 const chunks:Uint8Array[]=[];let total=0;
 try{for(;;){const {done,value:v}=await reader.read();if(done)break;total+=v.length;if(total>512000)fail(409,'Competition state too large');chunks.push(v);}}
 finally{reader.releaseLock();}
 const out=new Uint8Array(total);let n=0;for(const c of chunks){out.set(c,n);n+=c.length;}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(out));
}
const dateOf=(v:any)=>String(v||'').slice(0,10);
async function loadEvent(e:any,s:any){
 const tenant=s.tenant_id,club=s.club_id,id=s.event_id,k=s.event_kind;
 const base={tenant_id:tenant,club_id:club};
 const participants:Record<string,{playerId?:string;personId?:string;name?:string}>={};
 let event:any,records:any[]=[],tournament:any,original:any;
 if(k==='KOTC'){
  event=await one(e.KotcSession,{...base,id});
  if(!event)fail(404,'Event unavailable');
  const [people,rounds,matches]=await Promise.all([
   rows(e.KotcSessionParticipant,{...base,session_id:id}),rows(e.KotcRound,{...base,session_id:id}),
   rows(e.KotcMatch,{...base,session_id:id})]);
  for(const p of people)participants[p.id]={playerId:p.player_id,name:p.display_name};
  const byRound=new Map(rounds.filter((r:any)=>r.status==='completed'&&r.preset_finish_index==null).map((r:any)=>[r.id,r]));
  records=matches.filter((m:any)=>byRound.has(m.round_id)).map((m:any)=>kotcMatch(m,kotcRule(byRound.get(m.round_id),event)));
 }else{
  tournament=await one(e.Tournament,{id,tenant_id:tenant,host_club_id:club});
  const expected={INTERCLUB:'Club Challenge',TOURNIVAL:'Tournival',ROUND_ROBIN:'Round Robin',COMPASS:'Compass Draw'}[k as string];
  if(!tournament||(k==='LEGACY'?!LEGACY_FORMATS.has(tournament.format):tournament.format!==expected))fail(404,'Event unavailable');
  event=tournament;
  if(k==='LEGACY'){
   const ids=[...new Set((tournament.player_ids||[]).filter(key))] as string[];
   const [people,matches]=await Promise.all([
    ids.length?rows(e.Player,{tenant_id:tenant,club_id:club,id:{$in:ids}}):[],
    rows(e.Match,{tenant_id:tenant,tournament_id:id})]);
   for(const p of people)participants[p.id]={playerId:p.id,personId:p.person_id,name:p.full_name};
   records=matches;
  }else if(k==='INTERCLUB'){
   const challenge=await one(e.ClubChallengeEvent,{tenant_id:tenant,host_club_id:club,tournament_id:id});
   if(!challenge||!Number.isInteger(challenge.draw_version))fail(409,'Interclub draw requires review');
   const [people,matches]=await Promise.all([
    rows(e.ClubChallengeParticipant,{tenant_id:tenant,challenge_event_id:challenge.id,tournament_id:id}),
    rows(e.ClubChallengeMatch,{tenant_id:tenant,challenge_event_id:challenge.id,tournament_id:id,draw_version:challenge.draw_version})]);
   for(const p of people)participants[p.id]={playerId:p.source_player_id,personId:p.source_person_id,name:p.display_name};
   const scoring=challenge.normal_match_type==='points'?rule(challenge.normal_target_points,challenge.normal_win_by):'unsupported';
   records=matches.map((m:any)=>interclubMatch(m,scoring));
   event={...tournament,completed:challenge.status==='completed'&&tournament.status==='Completed'};
  }else if(k==='TOURNIVAL'){
   const session=await one(e.TournivalSession,{tenant_id:tenant,club_id:club,tournament_id:id});
   if(!session)fail(409,'Tournival session requires review');
   original=await decodeSportState(session.state_json);
   const ids=[...new Set((tournament.player_ids||[]).filter(key))] as string[];
   const people=ids.length?await rows(e.Player,{tenant_id:tenant,club_id:club,id:{$in:ids}}):[];
   for(const p of people)participants[p.id]={playerId:p.id,personId:p.person_id,name:p.full_name};
   event={...tournament,completed:tournament.status==='Completed'&&session.status?.toLowerCase()==='completed',
    rehearsal:session.rehearsal===true||original?.rehearsal===true,originalEnabled:session.dupr_enabled===true&&original?.duprEnabled===true};
  }else{
   if(tournament.competition_engine!=='shared_competition_v1'||!key(tournament.competition_state_id))fail(409,'Competition state unavailable');
   const session=await one(e.CompetitionSession,{id:tournament.competition_state_id,tenant_id:tenant,club_id:club,tournament_id:id});
   if(!session||session.engine!=='shared_competition_v1'||session.init_lock!==tournament.competition_init_lock)
    fail(409,'Competition state requires review');
   const state=await unpack(session.state_json);
   if(!state||state.id!==id||state.format!==expected)fail(409,'Competition state mismatch');
   const ids=[...new Set((tournament.player_ids||[]).filter(key))] as string[];
   const people=ids.length?await rows(e.Player,{tenant_id:tenant,club_id:club,id:{$in:ids}}):[];
   for(const p of people)participants[p.id]={playerId:p.id,personId:p.person_id,name:p.full_name};
   records=(state.matches||[]).map((m:any)=>nativeMatch(m,state.matchFormat));
   event={...tournament,completed:tournament.status==='Completed'&&session.status==='Completed'&&state.status==='Completed',
    rehearsal:state.sandbox===true};
  }
 }
 return {event,participants,records,original};
}
async function resolve(e:any,s:any,participants:Record<string,any>,config:any){
 const pairs=Object.entries(participants),pids=[...new Set(pairs.map(([,p])=>p.playerId).filter(key))];
 const players=pids.length?await rows(e.Player,{tenant_id:s.tenant_id,id:{$in:pids}}):[];
 const playerMap=new Map(players.map((p:any)=>[p.id,p]));
 const personByParticipant=new Map<string,string>();
 for(const [id,p] of pairs){
  const player:any=playerMap.get(p.playerId);
  if(p.personId&&player?.person_id&&p.personId!==player.person_id)continue;
  if(s.event_kind!=='INTERCLUB'&&player&&player.club_id!==s.club_id)continue;
  const person=p.personId||player?.person_id;
  if(key(person))personByParticipant.set(id,person);
 }
 const personIds=[...new Set(personByParticipant.values())];
 const people=personIds.length?await rows(e.Person,{tenant_id:s.tenant_id,id:{$in:personIds}}):[];
 const personMap=new Map(people.map((p:any)=>[p.id,p]));
 const userIds=[...new Set(people.map((p:any)=>p.linked_user_id).filter(key))];
 const links=userIds.length?await rows(e.DuprPlayerUatLink,{owner_user_id:{$in:userIds},status:'connected'}):[];
 const consents=await rows(e.DuprFormatUatConsent,s);
 const owners:Record<string,string>={},identities:Record<string,any>={},consentById=new Map<string,any[]>();
 for(const c of consents){const a=consentById.get(c.participant_id)||[];a.push(c);consentById.set(c.participant_id,a);}
 for(const [id,personId] of personByParticipant){
  const person:any=personMap.get(personId),uid=person?.linked_user_id;
  if(!key(uid))continue;
  owners[id]=uid;
  const own=links.filter((l:any)=>l.owner_user_id===uid&&l.status==='connected'&&l.verified_at&&l.eligible===true&&l.entitlement_verified_at);
  const c=consentById.get(id)||[];
  if(own.length!==1||c.length!==1)continue;
  const l:any=own[0],consent=c[0];
  identities[id]={duprId:l.dupr_id,verified:true,consented:consent.accepted===true&&
   consent.owner_user_id===uid&&consent.dupr_id===l.dupr_id&&!!config?.policy_version&&consent.version===config.policy_version};
 }
 return {owners,identities};
}
async function digest(v:any){
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(v))));
 return Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
}
async function withSubmissionLock(e:any,config:any,work:()=>Promise<Response>){
 const lock=crypto.randomUUID(),table=e.DuprFormatUatConfig;
 const got=await table.updateMany({id:config.id,policy_version:config.policy_version,submission_lock:{$eq:null}},
  {$set:{submission_lock:lock,submission_lock_at:now()}});
 if(got?.updated!==1)fail(409,'Another UAT action is in progress; review before retrying');
 try{return await work();}
 finally{await table.updateMany({id:config.id,submission_lock:lock},{$set:{submission_lock:null,submission_lock_at:null}});}
}
async function managementDigest(s:any,row:any,operation:string,candidate:any){
 return await digest({scope:s,id:row.id,identifier:row.identifier,code:row.match_code,status:row.status,
  lastAction:row.last_action_at,operation,candidate:operation==='update'?candidate:null});
}
export async function buildFormatReview(e:any,s:any,loaded:any,config:any){
 const {owners,identities}=await resolve(e,s,loaded.participants,config);
 const ev=loaded.event;
 const completed=s.event_kind==='KOTC'?['completed','finalised'].includes(ev.status):
  s.event_kind==='INTERCLUB'?ev.completed===true:ev.status==='Completed';
 const rehearsal=ev.demo_mode===true||ev.rehearsal===true;
 const date=dateOf(ev.scheduled_start||ev.start_date);
 const name=String(ev.name||''),location=String(ev.custom_location||ev.location||'');
 const source=config?.source_kind==='CLUB'?{kind:'CLUB' as const,clubId:UAT_TEST_CLUB,authorised:true}:{kind:'PARTNER' as const};
 let matches:any[]=[],excluded:any[]=[];
 if(!config?.enabled||!completed||rehearsal)return {owners,identities,matches,excluded:[{matchId:'*',reason:'event_not_eligible'}],digest:null};
 if(s.event_kind==='LEGACY'){
  const batch=prepareLegacyFormat({id:s.event_id,name,date,location,format:ev.format,completed,optedIn:true,rehearsal,matchType:config.match_type,source},
   loaded.records,identities,config.legacy_score_rule,config.legacy_best_of);
  matches=batch.matches;excluded=batch.excluded;
 }else if(s.event_kind==='TOURNIVAL'){
  if(!ev.originalEnabled||config.source_kind!=='PARTNER')return {owners,identities,matches,excluded:[{matchId:'*',reason:'event_not_opted_in'}],digest:null};
  const players=Object.fromEntries(Object.entries(identities).filter(([,v]:any)=>v.verified&&v.consented).map(([id,v]:any)=>[id,{duprId:v.duprId}]));
  const batch=prepareTournivalDuprBatch({state:loaded.original,tournamentId:s.event_id,eventName:name,
   matchDate:date,location,players,consents:new Set(Object.keys(players)),scoringType:config.match_type});
  matches=batch.matches;excluded=batch.excluded;
 }else{
  const batch=prepareCrossFormat({id:s.event_id,name,date,location,format:({KOTC:'King of the Court',INTERCLUB:'Interclub',ROUND_ROBIN:'Round Robin',COMPASS:'Compass Draw'} as Record<string,string>)[s.event_kind],
   completed,optedIn:true,rehearsal:false,matchType:config.match_type,source},loaded.records,identities);
  matches=batch.matches;excluded=batch.excluded;
 }
 const hash=await digest({scope:s,configId:config.id,configUpdated:config.configured_at,matches});
 return {owners,identities,matches,excluded,digest:hash};
}
export async function handleFormatUat(action:string,body:any,b:any,user:any):Promise<Response|null>{
 if(!action.startsWith('uat_format_'))return null;
 try{
  const s=scope(body,user),e=b.asServiceRole.entities;
  const loaded=await loadEvent(e,s);
  const config=await one(e.DuprFormatUatConfig,s);
  if(action==='uat_format_status'){
   const manager=await canManage(e,s,user);
   const {owners}=await resolve(e,s,loaded.participants,config);
   const ownIds=Object.keys(owners).filter(id=>owners[id]===user.id);
   if(!manager&&ownIds.length!==1)fail(403,'Authorised event access required');
   let accepted=false;
   if(ownIds.length===1&&config?.policy_version){
    const c=await one(e.DuprFormatUatConsent,{...s,participant_id:ownIds[0],owner_user_id:user.id});
    const l=await one(e.DuprPlayerUatLink,{owner_user_id:user.id,status:'connected'});
    accepted=c?.accepted===true&&c.version===config.policy_version&&c.dupr_id===l?.dupr_id;
   }
   return json({success:true,environment:'uat',manager,canSubmit:manager&&user.role==='admin',participant:ownIds.length===1,accepted,
    enabled:config?.enabled===true,matchType:config?.match_type||null,sourceKind:config?.source_kind||null,
    legacyRule:config?.legacy_score_rule||null,legacyBestOf:config?.legacy_best_of||null,
    locked:manager&&user.role==='admin'&&!!config?.submission_lock,lockAt:manager&&user.role==='admin'?config?.submission_lock_at||null:null});
  }
  if(action==='uat_format_consent'){
   const {owners}=await resolve(e,s,loaded.participants,config);
   const ids=Object.keys(owners).filter(id=>owners[id]===user.id);
   if(ids.length!==1)fail(403,'Verified event participant required');
   const id=ids[0],link=await one(e.DuprPlayerUatLink,{owner_user_id:user.id,status:'connected'});
   if(!link||!link.verified_at||!link.eligible||!link.entitlement_verified_at)fail(409,'Connect an eligible DUPR account first');
   const q={...s,participant_id:id,owner_user_id:user.id};
   const prev=await one(e.DuprFormatUatConsent,q);
   if(typeof body.accepted==='boolean'){
    if(!config?.enabled&&body.accepted)fail(409,'DUPR is not enabled for this event');
    const data={...q,dupr_id:link.dupr_id,accepted:body.accepted,version:config?.policy_version||'withdrawn',updated_at:now()};
    if(prev)await e.DuprFormatUatConsent.update(prev.id,data);else await e.DuprFormatUatConsent.create(data);
   }
   return json({success:true,environment:'uat',enabled:config?.enabled===true,
    accepted:typeof body.accepted==='boolean'?body.accepted:prev?.accepted===true&&prev.dupr_id===link.dupr_id&&prev.version===config?.policy_version});
  }
  if(!await canManage(e,s,user))fail(403,'Authorised event organiser required');
  if(action==='uat_format_config'){
   if(config?.submission_lock)fail(409,'UAT action in progress; review before changing settings');
   if(body.confirmUatTest!==true||typeof body.enabled!=='boolean'||!['SIDEOUT','RALLY'].includes(body.matchType)||
      !['PARTNER','CLUB'].includes(body.sourceKind)||s.event_kind==='TOURNIVAL'&&body.sourceKind!=='PARTNER'||
      s.event_kind==='LEGACY'&&(!LEGACY_RULES.includes(body.legacyRule)||![1,3,5].includes(body.legacyBestOf)))
    fail(400,'Explicit UAT configuration required');
   if(config&&config.enabled===body.enabled&&config.match_type===body.matchType&&config.source_kind===body.sourceKind&&
     (s.event_kind!=='LEGACY'||config.legacy_score_rule===body.legacyRule&&config.legacy_best_of===body.legacyBestOf))
    return json({success:true,environment:'uat',enabled:config.enabled});
   const data={...s,enabled:body.enabled,match_type:body.matchType,source_kind:body.sourceKind,
    configured_by:user.id,configured_at:now(),policy_version:crypto.randomUUID(),
    ...(s.event_kind==='LEGACY'?{legacy_score_rule:body.legacyRule,legacy_best_of:body.legacyBestOf}:{})};
   if(config)await e.DuprFormatUatConfig.update(config.id,data);else await e.DuprFormatUatConfig.create(data);
   return json({success:true,environment:'uat',enabled:data.enabled});
  }
  if(!config)fail(409,'Configure this event for UAT first');
  if(action==='uat_format_unlock'){
   if(user.role!=='admin'||body.confirmUatTest!==true||!config.submission_lock||
      !Number.isFinite(Date.parse(config.submission_lock_at))||Date.now()-Date.parse(config.submission_lock_at)<300000)
    fail(409,'Only an aged UAT lock may be released by Super Admin');
   const out=await e.DuprFormatUatConfig.updateMany({id:config.id,submission_lock:config.submission_lock},
    {$set:{submission_lock:null,submission_lock_at:null}});
   if(out?.updated!==1)fail(409,'Lock changed; refresh');
   return json({success:true,environment:'uat',released:true});
  }
  const review=await buildFormatReview(e,s,loaded,config);
  const identifiers=review.matches.map((m:any)=>m.identifier);
  const ledger=identifiers.length?await rows(e.DuprUatSubmission,{identifier:{$in:identifiers}}):[];
  const byIdentifier=new Map<string,any>();
  for(const row of ledger){if(byIdentifier.has(row.identifier))fail(409,'Duplicate submission ledger requires review');byIdentifier.set(row.identifier,row);}
  if(action==='uat_format_manage'){
   if(user.role!=='admin'||body.confirmUatTest!==true||!['update','delete'].includes(body.operation)||typeof body.identifier!=='string')
    fail(403,'Explicit Super Admin UAT management approval required');
   const row=await one(e.DuprUatSubmission,{...s,identifier:body.identifier});
   const candidate=review.matches.find((m:any)=>m.identifier===body.identifier)||null;
   if(!row||!['submitted','updated'].includes(row.status)||body.operation==='update'&&!candidate)
    fail(409,'Exact acknowledged result or current eligible correction unavailable');
   const hash=await managementDigest(s,row,body.operation,candidate);
   if(body.managementDigest!==hash)fail(409,'Result changed; review again');
   return await withSubmissionLock(e,config,()=>manageCrossFormatUat(b,user,candidate,row,body.operation));
  }
  if(action==='uat_format_preview'){
   const managed=user.role==='admin'?await rows(e.DuprUatSubmission,s):[];
   const management=await Promise.all(managed.filter((r:any)=>['submitted','updated'].includes(r.status)&&r.match_code).map(async(r:any)=>{
    const candidate=review.matches.find((m:any)=>m.identifier===r.identifier)||null;
    return {identifier:r.identifier,status:r.status,updateDigest:candidate?await managementDigest(s,r,'update',candidate):null,
     deleteDigest:await managementDigest(s,r,'delete',candidate)};
   }));
   const labels=new Map<string,string>();
   for(const [id,identity] of Object.entries(review.identities) as [string,any][]){
    if(identity.verified)labels.set(identity.duprId,loaded.participants[id]?.name||'Player');
   }
   const side=(t:any)=>[t.player1,t.player2].filter(Boolean).map(id=>labels.get(id)||'Player');
   return json({success:true,environment:'uat',enabled:config.enabled,reviewDigest:review.digest,
    matches:review.matches.map((m:any)=>({identifier:m.identifier,scoreA:m.teamA.game1,scoreB:m.teamB.game1,
     games:Array.from({length:5},(_,i)=>({a:m.teamA['game'+(i+1)],b:m.teamB['game'+(i+1)]})).filter(g=>g.a!=null&&g.b!=null),
     matchDate:m.matchDate,matchType:m.matchType,matchSource:m.matchSource,
     teamA:side(m.teamA),teamB:side(m.teamB),status:byIdentifier.get(m.identifier)?.status||'not_submitted',
     matchCode:byIdentifier.get(m.identifier)?.match_code||null})),
    excluded:review.excluded,management,submissionPerformed:false});
  }
  if(action==='uat_format_submit'){
   if(user.role!=='admin'||body.confirmUatTest!==true)fail(403,'Explicit Super Admin UAT approval required');
   if(!review.digest||body.reviewDigest!==review.digest)fail(409,'Results changed; review again');
   if(!Array.isArray(body.identifiers)||!body.identifiers.length||body.identifiers.length>100||
      body.identifiers.some((id:any)=>typeof id!=='string')||new Set(body.identifiers).size!==body.identifiers.length)
    fail(400,'Select reviewed results');
   if(body.identifiers.some((id:string)=>!identifiers.includes(id)||byIdentifier.has(id)))
    fail(409,'Selected result is already submitted or requires reconciliation');
   return await withSubmissionLock(e,config,()=>submitTournivalUatBatch(b,user,review.matches,body.identifiers,'cross-format',s));
  }
  return fail(400,'Unsupported UAT action');
 }catch(err:any){return json({success:false,error:err?.known?err.message:'DUPR UAT review unavailable'},err?.known?err.status:502);}
}
