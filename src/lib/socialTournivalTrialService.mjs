import {startSocialRollingQualification,scoreSocialRollingQualification,setSocialRollingClosing,correctSocialRollingResult,finishSocialRollingEarly} from './socialRollingQualificationState.mjs';
import {DEFAULT_SOCIAL,updateSocialTiming,SOCIAL_TIMING_KEYS,makeSocialSetup,startSocialWave,adjustSocialClock,socialClockControl,confirmSocialSeeds,changeSocialSeedMode,rebuildSocialKnockoutFromStandings,editSocialQualification,earlySocialQualification,publishSocialKnockout,finishSocialWave,assertSocialCourtWave,saveSocialCourt,advanceSocialScoredWave,socialTable,socialPodium,socialKnockoutStageTitle,socialSeedsConfirmed} from './socialTournivalExperience.mjs';

export const SOCIAL_TRIAL_KIND='rallyhub_social_tournival';
export function currentSocialHostIds(history){
 const latest=new Map();
 for(const row of history){
  if(typeof row.account_id!=='string'||typeof row.created_date!=='string')continue;
  const previous=latest.get(row.account_id);
  if(!previous||row.created_date>previous.created_date)latest.set(row.account_id,row);
  else if(row.created_date===previous.created_date&&row.decision!==previous.decision)
   latest.set(row.account_id,{...previous,decision:'revoked'});
 }
 return [...latest.values()].filter(row=>row.decision==='approved').map(row=>row.account_id);
}

const EVENT=/^[a-f0-9]{32}$/;
const USER=/^[a-zA-Z0-9_-]{1,80}$/;
const SECRET=/^[a-f0-9]{48}$/;
const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DAY=86400000;
const props=['name','names','courts','games','knockoutPairs','playoffFormat','format','minutes','start','end','prep','changeover','pointWave','medalWave','seedMode','qualificationBasis','qualificationWaves',...SOCIAL_TIMING_KEYS.filter(k=>!['minutes','pointWave','medalWave','prep','changeover','start','end'].includes(k))];
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const result=(status,body)=>({status,body});
const missing=()=>result(404,{error:'This Social Tournival is not available to your account.'});
const conflict=()=>result(409,{error:'The event changed. Reload and try again.'});
const active=(row,now)=>row?.trial_kind===SOCIAL_TRIAL_KIND&&row.revoked===false&&Number.isSafeInteger(row.expiration_ms)&&row.expiration_ms>now;
const owner=(row,user)=>user.role==='admin'&&row?.owner_user_id===user.id;
const canHost=(row,user,now,approval)=>owner(row,user)||(row?.host_user_id===user.id&&approval!=='revoked'&&(approval==='approved'||(row.owner_user_id!==user.id&&Number.isSafeInteger(row.host_expiration_ms)&&row.host_expiration_ms>now)));
const eventTitle=(x)=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=90?x.trim():'Christmas Social Tournival';
const bytes=(n)=>Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>x.toString(16).padStart(2,'0')).join('');
export const hashSocialPlayer=async token=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),x=>x.toString(16).padStart(2,'0')).join('');
const parse=row=>row.state_json?JSON.parse(row.state_json):null;
const readSetup=row=>row.setup_json?JSON.parse(row.setup_json):null;
const savedSetup=row=>readSetup(row)?.draft??null;
function seedDraft(row,draft){
 const generated=makeSocialSetup(draft.settings,row.event_slug);
 const state={id:generated.id,ids:generated.ids,guests:generated.guests,index:0,settings:generated.settings};
 const seeds=draft.order?confirmSocialSeeds(state,draft.order,draft.order,true):state;
 return changeSocialSeedMode(seeds,draft.mode??'standings');
}
const courtGrants=row=>row.court_grants_json?JSON.parse(row.court_grants_json):[];
function historyStatus(row,user,state){
 const playing=!!(state?.current||state?.rollingQualification);
 const scored=!!(state&&((state.index??0)>0||Object.keys(state.results??{}).length||state.pendingKnockout));
 const stage=state?.done?'completed':playing||scored?'in_progress':state?'ready':'draft';
 const owns=row.rehearsal===false&&user.role!=='admin'&&row.owner_user_id===user.id&&row.host_user_id===user.id;
 return {stage,canDiscard:owns&&!playing&&!scored&&!state?.done&&!row.player_hash&&!courtGrants(row).length,
  canDelete:owns&&!playing};
}
function rollingCourt(state,court){
 return state?.rollingQualification?.matches.find(m=>m.status==='playing'&&m.court===court);
}
function scorerView(row,state,court,stamp){
 if(state?.rollingQualification){
  const m=rollingCourt(state,court);
  return {title:row.title,court,revision:row.revision,wave:m?'Qualification round '+m.round:null,
   match:m?{id:m.id,revision:m.revision,teams:[m.teamA,m.teamB].map(ids=>ids.map(id=>state.guests[id]))}:null,
   score:null,timed:false,canScore:!!m,waveIndex:m?m.round-1:null,startedAt:m?.startedAt??null};
 }
 const wave=state?.current&&state.waves[state.index], match=wave?.courts.find(m=>m.court===court);
 const score=match?state.current.savedScores?.[match.id]:null;
 const timed=state?.settings.format==='timed';
 return {title:row.title,court,revision:row.revision,wave:wave?.title??null,
  match:match?{id:match.id,teams:[match.teamA,match.teamB].map(ids=>ids.map(id=>state.guests[id]))}:null,
  score:score?{a:score.scoreA,b:score.scoreB}:null, timed,
  canScore:!!match&&(!timed||(state.current.pausedRemainingMs==null&&stamp>=state.current.endAt)),
  waveIndex:state?.index??null,startedAt:state?.current?.startedAt??null};
}
const snapshot=(row,user,state=parse(row),now=Date.now())=>({
 event:row.event_slug,title:row.title,revision:row.revision,
 mode:row.rehearsal?'rehearsal':'single_event',manager:owner(row,user),
 courtScorers:courtGrants(row).filter(g=>g.expirationMs>now).map(({court,email,expirationMs})=>({court,email,expirationMs})),
 hasHost:!!row.host_user_id,hasPlayerLink:!!row.player_hash,playerLinkActive:!!row.player_hash&&row.player_expiration_ms>now,defaults:readSetup(row)?.settings??readSetup(row),setupDraft:savedSetup(row),state,
});
export function socialScoringObservationScope(state){
 if(!state||state.done||state.pendingKnockout)return null;
 if(state.rollingQualification)return 'rolling:'+state.rollingQualification.openedAt;
 return state.current?'wave:'+state.index+':'+state.current.startedAt:null;
}
export function socialPlayerProjection(state,title){
 const empty={title,currentIndex:null,players:[],waves:[],standings:[],medals:[]};
 if(!state)return empty;
 const aliases=new Map(state.ids.map((id,i)=>[id,'p'+(i+1)]));
 return {
  rollingCourts:state.rollingQualification?.matches.filter(m=>m.status==='playing').map(m=>({id:m.id,court:m.court,round:m.round,
   teams:[m.teamA,m.teamB].map(ids=>ids.map(id=>state.guests[id]))}))??null,
  timedWave:state.settings.format==='timed'&&state.current?{endAt:state.current.endAt,pausedRemainingMs:state.current.pausedRemainingMs??null,endedEarlyAt:state.current.endedEarlyAt??null}:null,
  title:state.settings.name,...(state.settings.playoffFormat==='compass'?{playoffFormat:'compass'}:{}),earlyQualification:!!state.earlyQualification,currentIndex:state.current?state.index:null,nextIndex:!state.current&&!state.done?state.index:null,
  plannedKnockouts:state.slots.filter(s=>!state.waves.some(w=>w.type===s.type)).map(s=>socialKnockoutStageTitle(state.settings.playoffFormat,s.type,s.matches)),
  players:state.ids.map(id=>({id:aliases.get(id),name:state.guests[id]})),
  waves:state.waves.map(({title:waveTitle,courts,bench},index)=>({title:waveTitle,bench:(bench??state.ids.filter(id=>!courts.some(m=>[...m.teamA,...m.teamB].includes(id)))).map(id=>state.guests[id]),courts:courts.map(original=>{const partial=index===state.index?state.current?.savedScores?.[original.id]:null;const rolling=state.rollingQualification?.matches.find(m=>m.id===original.id);
   const m=rolling?.result?{...original,court:rolling.completedCourt,result:rolling.result}:partial?{...original,result:partial}:original;return ({
   id:m.id,court:m.court,stage:m.stage,label:m.label,compassPath:m.compassPath,
   players:[...m.teamA,...m.teamB].map(id=>aliases.get(id)),
   teams:[m.teamA,m.teamB].map(ids=>ids.map(id=>state.guests[id])),
   ...(m.result?{result:{scoreA:m.result.scoreA,scoreB:m.result.scoreB,winner:m.result.winner,
    method:m.result.method}}:{})
  });})})),
  standings:socialTable(state).map(x=>({id:aliases.get(x.id),name:x.name,wins:x.wins,played:x.played,diff:x.diff,ranked:x.played>0})),
  medals:state.done?socialPodium(state):[],
 };
}
const makeRow=({user,title,stamp,rehearsal,host=''})=>({
 trial_kind:SOCIAL_TRIAL_KIND,event_slug:bytes(16),title,owner_user_id:user.id,
 host_user_id:host,rehearsal,revoked:false,expiration_ms:stamp+30*DAY,
 host_expiration_ms:host?stamp+7*DAY:0,revision:0,state_json:'',setup_json:'',
 player_hash:'',player_expiration_ms:0
});
function sanitizeSetup(input,title){
 if(!object(input))throw Error('Provide event setup.');
 const form={...DEFAULT_SOCIAL,name:title,names:''};
 for(const k of props)if(Object.hasOwn(input,k)){
  if(typeof input[k]!=='string'&&typeof input[k]!=='number')throw Error('Check the setup values.');
  form[k]=input[k];
 }
 if(typeof form.name!=='string'||form.name.length>90||typeof form.names!=='string'||form.names.length>800)throw Error('Check the event title and guest names.');
 return form;
}
function waveScores(state,raw){
 if(!object(raw))throw Error('Enter scores for the current wave.');
 const courts=state.waves[state.index]?.courts||[];
 if(Object.keys(raw).length!==courts.length||!courts.every(m=>Object.hasOwn(raw,m.id)&&object(raw[m.id])))throw Error('Enter scores for every court in the wave.');
 return Object.fromEntries(courts.map(m=>{
  const {a,b,serving}=raw[m.id];
  if(!['string','number'].includes(typeof a)||!['string','number'].includes(typeof b)||!(serving===undefined||serving===''||serving==='A'||serving==='B'))throw Error('Check the score values.');
  return [m.id,{a,b,serving}];
 }));
}

// All trial access is from the verified account or a read-only player proof.
// It does not consult club memberships, create Club/Player records or use payments/comms.
export function makeSocialTrialService({findEvent,findPlayerEvent,insert,saveIfCurrent,findOneAccount,findApproval=async()=>null,writeApproval,listApprovedHosts=async()=>[],listHosted,clock=Date.now}){
 return async function handle({body,user}){
  if(!object(body)||typeof body.action!=='string')return result(400,{error:'Invalid Social Tournival action.'});
  const action=body.action,stamp=clock();
  if(action==='player_public'){
   if(!SECRET.test(typeof body.token==='string'?body.token:''))return missing();
   const hash=await hashSocialPlayer(body.token),row=await findPlayerEvent(hash);
   if(!active(row,stamp)||row.rehearsal!==false||row.player_hash!==hash||row.player_expiration_ms<=stamp)return missing();
   return result(200,{board:socialPlayerProjection(parse(row),row.title)});
  }
  if(!user?.id||!USER.test(user.id))return result(401,{error:'Sign in to RallyHub.'});
  if(action==='list_host_approvals'){
   if(user.role!=='admin')return missing();
   const hosts=await listApprovedHosts();
   return result(200,{hosts:hosts.map(({id,email,full_name})=>({id,email,name:full_name||email}))});
  }
  if(action==='host_approval'){
   if(user.role!=='admin')return missing();
   const email=typeof body.email==='string'?body.email.trim().toLowerCase():'';
   if(email.length>254||!EMAIL.test(email))return result(422,{error:'Enter an existing RallyHub sign-in email.'});
   const account=await findOneAccount(email);
   if(!account?.id||!USER.test(account.id)||account.role==='admin')return result(422,{error:'Use an existing non-admin RallyHub account.'});
   if(!['approved','revoked','status'].includes(body.decision))return result(400,{error:'Choose an approval action.'});
   if(body.decision!=='status')await writeApproval(account.id,body.decision,user.id);
   return result(200,{email,decision:await findApproval(account.id)||'not_approved'});
  }
  if(action==='my_tournaments'){
   if(user.role==='admin')return result(200,{admin:true,approved:false,events:[]});
   if(await findApproval(user.id)!=='approved')return result(200,{approved:false,events:[]});
   const rows=await listHosted(user.id,stamp);
   return result(200,{approved:true,events:rows.filter(row=>active(row,stamp)&&!row.rehearsal&&row.host_user_id===user.id).map(row=>{
    const state=parse(row);
    return {event:row.event_slug,title:state?.settings?.name||savedSetup(row)?.settings?.name||row.title,done:state?.done===true,revision:row.revision,createdDate:row.created_date??null,updatedDate:row.updated_date??null,...historyStatus(row,user,state)};
   })});
  }
  if(action==='new_tournament'){
   if(user.role==='admin'||await findApproval(user.id)!=='approved')return missing();
   let defaults={};
   if(body.fromEvent){
    if(typeof body.fromEvent!=='string'||!EVENT.test(body.fromEvent))return missing();
    const source=await findEvent(body.fromEvent);
    if(!active(source,stamp)||source.rehearsal!==false||source.host_user_id!==user.id)return missing();
    const state=parse(source);
    const settings=state?.settings||savedSetup(source)?.settings||readSetup(source)||{};
    defaults=Object.fromEntries(props.filter(k=>!['names','name','seedMode'].includes(k)&&Object.hasOwn(settings,k)).map(k=>[k,settings[k]]));
    if(body.copyPlayers===true)defaults.names=state?.ids?.map(id=>state.guests[id]).join('\n')||settings.names||'';
   }
   if(typeof body.title!=='string'||!body.title.trim()||body.title.trim().length>90)return result(422,{error:'Enter an event name of 1–90 characters.'});
   if(await findApproval(user.id)!=='approved')return missing();
   const row=await insert({...makeRow({user,title:eventTitle(body.title),stamp,rehearsal:false,host:user.id}),host_expiration_ms:0,expiration_ms:253402300799000,setup_json:JSON.stringify(defaults)});
   return result(201,snapshot(row,user,null,stamp));
  }
  if(action==='create_rehearsal'){
   if(user.role!=='admin')return missing();
   const row=await insert(makeRow({user,title:eventTitle(body.title),stamp,rehearsal:true}));
   return result(201,snapshot(row,user));
  }
  if(!EVENT.test(typeof body.event==='string'?body.event:''))return missing();
  const row=await findEvent(body.event);
  if(!active(row,stamp)||row.event_slug!==body.event)return missing();
  if(action==='scorer_load'||action==='scorer_save'){
   // An account grant is evaluated again on every call; no bearer access is granted by an event URL.
   if(row.rehearsal!==false)return missing();
   const approval=findApproval&&row.host_user_id ? await findApproval(row.host_user_id) : null;
   if(approval==='revoked'||(row.owner_user_id===row.host_user_id&&approval!=='approved'))return missing();
   const grant=courtGrants(row).find(x=>x.accountId===user.id&&x.expirationMs>stamp);
   if(!grant)return missing();
   const state=parse(row), view=scorerView(row,state,grant.court,stamp);
   if(action==='scorer_load')return result(200,{courtScore:view});
   if(!view.match||body.matchId!==view.match.id||body.revision!==row.revision)return conflict();
   if(view.score)return result(409,{error:'This score is already saved. Ask your host if it needs correcting.'});
   try{
    if(!state.rollingQualification)assertSocialCourtWave(state,body.waveIndex,body.startedAt,stamp);
    const {a,b,serving}=object(body.score)?body.score:{};
    if(!['string','number'].includes(typeof a)||!['string','number'].includes(typeof b)||![undefined,'','A','B'].includes(serving))return result(422,{error:'Check the score values.'});
    const next=state.rollingQualification?
     scoreSocialRollingQualification(state,{matchId:body.matchId,court:grant.court,revision:body.matchRevision},{a,b,serving},stamp):
     saveSocialCourt(state,view.match.id,{a,b,serving});
    const patch={state_json:JSON.stringify(next),revision:row.revision+1};
    if(!await saveIfCurrent(row,patch,stamp))return conflict();
    return result(200,{courtScore:scorerView({...row,...patch},next,grant.court,stamp)});
   }catch(e){return result(422,{error:String(e?.message||'Check the score.').slice(0,200)});}
  }
  const approval=owner(row,user)?null:row.host_user_id===user.id?await findApproval(user.id):null;
  if(!canHost(row,user,stamp,approval))return missing();
  const state=parse(row);
  const handoffTarget=async reservation=>{
   if(!reservation||!EVENT.test(reservation.event))return null;
   try{const target=await findEvent(reservation.event);
    return active(target,stamp)&&target.event_slug===reservation.event&&target.rehearsal===false&&
     target.owner_user_id===row.owner_user_id&&target.host_user_id===reservation.accountId?target:null;
   }catch{return null;}
  };
  if(action==='load'){
   const reservation=owner(row,user)&&row.rehearsal&&state?.guestHandoff;
   const target=reservation?await handoffTarget(reservation):null;
   return result(200,{...snapshot(row,user,state,stamp),repeatHosting:approval==='approved',...(reservation?{guestHandoff:target?{status:'ready',event:target.event_slug}:{status:'pending'}}:{})});
  }
  if(action==='observe_scores'){
   // This read is scoped by the same authorised host check above; only
   // return changed snapshots for an active scoring view on this event.
   if(row.rehearsal||!courtGrants(row).some(g=>g.expirationMs>stamp))return missing();
   if(!Number.isSafeInteger(body.revision)||body.revision<0||typeof body.scope!=='string')return result(400,{error:'Provide the current scoring revision.'});
   const scope=socialScoringObservationScope(state);
   if(!scope||scope!==body.scope||row.revision<=body.revision)return result(200,{unchanged:true});
   const latest=snapshot(row,user,state,stamp);
   return result(200,{...latest,repeatHosting:approval==='approved'});
  }
  if(action==='player_preview')return result(200,{board:socialPlayerProjection(state,row.title)});
  if(action==='create_guest_event'){
   if(!owner(row,user)||row.rehearsal!==true||!state?.done)return result(409,{error:'Finish and review your private rehearsal first.'});
   const email=typeof body.email==='string'?body.email.trim().toLowerCase():'';
   if(email.length>254||!EMAIL.test(email))return result(422,{error:'Enter the guest’s existing RallyHub sign-in email.'});
   const account=await findOneAccount(email);
   if(!account?.id||account.id===user.id||account.role==='admin')return result(422,{error:'Use the guest’s own existing, non-admin RallyHub account.'});
   const sameHandoff=async(reservation,sourceRevision)=>{
    if(!reservation||reservation.accountId!==account.id)return conflict();
    const target=await handoffTarget(reservation);
    return target?result(200,{...snapshot(target,user,parse(target),stamp),sourceRevision})
      :result(202,{pending:true,sourceRevision});
   };
   if(state.guestHandoff)return sameHandoff(state.guestHandoff,row.revision);
   if(!Number.isSafeInteger(body.revision)||body.revision!==row.revision)return conflict();
   const clean=makeRow({user,title:row.title.replace(/\s*—\s*private rehearsal$/i,''),stamp,rehearsal:false,host:account.id});
   const defaults=Object.fromEntries(props.filter(k=>k!=='names'&&k!=='name'&&k!=='seedMode').map(k=>[k,state.settings[k]]));
   const reservation={event:clean.event_slug,accountId:account.id};
   const sourceRevision=row.revision+1;
   if(!await saveIfCurrent(row,{state_json:JSON.stringify({...state,guestHandoff:reservation}),revision:sourceRevision},stamp)){
    const latest=await findEvent(row.event_slug);
    if(!active(latest,stamp)||latest.owner_user_id!==row.owner_user_id)return conflict();
    return sameHandoff(parse(latest)?.guestHandoff,latest.revision);
   }
   // Only the reservation winner may insert. An ambiguous timeout never retries insert.
   try{const guest=await insert({...clean,setup_json:JSON.stringify(defaults)});
    return result(201,{...snapshot(guest,user,parse(guest),stamp),sourceRevision});
   }catch{return sameHandoff(reservation,sourceRevision);}
  }
  if(!Number.isSafeInteger(body.revision)||body.revision!==row.revision)return conflict();
  if(state?.rollingQualification&&['setup','update_timing','confirm_seed_order','set_seed_mode','edit_qualification','start','end_qualification','finish','save_court','correct_court','advance_scored_wave'].includes(action))return conflict();
  if(action==='discard_tournament'||action==='delete_tournament'){
   // Ordinary approved host may remove only a tournament they own. Never mutate another host's event.
   if(approval!=='approved'||row.rehearsal!==false||row.owner_user_id!==user.id||row.host_user_id!==user.id||user.role==='admin')return missing();
   const policy=historyStatus(row,user,state);
   if(body.confirmed!==true)return result(422,{error:'Confirm removal of this tournament first.'});
   if(!policy.canDelete)return result(409,{error:'A round is active. Finish the round before removing this tournament.'});
   if(action==='discard_tournament'&&!policy.canDiscard)return result(409,{error:'This tournament has activity or shared links. Use Delete instead.'});
   if(await findApproval(user.id)!=='approved')return missing();
   const patch={revoked:true,revision:row.revision+1,player_hash:'',player_expiration_ms:0,court_grants_json:'[]'};
   if(!await saveIfCurrent(row,patch,stamp))return conflict();
   return result(200,{removed:true,event:row.event_slug});
  }
  const draft=savedSetup(row);
  if(draft&&!['save_event_setup','confirm_seed_order','set_seed_mode','create_saved_draw','reset_rehearsal','revoke_host'].includes(action))
   return result(422,{error:'Finish Seed Order and create the draw first.'});
  let patch,next=state,token;
  try{
   if(action==='appoint_scorer'||action==='remove_scorer'){
    if(row.rehearsal||!state||(state.done&&action==='appoint_scorer'))return missing();
    const court=body.court;
    if(!Number.isInteger(court)||court<1||court>state.settings.courts)return result(422,{error:'Choose a court in this event.'});
    const grants=courtGrants(row).filter(g=>g.expirationMs>stamp&&g.court!==court);
    if(action==='appoint_scorer'){
     const email=typeof body.email==='string'?body.email.trim().toLowerCase():'';
     if(email.length>254||!EMAIL.test(email))return result(422,{error:'Enter the helper’s RallyHub sign-in email.'});
     const account=await findOneAccount(email);
     if(!account?.id||account.role==='admin'||account.id===row.owner_user_id||account.id===row.host_user_id||grants.some(g=>g.accountId===account.id))
      return result(422,{error:'Use a separate RallyHub account not already appointed in this event.'});
     grants.push({court,accountId:account.id,email,expirationMs:Math.min(row.expiration_ms,row.host_expiration_ms>0?row.host_expiration_ms:row.expiration_ms,stamp+DAY)});
    }
    patch={court_grants_json:JSON.stringify(grants)};
   }else if(action==='save_event_setup'){
    if(state&&(state.current||state.index!==0||state.rollingQualification||state.done))return conflict();
    const settings=sanitizeSetup(body.settings,row.title);
    const generated=makeSocialSetup(settings,row.event_slug);
    const previous=draft?seedDraft(row,draft):state;
    const keep=previous&&socialSeedsConfirmed({...generated,originalSeedOrder:previous.originalSeedOrder,confirmedSeedRoster:previous.confirmedSeedRoster});
    patch={setup_json:JSON.stringify({settings,draft:{settings,order:keep?previous.originalSeedOrder:null,mode:keep?previous.settings.seedMode:'standings'}})};
   }else if(action==='create_saved_draw'){
    if(!draft||state&&(state.current||state.index!==0||state.rollingQualification||state.done))return conflict();
    const seeds=seedDraft(row,draft);
    if(!socialSeedsConfirmed(seeds)&&body.withoutSeeds!==true)return result(422,{error:'Save Seed Order or choose Continue without seeds.'});
    if(state&&body.replaceConfirmed!==true)return result(422,{error:'Confirm before replacing your existing draw.'});
    const generated=makeSocialSetup(draft.settings,row.event_slug);
    next=body.withoutSeeds===true?generated:{...generated,originalSeedOrder:seeds.originalSeedOrder,confirmedSeedRoster:seeds.confirmedSeedRoster,settings:{...generated.settings,seedMode:seeds.settings.seedMode}};
    patch={state_json:JSON.stringify(next),setup_json:JSON.stringify(draft.settings)};
   }else if(action==='setup'){
    if(state&&(state.current||state.index!==0))return conflict();
    next=makeSocialSetup(sanitizeSetup(body.settings,row.title),row.event_slug);
   }else if(action==='update_timing'){
    next=updateSocialTiming(state,body.timing);
   }else if(action==='confirm_seed_order'){
    if(draft){
     const seeds=confirmSocialSeeds(seedDraft(row,draft),body.order,body.reviewed,body.confirmed);
     patch={setup_json:JSON.stringify({settings:draft.settings,draft:{...draft,order:seeds.originalSeedOrder}})};
    }else next=confirmSocialSeeds(state,body.order,body.reviewed,body.confirmed);
   }else if(action==='set_seed_mode'){
    if(draft){
     const seeds=changeSocialSeedMode(seedDraft(row,draft),body.mode);
     patch={setup_json:JSON.stringify({settings:draft.settings,draft:{...draft,mode:seeds.settings.seedMode}})};
    }else next=changeSocialSeedMode(state,body.mode);
   }else if(action==='rebuild_legacy_knockout'){
    next=rebuildSocialKnockoutFromStandings(state,body.confirmed);
   }else if(action==='edit_qualification'){
    next=editSocialQualification(state,body.allocations);
   }else if(action==='start_rolling'){
    if(!state)return conflict();
    next=startSocialRollingQualification(state,stamp);
   }else if(action==='save_rolling_court'){
    if(!state?.rollingQualification)return conflict();
    next=scoreSocialRollingQualification(state,{matchId:body.matchId,court:body.court,revision:body.matchRevision},body.score,stamp);
   }else if(action==='pause_rolling'||action==='resume_rolling'){
    if(action==='pause_rolling'&&body.confirmed!==true)return conflict();
    next=setSocialRollingClosing(state,action==='pause_rolling',stamp);
   }else if(action==='finish_rolling_early'){
    next=finishSocialRollingEarly(state,body.confirmed);
   }else if(action==='correct_rolling_court'){
    next=correctSocialRollingResult(state,body);
   }else if(action==='start'){
    if(!state)return conflict();
    next=startSocialWave(state,body.minutes,stamp);
   }else if(action==='end_qualification'){
    next=earlySocialQualification(state,body.confirmed);
   }else if(action==='publish_knockout'){
    next=publishSocialKnockout(state,body.players);
   }else if(action==='adjust_clock'){
    next=adjustSocialClock(state,body.delta,stamp);
   }else if(['pause_clock','resume_clock','end_clock_early'].includes(action)){
    next=socialClockControl(state,action,stamp,{waveStartedAt:body.waveStartedAt,confirmed:body.confirmed});
   }else if(['save_court','correct_court','advance_scored_wave'].includes(action)){
    assertSocialCourtWave(state,body.waveIndex,body.startedAt,stamp);
    if(action==='advance_scored_wave')next=advanceSocialScoredWave(state);
    else {
     const previous=typeof body.matchId==='string'&&Object.hasOwn(state.current.savedScores||{},body.matchId)?state.current.savedScores[body.matchId]:null;
     if(action==='correct_court'&&(!previous||!object(body.expected)||JSON.stringify(previous)!==JSON.stringify(body.expected)))
      return result(409,{error:'That court changed. Review the latest score before correcting it.'});
     if(action==='save_court'&&previous)return result(409,{error:'That court already has a saved score. Use Correct score to change it.'});
     const {a,b,serving}=object(body.score)?body.score:{};
     if(!['string','number'].includes(typeof a)||!['string','number'].includes(typeof b)||![undefined,'','A','B'].includes(serving))return result(422,{error:'Check the score values.'});
     next=saveSocialCourt(state,body.matchId,body.score);
    }
   }else if(action==='finish'){
    if(!state||Object.keys(state.current?.savedScores||{}).length)return conflict();
    if(row.rehearsal!==true)assertSocialCourtWave(state,state.index,state.current?.startedAt,stamp);
    if(state.settings.format==='timed'&&state.current?.pausedRemainingMs!=null)return result(422,{error:'Resume or end the timer before saving scores.'});
    next=finishSocialWave(state,waveScores(state,body.scores));
   }else if(action==='issue_player'){
    if(!state||row.rehearsal)return result(409,{error:'Use Player preview in your private rehearsal.'});
    if(row.player_hash&&row.player_expiration_ms>stamp&&body.confirmedReplace!==true)return result(409,{error:'A player link is already active. Confirm Replace to invalidate it.'});
    token=bytes(24);
    patch={player_hash:await hashSocialPlayer(token),player_expiration_ms:Math.min(row.expiration_ms,stamp+DAY)};
   }else if(action==='revoke_host'){
    if(!owner(row,user)||row.rehearsal)return missing();
    patch={host_user_id:'',host_expiration_ms:0,court_grants_json:'',player_hash:'',player_expiration_ms:0};
   }else if(action==='reset_rehearsal'){
    if(!owner(row,user)||row.rehearsal!==true||body.confirmed!==true)return missing();
    next=null;
    if(draft)patch={state_json:'',setup_json:''};
   }else return result(400,{error:'Unknown Social Tournival action.'});
  }catch(e){return result(422,{error:String(e?.message||'Check the event input.').slice(0,200)});}
  patch={...patch,...(patch?{}:{state_json:next?JSON.stringify(next):''}),revision:row.revision+1};
  if(!owner(row,user)&&!canHost(row,user,clock(),await findApproval(user.id)))return missing();
  if(!await saveIfCurrent(row,patch,stamp))return conflict();
  return result(200,{...snapshot({...row,...patch},user,next,stamp),repeatHosting:approval==='approved',...(token?{playerToken:token}:{})});
 };
}
