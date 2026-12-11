import {decodeSportState,encodeSportState} from './sportStorage.ts';

const clean=(value:any,max=120)=>String(value??'').trim().slice(0,max);
const hasEmail=(value:string)=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const active=(value:any)=>!['inactive','former_member','archived','suspended'].includes(String(value||'').toLowerCase());
const oldMember= (rows:any[],id:string)=>rows.find(r=>r.player_id===id&&r.registration_status==='confirmed');
const sportShowsReplacement=(s:any,outgoing:string,incoming:string)=>
 !!s?.playerIds?.includes(incoming)&&!s?.withdrawnPlayerIds?.includes(incoming)&&
 (s?.rosterHistory||[]).some((r:any)=>r.playerId===outgoing&&r.incoming===incoming&&r.action==='replace');
const tokenHex=(value:Uint8Array)=>Array.from(value,b=>b.toString(16).padStart(2,'0')).join('');

export function replacementContact(person:any,player:any,prior:any){
 // A linked Person is the authoritative contact. Don't take contact from the old player
 // or copy private notes, consent, or payment identity. Don't mail a shared address.
 const candidate=clean(person?.primary_email,180).toLowerCase();
 const same=candidate&&candidate===clean(prior?.email,180).toLowerCase();
 return {full_name:clean(person?.full_name||player.full_name),email:hasEmail(candidate)&&!same?candidate:'',
   mobile:clean(person?.mobile||player.phone,50),person_id:person?.id};
}

export async function completeReplacementHandover(base44:any,{tournament,actor,outgoing,incoming,beforeDraw,deliver,audit}:any){
 const e=base44.asServiceRole.entities;
 if(!outgoing||!incoming||outgoing===incoming||String(tournament.format).toLowerCase()!=='tournival'||
   !tournament.host_club_id||!['Draft','Registration Open','In Progress'].includes(tournament.status))
   throw Error('A permanent replacement in an open club Tournival is required.');
 const scope={tenant_id:tournament.tenant_id,club_id:tournament.host_club_id,tournament_id:tournament.id};
 const eventScope={id:scope.tournament_id,tenant_id:scope.tenant_id,host_club_id:scope.club_id};
 const lockId=crypto.randomUUID();
 const lock=await e.Tournament.updateMany({...eventScope,tournival_registration_lock:null},{$set:{tournival_registration_lock:lockId}});
 if(lock.updated!==1)throw Error('Registration is busy. Use Retry player access shortly.');
 let noticeBody:any=null,personalPath:string|undefined,accessStatus='needs_review',beforeDrawSaved=false;
 try{
  const fresh=(await e.Tournament.filter({...eventScope,tournival_registration_lock:lockId},'-updated_date',1))?.[0];
  const sessions=await e.TournivalSession.filter(scope,'-created_date',2);
  if(!fresh||!['Draft','Registration Open','In Progress'].includes(fresh.status)||sessions.length>1||sessions[0]?.rehearsal)
   throw Error('Official event state unavailable.');
  const session=sessions[0];
  const current=await decodeSportState(session?.state_json||fresh.tournival_state);
  if(current?.rehearsal||['Completed','Cancelled'].includes(current?.status)||current?.knockoutState)
   throw Error('Player replacement is closed for this competition.');
  const projection=Array.isArray(fresh.player_ids)?fresh.player_ids:[];
  let sportSaved=sportShowsReplacement(current,outgoing,incoming);
  if(!beforeDraw&&!sportSaved)throw Error('Save the permanent player change in the draw first.');
  if(beforeDraw&&current?.rounds?.length&&!sportSaved)throw Error('Fixtures have already been generated. Refresh before replacing.');
  const [players,rows]=await Promise.all([
   e.Player.filter({id:incoming,tenant_id:scope.tenant_id,club_id:scope.club_id},'-updated_date',2),
   e.TournivalRegistration.filter(scope,'-registered_at',500)
  ]);
  if(players.length!==1||rows.length>=500||String(players[0]?.status).toLowerCase()!=='active'||!players[0]?.person_id)
   throw Error('Replacement must be a uniquely linked active club player.');
  const player=players[0];
  const [people,members]=await Promise.all([
   e.Person.filter({id:player.person_id,tenant_id:scope.tenant_id},'-updated_date',2),
   e.ClubMembership.filter({person_id:player.person_id,tenant_id:scope.tenant_id,club_id:scope.club_id},'-updated_date',30)
  ]);
  if(people.length!==1||!members.some((m:any)=>active(m.membership_status)))throw Error('Active club membership is required.');
  const priorRows=rows.filter((r:any)=>r.player_id===outgoing&&['confirmed','withdrawn'].includes(r.registration_status));
  const prior=oldMember(priorRows,outgoing)||priorRows[0];
  if(priorRows.filter((r:any)=>r.registration_status==='confirmed').length>1||prior?.rehearsal)
   throw Error('Outgoing registration needs review.');
  const existing=rows.filter((r:any)=>r.player_id===incoming||r.person_id===player.person_id);
  const marker='tournival-replacement:'+outgoing+':'+incoming;
  let row=existing.find((r:any)=>r.registration_operation_id===marker&&r.registration_status==='confirmed'&&!r.rehearsal);
  if(existing.some((r:any)=>r!==row&&r.registration_status!=='withdrawn'))
   throw Error('The incoming player already has a registration. Review it before retrying access.');
  if(!row&&prior?.registration_status!=='confirmed'&&
   rows.filter((r:any)=>['confirmed','pending_payment'].includes(r.registration_status)).length>=Number(fresh.max_players||32))
   throw Error('There is no confirmed registration place to transfer.');
  if(prior?.registration_status==='withdrawn'&&!row&&!sportSaved)
   throw Error('Another host already withdrew this player.');
  if(beforeDraw&&!sportSaved){
   if(!projection.includes(outgoing)||projection.includes(incoming))throw Error('The roster changed. Refresh before replacing.');
   const swap=(ids:string[])=>ids.map(id=>id===outgoing?incoming:id);
   const now=new Date().toISOString();
   const next={...(current||{}),playerIds:swap(current?.playerIds||projection),
     ...(Array.isArray(current?.seedOrder)?{seedOrder:swap(current.seedOrder)}:{}),
     rosterHistory:[...(current?.rosterHistory||[]),{playerId:outgoing,incoming,action:'replace',at:now}],
     revision:Number(current?.revision||0)+1,lastOperationId:lockId};
   if(!next.playerIds.includes(incoming))throw Error('Seeded roster changed. Refresh before replacing.');
   if(session){
    const changed=await e.TournivalSession.updateMany({id:session.id,...scope,state_revision:session.state_revision},
     {$set:{state_json:await encodeSportState(next),state_revision:next.revision,last_operation_id:lockId,updated_at:now}});
    if(changed.updated!==1)throw Error('Sporting setup changed. Refresh before replacing.');
    beforeDrawSaved=true;
   }
   const changed=await e.Tournament.updateMany({...eventScope,tournival_registration_lock:lockId,player_ids:projection},
    {$set:{player_ids:swap(projection),tournival_state:JSON.stringify(next)}});
   if(changed.updated!==1)throw Error('Roster changed. Refresh and retry player access.');
   beforeDrawSaved=true;
   sportSaved=true;
  }
  if(beforeDraw&&sportSaved&&!beforeDrawSaved&&!current?.rounds?.length&&projection.includes(outgoing)&&!projection.includes(incoming)){
   const repaired=await e.Tournament.updateMany({...eventScope,tournival_registration_lock:lockId,player_ids:projection},
    {$set:{player_ids:projection.map((id:string)=>id===outgoing?incoming:id),tournival_state:JSON.stringify(current)}});
   if(repaired.updated!==1)throw Error('Roster changed. Refresh and retry player access.');
   beforeDrawSaved=true;
  }
  if(!sportSaved)throw Error('Permanent roster change was not confirmed.');
  if(!row){
   const contact=replacementContact(people[0],player,prior);
   if(contact.email&&rows.some((r:any)=>r.player_id!==incoming&&r.registration_status==='confirmed'&&clean(r.email,180).toLowerCase()===contact.email))contact.email='';
   const now=new Date().toISOString();
   // An official legacy fixture can have no outgoing registration. Don't claim a
   // payment, transfer one, refund it, or add a new charge.
   row=await e.TournivalRegistration.create({...scope,...contact,player_id:incoming,
    registration_status:'confirmed',payment_status:'not_required',amount_due:0,
    currency:fresh.event_currency||'EUR',registered_at:now,confirmed_at:now,
    registration_operation_id:marker});
  }
  if(prior?.registration_status==='confirmed'){
   const retired=await e.TournivalRegistration.updateMany({id:prior.id,...scope,registration_status:'confirmed'},
     {$set:{registration_status:'withdrawn',withdrawn_at:new Date().toISOString()}});
   if(retired.updated!==1)throw Error('The outgoing entry changed. Retry player access.');
  }
  if(prior?.id)await e.TournivalAccessToken.updateMany({...scope,registration_id:prior.id,token_type:'player',revoked_at:null},
   {$set:{revoked_at:new Date().toISOString()}});
  const links=await e.TournivalAccessToken.filter({...scope,registration_id:row.id,player_id:incoming,token_type:'player'},'-created_at',20);
  if(links.some((l:any)=>!l.revoked_at&&(!l.expires_at||Date.parse(l.expires_at)>Date.now())))return {success:true,registrationId:row.id,accessStatus:'already_linked'};
  const token='trp_'+tokenHex(crypto.getRandomValues(new Uint8Array(24)));
  const hash=tokenHex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))));
  await e.TournivalAccessToken.create({...scope,token_hash:hash,token_type:'player',player_id:incoming,registration_id:row.id,created_at:new Date().toISOString(),created_by_user_id:actor.id});
  personalPath='/tournival/player/'+token;
  accessStatus=row.email?'needs_review':'missing_email';
  if(row.email)noticeBody={tenantId:scope.tenant_id,clubId:scope.club_id,eventId:scope.tournament_id,
    sourceRecordId:'player-link:'+row.id,operationId:marker,purpose:'tournival_player_link',
    recipient:{id:row.id,personId:row.person_id,name:row.full_name,email:row.email,mobile:row.mobile},
    fields:{FIRST_NAME:row.full_name.split(' ')[0],FULL_NAME:row.full_name,EVENT_NAME:String(fresh.name||''),
      PLAYER_LINK:'https://rallyhub.ie'+personalPath}};
  await audit?.({outgoing,incoming,registrationId:row.id,hadEmail:!!row.email});
 }catch(error){
  if(beforeDrawSaved)return {success:true,accessStatus:'needs_review',needsRetry:true};
  throw error;
 }finally{
  await e.Tournament.updateMany({...eventScope,tournival_registration_lock:lockId},{$set:{tournival_registration_lock:null}});
 }
 if(noticeBody){
  try{
   const delivery=await deliver(noticeBody);
   accessStatus=delivery?.automaticallySent?'sent':delivery?.queued?'queued':'needs_review';
  }catch{accessStatus='needs_review';}
 }
 return {success:true,accessStatus,personalPath};
}
