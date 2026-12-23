import {allowedTournivalSpond,canImportBeforeDraw} from '../functions/spondIntegrationWorking/tournivalSpondRoster.mjs';
import {exactIds} from './kotcDraftLock.mjs';
const token=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v);
const fail=(message,status=409)=>{throw Object.assign(Error(message),{status,tournivalRosterError:true});};
const norm=v=>String(v??'').trim().toLowerCase();
const active=r=>['confirmed','pending_payment'].includes(r.registration_status);
const scoped=(t,s)=>s?.mode==='yellow'&&[s.tenantId,s.clubId,s.rehearsalId].every(token)&&t?.tenant_id===s.tenantId&&t?.host_club_id===s.clubId;
export function planNativeTournival({t,registrations,players,occurrenceId}){
 if(!canImportBeforeDraw(t)||!token(occurrenceId)||!Array.isArray(registrations)||registrations.length>=500||!Array.isArray(players)||!players.length||players.length>64)fail('Use an unstarted no-fee draft and exact approved roster.');
 const marker='manual:rallyhub:'+occurrenceId, ids=t.player_ids??[];
 if(!Array.isArray(ids)||!ids.every(token)||new Set(ids).size!==ids.length)fail('Review duplicate manual roster entries.');
 if(!players.every(p=>token(p.id)&&token(p.person_id)&&p.tenant_id===t.tenant_id&&p.club_id===t.host_club_id&&p.status==='Active'&&p.relationship_type==='member'&&p.relationship_status==='active'&&String(p.full_name||'').trim())||new Set(players.map(p=>p.id)).size!==players.length||new Set(players.map(p=>p.person_id)).size!==players.length)fail('Every player needs an active verified club link.');
 const source=new Set(players.map(p=>p.id)), booked=registrations.filter(active), prev=registrations.filter(r=>r.payment_reference===marker);
 if(registrations.some(r=>r.registration_status==='waitlisted'))fail('Review the competition waitlist first.');
 if(registrations.some(r=>String(r.payment_reference||'').startsWith('manual:rallyhub:')&&r.payment_reference!==marker&&active(r)))fail('The draft is linked to another occurrence.');
 if(prev.some(r=>active(r)&&!source.has(r.player_id)))fail('A previously imported player is no longer attending. Review roster before syncing.');
 if(booked.some(r=>!token(r.id)||!token(r.player_id))||new Set(booked.map(r=>r.player_id)).size!==booked.length)fail('Existing registrations need identity review.');
 // Do not conceal a prior partial provider write, regardless of the next operation ID.
 // Roster projection and prior native registrations must reconcile before another sync.
 if(prev.some(r=>active(r)!==ids.includes(r.player_id)))fail('Previous import or manual removal incomplete. Reconcile registrations and roster before retrying.',503);
 const incomingContacts=players.map(p=>norm(p.email)).filter(Boolean);
 if(new Set(incomingContacts).size!==incomingContacts.length)fail('Different verified player records have the same verified contact; review roster.');
 const registered=new Map(booked.map(r=>[r.player_id,r])), retained=players.filter(p=>prev.some(r=>r.player_id===p.id&&!active(r)));
 const add=players.filter(p=>{
  const existing=registered.get(p.id);
  if(existing){if(existing.registration_status!=='confirmed'||existing.person_id!==p.person_id)fail('Existing registration needs review.');return false;}
  if(retained.some(x=>x.id===p.id))return false;
  if(booked.some(r=>r.person_id===p.person_id||(norm(p.email)&&norm(r.email)===norm(p.email))))fail('A different player record has the same verified contact.');
  return true;
 });
 const targetIds=[...new Set([...ids,...players.filter(p=>!retained.some(x=>x.id===p.id)).map(p=>p.id)])];
 const distinct=new Set([...targetIds,...booked.map(r=>r.player_id)]);
 const capacity=Number(t.max_players);
 if(!Number.isSafeInteger(capacity)||capacity<4||capacity>64||distinct.size>capacity)fail('Import would exceed the event capacity.');
 return {add,targetIds,count:distinct.size,retained:retained.length,already:players.length-add.length-retained.length,marker};
}
export async function importNativeTournival({e,user,tournament,scope,occurrenceId,expectedSourceRevision,readHandoff,operationId,now=new Date().toISOString()}){
 if(!scoped(tournament,scope)||!await allowedTournivalSpond(e,user,tournament))fail('Draft not available.',404);
 if(!token(occurrenceId)||!Number.isSafeInteger(expectedSourceRevision)||typeof readHandoff!=='function'||!/^[a-f0-9-]{36}$/i.test(operationId))fail('Select exact session and operation.');
 const read=async()=>{const r=await readHandoff({accountId:user.id,scope,occurrenceId,targetId:tournament.id,format:'tournival',selection:'confirmed'}),h=r?.handoff;
  if(r?.status!=='ready'||h?.format!=='tournival'||h?.selection!=='confirmed'||h?.targetId!==tournament.id||h?.occurrenceId!==occurrenceId||
   h.tenantId!==scope.tenantId||h.clubId!==scope.clubId||h.rehearsalId!==scope.rehearsalId||!Number.isSafeInteger(h.revision)||!h.playerIds?.length||h.playerIds.length>64||!exactIds(h.playerIds,h.playerIds))fail('Verified session roster not available.');return h;};
 const initial=await read();if(initial.revision!==expectedSourceRevision)fail('Session changed. Refresh.');
 const target={id:tournament.id,tenant_id:scope.tenantId,host_club_id:scope.clubId}, lock=crypto.randomUUID(), held={...target,tournival_registration_lock:lock};
 const claim=await e.Tournament.updateMany({...target,tournival_registration_lock:null},{$set:{tournival_registration_lock:lock}});if(claim.updated!==1)fail('Roster busy. Refresh.');
 const regScope={tournament_id:tournament.id,tenant_id:scope.tenantId,club_id:scope.clubId};
 try{
  const freshRows=await e.Tournament.filter(held);if(freshRows.length!==1)fail('Draft changed.');const t=freshRows[0];
  if(!scoped(t,scope)||!await allowedTournivalSpond(e,user,t)||!canImportBeforeDraw(t))fail('Draft already seeded or started.');
  const played=await e.TournivalSession.filter({tournament_id:t.id,tenant_id:scope.tenantId});if(played.length)fail('Draw exists; use live roster tools.');
  const current=await read();if(current.revision!==initial.revision||!exactIds(current.playerIds,initial.playerIds))fail('Session changed during import.');
  const players=await e.Player.filter({tenant_id:scope.tenantId,club_id:scope.clubId,id:{$in:current.playerIds}},'id',65);
  if(!exactIds(players.map(p=>p.id),current.playerIds))fail('Verified player links not available.');
  const registrations=await e.TournivalRegistration.filter(regScope,'id',500);const plan=planNativeTournival({t,registrations,players,occurrenceId});
  // Refuse to silently retry a previous incomplete bulk creation.
  const prior=registrations.filter(r=>r.registration_operation_id===operationId);
  if(prior.length&&plan.add.length)fail('Previous import incomplete. Review roster.',503);
  const last=await read();if(last.revision!==current.revision||!exactIds(last.playerIds,current.playerIds))fail('Session changed during import.');
  if(plan.add.length){
   const made=await e.TournivalRegistration.bulkCreate(plan.add.map(p=>({...regScope,player_id:p.id,person_id:p.person_id,full_name:String(p.full_name).trim().slice(0,120),email:norm(p.email),mobile:String(p.phone||'').slice(0,40),registration_operation_id:operationId,registration_status:'confirmed',payment_status:'not_required',payment_reference:plan.marker,amount_due:0,currency:t.event_currency||'EUR',registered_at:now,confirmed_at:now})));
   if(!Array.isArray(made)||!exactIds(made.map(p=>p.player_id),plan.add.map(p=>p.id))||made.some(p=>p.registration_operation_id!==operationId))fail('Import may be incomplete. Reconcile registrations before retrying.',503);
  }
  const recheck=await e.TournivalRegistration.filter(regScope,'id',500);
  if(recheck.length>=500||!exactIds(recheck.filter(active).map(r=>r.player_id),[...new Set([...registrations.filter(active).map(r=>r.player_id),...plan.add.map(p=>p.id)])]))fail('Registration changed. Reconcile before retrying.',503);
  const finalSource=await read();if(finalSource.revision!==current.revision||!exactIds(finalSource.playerIds,current.playerIds))fail('Source changed after registration write; reconcile before retrying.',503);
  const selector={...held,status:t.status,tournival_state:t.tournival_state??null,player_ids:t.player_ids??null,tournival_reserved_count:t.tournival_reserved_count??null};
  const saved=await e.Tournament.updateMany(selector,{$set:{player_ids:plan.targetIds,tournival_reserved_count:plan.count}});
  if(saved.updated!==1)fail('Draft changed after registration write; review registrations before retrying.',503);
  return {success:true,added:plan.add.length,alreadyRegistered:plan.already,retainedManualRemovals:plan.retained};
 }finally{await e.Tournament.updateMany(held,{$set:{tournival_registration_lock:null}});}
}
