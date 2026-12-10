import {effectivePlayerStage} from './effectivePlayerStage.ts';
import {decodeSportState,encodeSportState} from './sportStorage.ts';
import {playerSport} from './playerSport.ts';
import {createClientFromRequest} from 'npm:@base44/sdk@0.8.29';
const clean=(v:any,max=120)=>String(v??'').trim().slice(0,max);
async function digest(v:string){
 const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v));
 return Array.from(new Uint8Array(d),b=>b.toString(16).padStart(2,'0')).join('');
}
Deno.serve(async(req)=>{
 if(req.method!=='POST')return Response.json({error:'POST required'},{status:405});
 try{
  const base44=createClientFromRequest(req),body=await req.json().catch(()=>({}));
  const token=clean(body.token);
  let event:any,registration:any;
  const shared=/^event_[a-f0-9]{24}$/.test(token);
  if(shared){
   event=(await base44.asServiceRole.entities.Tournament.filter({id:token.slice(6)}))?.[0];
   if(!event||String(event.format).toLowerCase()!=='tournival'||!['fixtures','live','knockout','results'].includes(event.tournival_player_stage))return Response.json({error:'Player access is not open'},{status:404});
   const rows=await base44.asServiceRole.entities.TournivalRegistration.filter({tournament_id:event.id,tenant_id:event.tenant_id,registration_status:'confirmed'},'-created_date',500);
   if(body.action==='shared_roster')return Response.json({success:true,name:clean(event.name,180),players:rows.filter((r:any)=>r.player_id).map((r:any)=>({id:r.player_id,name:clean(r.full_name)}))});
   registration=rows.find((r:any)=>r.player_id===clean(body.playerId));
  }else if(body.action==='organiser_preview'){
   const user=await base44.auth.me().catch(()=>null);
   if(user?.role!=='admin')return Response.json({error:'Organiser access required'},{status:403});
   event=(await base44.asServiceRole.entities.Tournament.filter({id:clean(body.tournamentId)}))?.[0];
   if(event)registration=(await base44.asServiceRole.entities.TournivalRegistration.filter({id:clean(body.registrationId),tournament_id:event.id,tenant_id:event.tenant_id,registration_status:'confirmed'}))?.[0];
  }else{
  if(!/^trp_[a-f0-9]{48}$/.test(token))return Response.json({error:'Invalid personal link'},{status:404});
  const links=await base44.asServiceRole.entities.TournivalAccessToken.filter({
   token_hash:await digest(token),token_type:'player'
  },'-created_at',5);
  const link=links?.find((r:any)=>!r.revoked_at&&(!r.expires_at||Date.parse(r.expires_at)>Date.now()));
  if(!link)return Response.json({error:'Personal link has expired or was revoked'},{status:404});
  const [tournaments,registrations]=await Promise.all([
   base44.asServiceRole.entities.Tournament.filter({id:link.tournament_id}),
   base44.asServiceRole.entities.TournivalRegistration.filter({
    id:link.registration_id,tournament_id:link.tournament_id,tenant_id:link.tenant_id
   })
  ]);
  event=tournaments?.[0];registration=registrations?.[0];
  if(!event||!registration||event.tenant_id!==link.tenant_id||registration.player_id!==link.player_id||
     String(event.format).toLowerCase()!=='tournival')
    return Response.json({error:'Personal tournament record is unavailable'},{status:404});
  }
  if(!event||!registration||String(event.format).toLowerCase()!=='tournival')return Response.json({error:'Tournament record unavailable'},{status:404});
  // The private link is stable, but its response is constrained by the
  // organiser's release stage. Default is always registration-only.
  const stages=['registration','fixtures','live','knockout','results'];
  const configured=String(event.tournival_player_stage||'registration');
  const selected=stages.includes(configured)?configured:'registration';
  // Never release live competition data until the event has started.
  let stage=['Draft','Registration Open'].includes(event.status)&&
    ['live','knockout','results'].includes(selected)?'registration':selected;
  let stageIndex=stages.indexOf(stage);
  const sessions=stageIndex>0?await base44.asServiceRole.entities.TournivalSession.filter({
   tournament_id:event.id,tenant_id:event.tenant_id
  },'-created_at',5):[];
  if(sessions?.length>1)return Response.json({error:'Tournament state under reconciliation'},{status:409});
  const raw=sessions?.[0]?.state_json||event.tournival_state;
  let state:any=null;
  try{state=raw?await decodeSportState(raw):null}catch{}
  const eventCanProgress=!['Draft','Registration Open','Cancelled'].includes(event.status);
  if(eventCanProgress)stage=effectivePlayerStage(stage,state);
  stageIndex=stages.indexOf(stage);
  const version=await digest(JSON.stringify([stage,event.updated_date,event.status,registration.updated_date,registration.registration_status,registration.payment_status,registration.checked_in_at,state?.revision||0]));
  if(body.clientVersion===version)return Response.json({success:true,unchanged:true,version});
  const club=(await base44.asServiceRole.entities.Club.filter({
    id:event.host_club_id,tenant_id:event.tenant_id
  },'-updated_date',1))?.[0];
  const eventInfo={
    id:event.id,name:clean(event.name,180),date:event.start_date||'',
    venue:clean(event.location,240),status:event.status,
    startTime:clean(event.event_start_time,5),endTime:clean(event.event_end_time,5),
    mapUrl:/^https:\/\//.test(event.event_map_url||'')?clean(event.event_map_url,800):'',
    arrivalInfo:clean(event.event_player_info,2000),
    contactPhone:event.event_contact_phone_keep_private?'':clean(event.event_contact_phone,60),
    organiser:club?{
      id:club.id,name:clean(club.name,120),
      logo_url:clean(club.logo_url,1500),
      primary_colour:clean(club.primary_colour,32),
      secondary_colour:clean(club.secondary_colour,32)
    }:null
  };
  const receipt={
    success:true,version,stage,event:eventInfo,
    player:{id:registration.player_id,name:clean(registration.full_name,120),
      ...(shared?{}:{registrationStatus:registration.registration_status,paymentStatus:registration.payment_status,checkedIn:!!registration.checked_in_at})}
  };
  if(stageIndex===0)return Response.json({...receipt,displayNames:{},matches:[],knockout:[],
    revision:0,finalised:false});
  // Only non-sensitive roster display names: never return email, contact,
  // DUPR identity, fees or another player's registration details.
  const rosterIds=stageIndex>0&&Array.isArray(state?.playerIds)?state.playerIds:[];
  const roster=rosterIds.length?await base44.asServiceRole.entities.Player.filter({
    tenant_id:event.tenant_id
  },'-created_date',500):[];
  const displayNames=Object.fromEntries((roster||[]).filter((p:any)=>rosterIds.includes(p.id))
    .map((p:any)=>[p.id,clean(p.full_name,120)]));
  const sport=playerSport(state,stage,registration.player_id);
  // Only spin names the player view is already authorised to display.
  sport.spotPrizeCandidateIds=sport.spotPrizeCandidateIds.filter((id:string)=>typeof displayNames[id]==='string'&&!!displayNames[id].trim());
  return Response.json({...receipt,displayNames,...sport,revision:state?.revision||0});
 }catch(error){console.error('Tournival player portal error',(error as any)?.message||error);
  return Response.json({error:'Unable to retrieve personal tournament information'},{status:500});}
});