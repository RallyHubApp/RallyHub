const roles=new Set(['event_manager','event_host']);
const openStatuses=new Set(['Draft']);
const clean=(v,n=180)=>String(v??'').trim().slice(0,n);
const canon=v=>clean(v).toLowerCase();
const active=(r,now)=>r.status==='active'&&(!r.starts_at||Date.parse(r.starts_at)<=now)&&(!r.ends_at||Date.parse(r.ends_at)>=now);
const fail=(msg,status=409)=>{throw Object.assign(new Error(msg),{status,tournivalSpondError:true});};
export async function allowedTournivalSpond(e,user,t,now=Date.now()){
  if(!user?.id||!t?.id||!t.tenant_id||!t.host_club_id||canon(t.format)!=='tournival')return false;
  if(user.role==='admin')return true;
  if(user.approval_status!=='approved'||user.active_tenant_id!==t.tenant_id||user.active_club_id!==t.host_club_id)return false;
  const [event,club]=await Promise.all([
    e.TournamentUserAccess.filter({tournament_id:t.id,tenant_id:t.tenant_id,user_id:user.id,status:'active'}),
    e.ClubUserAccess.filter({club_id:t.host_club_id,tenant_id:t.tenant_id,user_id:user.id,status:'active'})
  ]);
  return event.some(r=>active(r,now)&&roles.has(r.role))||club.some(r=>active(r,now)&&r.permission_bundle==='club_admin');
}
export function previouslyUsedKotcGroup(imports,scope,now=Date.now()){
  const min=now-90*86400000;
  const valid=imports.filter(row=>row.tenant_id===scope.tenant_id&&row.host_club_id===scope.host_club_id&&
    canon(row.format)==='king of the court'&&clean(row.kotc_spond_group_id,160)&&Date.parse(row.kotc_last_imported_at)>=min&&
    Date.parse(row.kotc_last_imported_at)<=now);
  const groups=new Set(valid.map(row=>clean(row.kotc_spond_group_id,160)));
  return groups.size===1&&new Set(valid.map(row=>row.id)).size>=2?[...groups][0]:null;
}
export function exactOccurrence(events,id,start){
  return events.find(x=>String(x.id)===id&&Date.parse(x.startTimestamp)===Date.parse(start));
}
export function attendeeRows(attendees,players,match){
  const valid=players.filter(p=>canon(p.status)==='active'&&!['archived','suspended','inactive','former_member'].includes(canon(p.relationship_status))&&clean(p.full_name));
  const won=new Set(), duplicates=new Set();
  const matches=attendees.map(a=>{
    const p=match(a,valid).matched;
    if(p){if(won.has(p.id))duplicates.add(p.id);won.add(p.id);}
    return {a,p};
  });
  return matches.sort((x,y)=>x.a.fullName.localeCompare(y.a.fullName,'en-IE')).map(({a,p})=>{
    const eligible=p&&!duplicates.has(p.id);
    return {spondId:String(a.spondId),name:clean(a.fullName),playerId:eligible?p.id:null,playerName:eligible?clean(p.full_name):null};
  });
}
const keyset=(items,k)=>new Set(items.map(x=>canon(x[k])).filter(Boolean));
export function rosterPlan({rows,selected,players,registrations,playerIds=[],capacity}){
  if(!Array.isArray(selected)||selected.length<1||selected.length>64||new Set(selected).size!==selected.length||selected.some(s=>typeof s!=='string'))fail('Select the players to import.',400);
  const bySource=new Map(rows.map(row=>[row.spondId,row]));
  const byPlayer=new Map(players.map(p=>[p.id,p]));
  const matched=selected.map(id=>byPlayer.get(bySource.get(id)?.playerId));
  if(matched.some(p=>!p))fail('The Spond roster or a player match changed. Preview the session again.');
  if(new Set(matched.map(p=>p.id)).size!==matched.length)fail('Two attendees resolve to the same player. Review the roster.');
  if(registrations.some(r=>r.registration_status==='waitlisted'))fail('Review this event’s waitlist before importing.');
  const activeRegs=registrations.filter(r=>['confirmed','pending_payment'].includes(r.registration_status));
  const ids=new Set(activeRegs.map(r=>r.player_id)), emails=keyset(activeRegs,'email'), persons=keyset(activeRegs,'person_id');
  const pending=new Set(activeRegs.filter(r=>r.registration_status==='pending_payment').map(r=>r.player_id));
  const add=matched.filter(p=>{
    if(pending.has(p.id))fail('A selected player has a pending registration. Review it before importing.');
    if(ids.has(p.id))return false;
    const email=canon(p.email), person=canon(p.person_id);
    if((email&&emails.has(email))||(person&&persons.has(person)))fail('A selected player matches another registration. Review the roster.');
    if(email)emails.add(email);if(person)persons.add(person);
    return true;
  });
  if(!Number.isInteger(capacity)||capacity<4||capacity>64||activeRegs.length+add.length>capacity||new Set([...playerIds,...matched.map(p=>p.id)]).size>capacity)fail('The selection exceeds the event capacity.');
  return {add,activeCount:activeRegs.length,matched};
}
export function canImportBeforeDraw(t){
  if(!openStatuses.has(t.status)||Number(t.event_fee_amount??0)!==0)return false;
  let state=t.tournival_state;
  try{if(typeof state==='string')state=JSON.parse(state);}catch{return false;}
  return !state?.drawPreparedAt&&!state?.actualStartedAt&&!state?.seedOrderConfirmed&&!state?.matches?.length&&!state?.rounds?.length;
}
export async function applyTournivalImport({e,tournament,rows,selected,players,operationId,now=new Date().toISOString()}){
  const t=tournament;
  if(!canImportBeforeDraw(t))fail('Import is available for no-fee Tournival drafts, before seeding or the draw.');
  if(!/^[a-f0-9-]{36}$/.test(operationId))fail('Import attempt ID required.',400);
  const scope={tournament_id:t.id,tenant_id:t.tenant_id,club_id:t.host_club_id};
  const event={id:t.id,tenant_id:t.tenant_id,host_club_id:t.host_club_id};
  const lock=crypto.randomUUID();
  const locked={...event,tournival_registration_lock:lock};
  const held=await e.Tournament.updateMany({...event,tournival_registration_lock:null},{$set:{tournival_registration_lock:lock}});
  if(held.updated!==1)fail('The roster is busy. Wait briefly, then preview again.');
  let hasCreated=false;
  async function undo(){
    const made=await e.TournivalRegistration.filter({...scope,registration_operation_id:operationId});
    for(const row of made)await e.TournivalRegistration.delete(row.id);
  }
  try{
    const [fresh]=await e.Tournament.filter(locked);
    if(!fresh||!canImportBeforeDraw(fresh))fail('The event changed. Check setup before importing.');
    const [played,registrations]=await Promise.all([
      e.TournivalSession.filter({tournament_id:t.id,tenant_id:t.tenant_id}),
      e.TournivalRegistration.filter(scope,'-registered_at',500)
    ]);
    if(played.length||registrations.length>=500)fail('The draw exists or the roster needs review.');
    const plan=rosterPlan({rows,selected,players,registrations,playerIds:fresh.player_ids||[],capacity:Number(fresh.max_players||32)});
    const ids=[...new Set([...(fresh.player_ids||[]),...plan.matched.map(p=>p.id)])];
    const capacity=plan.activeCount+plan.add.length;
    if(plan.add.length){
      hasCreated=true;
      const inserted=await e.TournivalRegistration.bulkCreate(plan.add.map(p=>({...scope,player_id:p.id,full_name:clean(p.full_name),...(p.person_id?{person_id:p.person_id}:{}),email:canon(p.email),mobile:clean(p.phone,40),
        registration_operation_id:operationId,registration_status:'confirmed',payment_status:'not_required',payment_reference:'manual:spond',
        amount_due:0,currency:fresh.event_currency||'EUR',registered_at:now,confirmed_at:now})));
      if(!Array.isArray(inserted)||inserted.length!==plan.add.length)fail('Could not save the full roster. Preview again before retrying.');
    }
    const selector={...locked,status:fresh.status,tournival_state:fresh.tournival_state??null};
    let saved;
    try{saved=await e.Tournament.updateMany(selector,{$set:{player_ids:ids,tournival_reserved_count:capacity}});}
    catch{
      // The update might have reached storage. Do not retry or remove confirmed names blindly.
      hasCreated=false;
      fail('Could not confirm the final roster update. Reopen Registrations and preview the event before retrying.',503);
    }
    if(saved.updated!==1)fail('The event changed before the roster was saved. Preview again.');
    return {success:true,added:plan.add.length,alreadyRegistered:plan.matched.length-plan.add.length};
  }catch(error){
    if(hasCreated){try{await undo();}catch{fail('Could not verify the roster rollback. Check Registrations before retrying.',503);}}
    throw error;
  }finally{await e.Tournament.updateMany(locked,{$set:{tournival_registration_lock:null}});}
}

