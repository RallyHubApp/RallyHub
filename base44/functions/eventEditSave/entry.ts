import {createClientFromRequest} from 'npm:@base44/sdk@0.8.51';
import {tournivalDetailsPatch,tournivalTimesValid} from './tournivalDetails.ts';

const fields='name start_date end_date location description event_category event_start_time event_end_time event_image_url event_image_position_x event_image_position_y event_image_zoom event_card_image_url event_card_position_x event_card_position_y event_card_zoom event_image_original_url event_image_source_type event_public_summary event_internal_info event_contact event_contact_phone event_contact_phone_hidden_until event_contact_phone_keep_private event_status_override event_registration_url event_registration_mode event_registration_open_at event_registration_close_at event_fee_text event_fee_amount event_currency event_booking_enabled event_private_invitation_token event_capacity event_waitlist_enabled event_booking_policy event_county event_country event_indoor_outdoor event_levels event_age_groups event_disciplines event_collaborators event_schedule event_eligibility event_player_info event_fees_cancellation event_source_url event_map_url event_latitude event_longitude event_member_visible event_public_visible event_featured_member event_featured_public event_publish_status event_published_at'.split(' ');
const clean=(value:any,max=1000)=>String(value??'').trim().slice(0,max);
const normal=(value:any)=>clean(value,1000).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]/g,'');
const urlKey=(value:any)=>{try{const u=new URL(clean(value));return u.hostname.toLowerCase().replace(/^www\./,'')+u.pathname.replace(/\/$/,'').toLowerCase()}catch{return ''}};

async function duplicateEvent(base44:any, source:any, excludeId=''){
  const candidates=await base44.asServiceRole.entities.Tournament.list('-created_date',1000);
  return (candidates||[]).find((row:any)=>{
    if(row.id===excludeId||row.status==='Archived')return false;
    const sourceKey=urlKey(source.event_source_url);
    const sameSource=sourceKey&&!sourceKey.endsWith('/events')&&sourceKey===urlKey(row.event_source_url);
    const sameEvent=!!source.start_date&&normal(row.name)===normal(source.name)
      &&String(row.start_date||'').slice(0,10)===String(source.start_date||'').slice(0,10)
      &&normal(row.location||row.event_county)===normal(source.location||source.event_county);
    return sameSource||sameEvent;
  });
}

Deno.serve(async req=>{try{
  const b=createClientFromRequest(req),u=await b.auth.me();
  if(!u)return Response.json({error:'Authentication required'},{status:401});
  const body=await req.json().catch(()=>({})),id=clean(body.eventId,180),source=body.event||{};

  let existing:any=null;
  if(id){
    const rows=await b.asServiceRole.entities.Tournament.filter({id},'-created_date',1);
    existing=rows?.[0];
    if(existing?.competition_engine==='shared_competition_v1')return Response.json({error:'Edit the shared competition from its sporting workspace.'},{status:409});
    if(!existing)return Response.json({error:'Event not found'},{status:404});
    const permitted=u.role==='admin'||(u.active_club_role==='club_admin'&&u.active_club_id===existing.host_club_id&&u.active_tenant_id===existing.tenant_id);
    if(!permitted)return Response.json({error:'Not authorised to edit this event'},{status:403});
  }else{
    const tenantId=clean(source.tenant_id,180),hostClubId=clean(source.host_club_id,180);
    if(!tenantId||!hostClubId)return Response.json({error:'Event host is required'},{status:400});
    const permitted=u.role==='admin'||(u.active_club_role==='club_admin'&&u.active_club_id===hostClubId&&u.active_tenant_id===tenantId);
    if(!permitted)return Response.json({error:'Not authorised to create an event for this organisation'},{status:403});
  }

  if(body.mode==='tournival_details'){
    if(existing?.format!=='Tournival'||!['Draft','Registration Open'].includes(existing.status))
      return Response.json({error:'Common event details can be edited here before the tournament is underway.'},{status:409});
    const details=tournivalDetailsPatch(source);
    if(!clean(details.name??existing.name)||!clean(details.start_date??existing.start_date))
      return Response.json({error:'Name and start date required'},{status:400});
    if(!tournivalTimesValid(details.event_start_time??existing.event_start_time,details.event_end_time??existing.event_end_time))
      return Response.json({error:'Enter both event times with the finish after the start.'},{status:400});
    if(details.venue_id){
      const allowed=await b.asServiceRole.entities.Venue.filter({
        id:details.venue_id,tenant_id:existing.tenant_id,club_id:existing.host_club_id
      },'-created_date',1);
      if(!allowed?.length)return Response.json({error:'Select a venue for this club.'},{status:400});
    }
    const duplicate=await duplicateEvent(b,{...existing,...details},id);
    if(duplicate)return Response.json({error:'An event with these details already exists. Open that event rather than creating a second listing.'},{status:409});
    const updated=await b.asServiceRole.entities.Tournament.updateMany({id,tenant_id:existing.tenant_id,host_club_id:existing.host_club_id,status:existing.status},{$set:details});
    if(updated.updated!==1)return Response.json({error:'The event changed. Refresh before editing its details.'},{status:409});
    const saved=await b.asServiceRole.entities.Tournament.filter({id,tenant_id:existing.tenant_id,host_club_id:existing.host_club_id},'-created_date',1);
    return Response.json({success:true,event:saved[0]});
  }
  const creatingTournival=!existing&&source.format==='Tournival';
  if(creatingTournival&&body.mode!=='draft')return Response.json({error:'Save the Tournival as a private draft first.'},{status:409});
  if(creatingTournival&&!tournivalTimesValid(source.event_start_time,source.event_end_time))
    return Response.json({error:'Enter both event times with the finish after the start.'},{status:400});

  const updates:any={};
  for(const key of fields)if(Object.prototype.hasOwnProperty.call(source,key))updates[key]=source[key];
  if(!String(updates.name??existing?.name??'').trim()||!String(updates.start_date??existing?.start_date??'').trim())return Response.json({error:'Name and start date required'},{status:400});
  if(updates.event_status_override&&!['save_the_date','full','cancelled','postponed'].includes(updates.event_status_override))return Response.json({error:'Invalid registration status'},{status:400});
  if(updates.event_status_override==='save_the_date'){updates.event_registration_mode='none';updates.event_registration_url='';updates.event_registration_open_at=null;updates.event_registration_close_at=null;}
  if(body.mode==='draft'){updates.event_publish_status='draft';updates.event_public_visible=false;updates.event_member_visible=false;updates.event_booking_enabled=false;}
  const privateMode=!!(updates.event_private_invitation_token||existing?.event_private_invitation_token);
  if(existing?.event_private_invitation_token&&updates.event_private_invitation_token!==undefined&&updates.event_private_invitation_token!==existing.event_private_invitation_token)return Response.json({error:'Invitation token cannot be replaced by the editor'},{status:409});
  if(updates.event_private_invitation_token&&!/^[a-f0-9]{64}$/.test(updates.event_private_invitation_token))return Response.json({error:'Invalid private invitation token'},{status:400});
  if(privateMode){updates.event_public_visible=false;updates.event_member_visible=false;}
  updates.event_booking_enabled=body.mode!=='draft'&&privateMode&&updates.event_registration_mode==='rallyhub'&&Number(updates.event_capacity)>0?true:!!(existing?.event_booking_enabled&&body.mode!=='draft');
  if(updates.event_booking_enabled&&Number(updates.event_fee_amount)>0&&updates.event_booking_policy?.payment_provider!=='sumup')return Response.json({error:'Paid event requires SumUp'},{status:400});
  if(updates.event_fee_amount!=null&&(!Number.isFinite(updates.event_fee_amount)||updates.event_fee_amount<0))return Response.json({error:'Invalid numeric event fee'},{status:400});

  // Mandatory server-side pre-publication gate, including Save As / cloned events.
  // Drafts remain editable; no public booking or payment is enabled until this passes.
  if(body.mode!=='draft'&&(updates.event_registration_mode??existing?.event_registration_mode)==='rallyhub'){
    const event={...existing,...updates};
    const date=clean(event.start_date,10),endDate=clean(event.end_date||date,10);
    const validDate=(v:string)=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v+'T12:00:00Z'));
    const clock=(v:any)=>/^([01]\d|2[0-3]):[0-5]\d$/.test(clean(v,5));
    if(!validDate(date)||!validDate(endDate)||endDate<date)return Response.json({error:'Pre-publication check failed: review event start/end dates.'},{status:409});
    if(!clock(event.event_start_time)||!clock(event.event_end_time)||event.event_end_time<=event.event_start_time)return Response.json({error:'Pre-publication check failed: enter valid start and finish times.'},{status:409});
    if(!clean(event.location)||!(Number(event.event_capacity)>0))return Response.json({error:'Pre-publication check failed: venue and capacity are required.'},{status:409});
    if(Number(event.event_fee_amount)>0&&event.event_booking_policy?.payment_provider!=='sumup')return Response.json({error:'Pre-publication check failed: paid booking must use SumUp.'},{status:409});
    const isTaster=/\btaster\b/i.test(clean(event.name));
    const purpose=isTaster?'event_booking_confirmed_taster_draft':'event_booking_confirmed';
    const templates=await b.asServiceRole.entities.CommunicationTemplate.filter({tenant_id:clean(event.tenant_id),purpose,status:'approved'},'-updated_date',20);
    if(templates.length!==1)return Response.json({error:`Pre-publication check failed: exactly one approved ${isTaster?'taster':'event'} booking confirmation template is required for the payment webhook.`},{status:409});
    const template=templates[0];
    const required=['subject_template','plain_text_template','html_template'];
    if(required.some(k=>!clean(template[k])))return Response.json({error:'Pre-publication check failed: confirmation template is incomplete.'},{status:409});
    // Both eventRegistration and paymentGatewayWebhook must resolve this same purpose.
    // This is a dry-run configuration check, not a real SumUp charge or sent email.
  }

  const duplicate=await duplicateEvent(b,{...existing,...source},id);
  if(duplicate)return Response.json({
    error:'This event is already listed in RallyHub. Keep one canonical event and add the other organisation as a collaborator rather than creating a second event or poster.',
    duplicate:true,existingEventId:duplicate.id,existingEventName:duplicate.name,
  },{status:409});

  if(existing?.format==='Tournival'&&Object.prototype.hasOwnProperty.call(updates,'event_capacity')){
    const capacity=updates.event_capacity;
    if(!Number.isInteger(capacity)||capacity<4)return Response.json({error:'Tournival capacity must be a whole number of at least four.'},{status:400});
    if(capacity<Number(existing.tournival_reserved_count||0))return Response.json({error:'Capacity cannot be lower than reserved places.'},{status:409});
    updates.max_players=capacity;
    const saved=await b.asServiceRole.entities.Tournament.updateMany({id,tournival_reserved_count:existing.tournival_reserved_count??null},{$set:updates});
    if(saved.updated!==1)return Response.json({error:'Registrations changed while saving. Refresh and retry.'},{status:409});
    const rows=await b.asServiceRole.entities.Tournament.filter({id},'-created_date',1);
    return Response.json({success:true,event:rows[0]});
  }
  if(existing){
    const saved=await b.asServiceRole.entities.Tournament.update(id,updates);
    return Response.json({success:true,event:saved});
  }

  updates.tenant_id=clean(source.tenant_id,180);
  updates.host_club_id=clean(source.host_club_id,180);
  updates.event_slug=clean(source.event_slug,180);
  updates.event_verified_organiser=u.role==='admin'&&source.event_verified_organiser===true;
  updates.format=clean(source.format,100)||'Event';
  updates.status=clean(source.status,80)||'Draft';
  if(creatingTournival){
    const places=source.event_capacity??32;
    if(!Number.isInteger(places)||places<4||places>200)return Response.json({error:'Enter a whole Tournival capacity from 4 to 200.'},{status:400});
    if(source.venue_id){
      const allowed=await b.asServiceRole.entities.Venue.filter({
        id:source.venue_id,tenant_id:updates.tenant_id,club_id:updates.host_club_id
      },'-created_date',1);
      if(!allowed?.length)return Response.json({error:'Select a venue for this club.'},{status:400});
      updates.venue_id=source.venue_id;
    }
    Object.assign(updates,{status:'Draft',event_category:'tournament',max_players:places,
      kotc_num_courts:4,player_ids:[],partner_pairs:[],event_fee_amount:null,event_fee_text:'',
      event_registration_mode:'none',event_registration_url:'',event_registration_open_at:null,event_registration_close_at:null,
      event_private_invitation_token:null,event_booking_enabled:false,tournival_player_stage:'registration'});
  }
  const saved=await b.asServiceRole.entities.Tournament.create(updates);
  return Response.json({success:true,event:saved});
}catch(e){console.error('eventEditSave',e);return Response.json({error:'Could not save event'},{status:500})}});
