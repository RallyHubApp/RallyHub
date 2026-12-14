import {validInterclubSafetyGrant,practiceSafetyEvent,competitionSafetyWritesEnabled,verifiedCompetitionVenue} from './competitionPolicy.mjs';
import {createClientFromRequest} from 'npm:@base44/sdk@0.8.48';
import {activeHost,validateReport} from './policy.js';
import {readCccAccess} from './accessGate.js';
import {isConfiguredHost} from './hostPolicy.js';
import {qualificationState,kitState,approvedGuidance} from './readiness.js';
import {managedTypes,adminPayload} from './adminPolicy.js';
import {reconcileIncidentStock} from './incidentStock.js';
import {applyStockUsage} from './stockPolicy.js';
import {delegatedSafetyActor} from './delegatedPolicy.js';
import {handleSubmission} from './submission.js';
const writesEnabled=()=>Deno.env.get('SAFETY_WRITES_ENABLED')==='true';
// Owner-approved Tournival incident reporting; other sources retain existing gate.
const tournivalWritesEnabled=()=>Deno.env.get('SAFETY_WRITES_ENABLED')!=='false';
const fail=(error:string,status=400)=>Response.json({error},{status});
Deno.serve(async req=>{
 if(req.method!=='POST')return fail('POST required',405);
 try{
 const sdk=createClientFromRequest(req),user=await sdk.auth.me().catch(()=>null);
 const body=await req.json(),e=sdk.asServiceRole.entities;
 if(!user&&body.source!=='tournival')return fail('Authentication required',401);
 if(body.source==='tournival'){
 const token=typeof body.token==='string'?body.token:'';
 let link:any=null;
 if(token){
 if(token.startsWith('event_')){
 if(!user)return fail('Authentication required',401);
 const grants=await e.TournivalAccessToken.filter({tournament_id:token.slice(6),token_type:'host_account',host_user_id:user.id});
 link=grants.find(l=>!l.revoked_at&&Date.parse(l.expires_at)>Date.now());
 }else{
 if(!/^th_[0-9a-f]{48}$/.test(token))return fail('Invalid host link',403);
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
 const hash=Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,'0')).join('');
 const links=await e.TournivalAccessToken.filter({token_hash:hash,token_type:'host'},'-created_at',5);
 link=links?.find(l=>!l.revoked_at&&Date.parse(l.expires_at)>Date.now());
 }
 if(!link)return fail('Host link expired or revoked',403);
 }else if(!user)return fail('Authentication required',401);
 const event=(await e.Tournament.filter(link?{id:link.tournament_id,tenant_id:link.tenant_id}:{id:body.tournamentId,tenant_id:user.active_tenant_id}))?.[0];
 if(!event||String(event.format).toLowerCase()!=='tournival'||!event.host_club_id)return fail('Tournival unavailable',404);
 const scope={tenant_id:event.tenant_id,club_id:event.host_club_id};
 const session={id:event.id,venue_id:event.venue_id,rehearsal:false};
 const actor=link?delegatedSafetyActor(link,event,session):((await readCccAccess(sdk,user,scope.tenant_id,scope.club_id)).admin?user.id:null);
 if(!actor)return fail('Safety host permission required',403);
 const venue=event.venue_id?(await e.Venue.filter({...scope,id:event.venue_id}))?.[0]:null;
 if(body.action==='event_reports'){if(link)return fail('Administrator required',403);const rows=await e.SafetyIncident.filter({...scope,session_id:event.id,source:'tournival',status:'submitted'},'-incident_at',100);return Response.json({success:true,rows});}
 if(body.action==='context'){
 const profile=venue?(await e.SafetyVenueProfile.filter({...scope,venue_id:venue.id}))?.[0]:null;
 return Response.json({success:true,venue:venue?{id:venue.id,name:venue.name,address:venue.address}:null,profile:profile?.verified_at?{eircode:profile.eircode,aed_location:profile.aed_location,ambulance_access:profile.ambulance_access,kit_location:profile.kit_location}:null});
 }
 if(body.action==='stock_options')return Response.json({success:true,items:[]});
 if(body.action==='validate'){const errors=validateReport(body);if(!venue)errors.push('Verified venue reference required');return Response.json({success:!errors.length,errors,submissionEnabled:tournivalWritesEnabled()&&!!venue});}
 if(['reserve','submit'].includes(body.action)){
 if(!tournivalWritesEnabled()||!venue)return fail('Safety writes disabled or venue unavailable',409);
 if(body.stockItems?.length)return fail('Inventory not configured; record supplies in notes',400);
 try{return Response.json(await handleSubmission(e.SafetyIncident,scope,session,actor,body,e.SafetyKitItem));}catch(err){return fail(err.message,409);}
 }
 return fail('Unsupported safety action',400);
 }
 if(body.action==='admin_host_links'){
 const scope={tenant_id:user.active_tenant_id,club_id:user.active_club_id};
 if(!scope.tenant_id||!scope.club_id||!(await readCccAccess(sdk,user,scope.tenant_id,scope.club_id)).admin)return fail('Club administrator required',403);
 const links=await e.TournivalAccessToken.filter({...scope,token_type:'host'},'-created_date',100);
 return Response.json({success:true,items:links.filter(l=>!l.revoked_at&&Date.parse(l.expires_at)>Date.now()).map(l=>({id:l.id,eventId:l.tournament_id,expires:l.expires_at,enabled:l.safety_reporting_enabled===true}))});
 }
 if(body.action==='my_followups'){
 const scope={tenant_id:user.active_tenant_id,club_id:user.active_club_id};
 if(!(await readCccAccess(sdk,user,scope.tenant_id,scope.club_id)).admin)return fail('Club administrator required',403);
 const rows=await e.SafetyFollowUp.filter({...scope,assigned_to:user.id,status:'open'},'due_at',100);
 return Response.json({success:true,items:rows.map(r=>({id:r.id,due_at:r.due_at,kind:r.kind})),possiblyTruncated:rows.length===100});
 }
 if(body.action==='admin_list'){
 const scope={tenant_id:user.active_tenant_id,club_id:user.active_club_id};
 if(!scope.tenant_id||!scope.club_id||!(await readCccAccess(sdk,user,scope.tenant_id,scope.club_id)).admin)return fail('Club administrator required',403);
 if(!managedTypes.includes(body.entity)&&body.entity!=='SafetyIncident')return fail('Unsupported record type');
 const rows=await e[body.entity].filter(body.entity==='SafetyIncident'?{...scope,status:'submitted'}:scope,'-created_date',100);
 return Response.json({success:true,rows,possiblyTruncated:rows.length===100});
 }
 if(['admin_validate','admin_save','admin_edit','admin_incident_stock','admin_stock','admin_close_followup','admin_grant_host'].includes(body.action)){
 const scope={tenant_id:user.active_tenant_id,club_id:user.active_club_id};
 if(!scope.tenant_id||!scope.club_id||!(await readCccAccess(sdk,user,scope.tenant_id,scope.club_id)).admin)return fail('Club administrator required',403);
 try{
 if(body.action==='admin_grant_host'){
 if(!writesEnabled()||typeof body.enabled!=='boolean')return fail('Grant unavailable',409);
 const rows=await e.TournivalAccessToken.filter({...scope,id:body.linkId,token_type:'host'});
 if(rows.length!==1||rows[0].revoked_at||!(Date.parse(rows[0].expires_at)>Date.now()))return fail('Host link unavailable',404);
 const result=await e.TournivalAccessToken.updateMany({...scope,id:body.linkId,token_type:'host'},{$set:{safety_reporting_enabled:body.enabled}});
 return Response.json({success:result.updated===1});
 }
 if(body.action==='admin_close_followup'){
 if(!writesEnabled())return fail('Safety writes disabled',409);
 const result=await e.SafetyFollowUp.updateMany({...scope,id:body.id,status:'open'},{$set:{status:'closed'}});
 return Response.json({success:result.updated===1});
 }
 if(body.action==='admin_incident_stock'){
 if(!writesEnabled())return fail('Safety writes disabled',409);
 const reports=await e.SafetyIncident.filter({...scope,id:body.id,status:'submitted'});
 if(reports.length!==1)return fail('Report unavailable',404);
 return Response.json({success:true,movements:await reconcileIncidentStock(e.SafetyKitItem,scope,reports[0],body.items)});
 }
 if(body.action==='admin_stock'){
 if(!writesEnabled())return fail('Safety writes disabled',409);
 return Response.json({success:true,...await applyStockUsage(e.SafetyKitItem,scope,body.itemId,body.movementId,body.quantity,body.direction)});
 }
 const payload=adminPayload(body.entity,body.record);
 if(body.action==='admin_validate')return Response.json({success:true,payload,saveEnabled:writesEnabled()});
 if(!writesEnabled())return fail('Safety writes disabled',409);
 if(body.entity==='SafetyVenueProfile'&&!(await e.Venue.filter({...scope,id:payload.venue_id})).length)return fail('Venue unavailable',404);
 if(body.entity==='SafetyFollowUp'&&!(await e.SafetyIncident.filter({...scope,id:payload.incident_id,status:'submitted'})).length)return fail('Incident unavailable',404);
 if(body.entity==='SafetyFirstAider'&&!(await e.ClubMembership.filter({...scope,person_id:payload.person_id,membership_status:'paid_active'})).length)return fail('Active member required',404);
 if(body.entity==='SafetyFollowUp'&&payload.assigned_to!==user.id){
 const grants=await e.ClubUserAccess.filter({...scope,user_id:payload.assigned_to,status:'active',permission_bundle:'club_admin'});
 if(!grants.some(g=>(!g.starts_at||Date.parse(g.starts_at)<=Date.now())&&(!g.ends_at||Date.parse(g.ends_at)>Date.now())))return fail('Active club administrator required',403);
 }
 if(body.action==='admin_edit'){
 if(!['SafetyVenueProfile','SafetyFirstAider','SafetyKitItem'].includes(body.entity))return fail('Record requires dedicated workflow',409);
 const rows=await e[body.entity].filter({...scope,id:body.id});
 if(rows.length!==1)return fail('Record unavailable',404);
 const old=rows[0];
 if(body.entity==='SafetyKitItem'){
 if(payload.quantity!==old.quantity||payload.kit_id!==old.kit_id)return fail('Use stock movement controls',409);
 delete payload.quantity;
 const result=await e.SafetyKitItem.updateMany({...scope,id:old.id,revision:old.revision},{$set:{...payload,revision:old.revision+1}});
 return Response.json({success:result.updated===1,id:result.updated===1?old.id:null});
 }
 if(body.entity==='SafetyVenueProfile'){if(payload.venue_id!==old.venue_id)return fail('Venue cannot change',409);Object.assign(payload,{verified_at:'',verified_by:''});}
 if(body.entity==='SafetyFirstAider'){if(payload.person_id!==old.person_id)return fail('Person cannot change',409);Object.assign(payload,{verified_by:''});}
 const result=await e[body.entity].updateMany({...scope,id:old.id,updated_date:old.updated_date},{$set:payload});
 return Response.json({success:result.updated===1,id:result.updated===1?old.id:null});
 }
 const record=await e[body.entity].create({...payload,...scope,...(body.entity==='SafetyKitItem'?{revision:1,applied_movements:[]}: {})});
 if(!record?.id)return fail('Save not confirmed',409);
 return Response.json({success:true,id:record.id});
 }catch(err){return fail(err.message);}
 }
 if(body.action==='admin_summary'){
 const scope={tenant_id:user.active_tenant_id,club_id:user.active_club_id};
 if(!scope.tenant_id||!scope.club_id||!(await readCccAccess(sdk,user,scope.tenant_id,scope.club_id)).admin)return fail('Club administrator required',403);
 const names=['SafetyIncident','SafetyVenueProfile','SafetyFirstAider','SafetyKitItem','SafetyFollowUp','SafetyGuidance'];
 const rows=await Promise.all(names.map(name=>e[name].filter(scope,'-created_date',100)));
 return Response.json({success:true,counts:Object.fromEntries(names.map((name,i)=>[name,rows[i].length])),readiness:{qualificationReview:rows[2].filter(r=>qualificationState(r)!=='current').length,stockReview:rows[3].filter(r=>kitState(r)!=='ready').length,guidancePending:rows[5].filter(r=>!approvedGuidance(r)).length},possiblyTruncated:rows.some(r=>r.length===100)});
 }
 if(typeof body.sessionId!=='string')return fail('Session required');
 let session:any,allowed=false;
 if(body.source==='kotc'){
 session=(await e.KotcSession.filter({id:body.sessionId}))?.[0];
 if(session){const grants=await e.KotcSessionAccess.filter({tenant_id:session.tenant_id,club_id:session.club_id,session_id:session.id,user_id:user.id,status:'active'});allowed=grants.some(g=>activeHost(g));}
 }else if(body.source==='interclub'){
 const event=(await e.ClubChallengeEvent.filter({id:body.sessionId}))?.[0];
 if(!event?.tournament_id||!event.host_club_id||!event.tenant_id)return fail('Session unavailable',404);
 const tournament=(await e.Tournament.filter({id:event.tournament_id,tenant_id:event.tenant_id,host_club_id:event.host_club_id}))?.[0];
 if(!tournament)return fail('Session unavailable',404);
 session={id:event.id,tenant_id:event.tenant_id,club_id:event.host_club_id,venue_id:tournament.venue_id};
 if(user.role!=='admin'){
 const [grants,organisers]=await Promise.all([
 e.TournamentUserAccess.filter({tournament_id:event.tournament_id,tenant_id:event.tenant_id,user_id:user.id,status:'active'}),
 e.ClubChallengeScorer.filter({challenge_event_id:event.id,tenant_id:event.tenant_id,user_id:user.id,active:true}),
 ]);
 allowed=(grants||[]).some(a=>validInterclubSafetyGrant(a,event.tenant_id,'tournament'))||(organisers||[]).some(a=>validInterclubSafetyGrant(a,event.tenant_id,'organiser'));
 }
 }else if(body.source==='activity'){
 session=(await e.ClubActivity.filter({id:body.sessionId,tenant_id:user.active_tenant_id,club_id:user.active_club_id}))?.[0];
 if(session){const access=await readCccAccess(sdk,user,session.tenant_id,session.club_id);
 const venue=(await e.Venue.filter({id:session.venue_id,tenant_id:session.tenant_id,club_id:session.club_id,status:'active'}))?.[0];
 const configs=await e.MembershipVenueHostConfig.filter({tenant_id:session.tenant_id,club_id:session.club_id,active:true},'-updated_date',100);
 allowed=access.admin||(access.member&&user.approval_status==='approved'&&configs.length<100&&isConfiguredHost(configs,venue,user.email));}
 }else return fail('Unsupported session source');
 if(!session||!session.tenant_id||!session.club_id)return fail('Session unavailable',404);
 const scope={tenant_id:session.tenant_id,club_id:session.club_id};
 if(!allowed&&!(await readCccAccess(sdk,user,scope.tenant_id,scope.club_id)).admin)return fail('Host access required',403);
 const competition=['kotc','interclub'].includes(body.source);
 const enabled=competition?competitionSafetyWritesEnabled(Deno.env.get('SAFETY_COMPETITION_WRITES_ENABLED'),Deno.env.get('SAFETY_WRITES_ENABLED')):writesEnabled();
 if(competition&&body.action==='event_reports'){
 if(!(await readCccAccess(sdk,user,scope.tenant_id,scope.club_id)).admin)return fail('Administrator required',403);
 const rows=await e.SafetyIncident.filter({...scope,source:body.source,session_id:session.id,status:'submitted'},'-incident_at',100);
 return Response.json({success:true,rows});
 }
 if(body.action==='stock_options'){if(competition&&!writesEnabled())return Response.json({success:true,items:[]});return Response.json({success:true,items:(await e.SafetyKitItem.filter(scope,'item_name',100)).map(i=>({id:i.id,name:i.item_name,kit:i.kit_id,quantity:i.quantity}))});}
 const writingReport=['reserve','submit','validate'].includes(body.action);
 let parentTournament:any=null;
 if(body.source==='kotc'&&session.tournament_id&&(writingReport||body.action==='context')){
 parentTournament=(await e.Tournament.filter({id:session.tournament_id,tenant_id:scope.tenant_id,host_club_id:scope.club_id}))?.[0];
 if(!parentTournament&&writingReport)return fail('Session unavailable',404);
 }
 const configuredVenueId=session.venue_id||parentTournament?.venue_id;
 const venue=(body.action==='context'||(competition&&writingReport))&&configuredVenueId?
   (await e.Venue.filter({...scope,id:configuredVenueId}))?.[0]:null;
 if(body.action==='context'){
 const profiles=venue?await e.SafetyVenueProfile.filter({...scope,venue_id:venue.id},'-verified_at',2):[];
 const profile=profiles[0];
 const display=competition?profiles.length===1&&verifiedCompetitionVenue(profile):!!profile?.verified_at;
 return Response.json({success:true,venue:venue?{id:venue.id,name:venue.name,address:venue.address}:null,profile:display?{eircode:profile.eircode,aed_location:profile.aed_location,ambulance_access:profile.ambulance_access,kit_location:profile.kit_location,verified_at:profile.verified_at}:null});
 }
 if(competition&&writingReport){
 if(body.rehearsal===true||practiceSafetyEvent(session)||practiceSafetyEvent(parentTournament))return fail('Practice sessions never save incident reports',409);
 if(body.source==='interclub'){
 const practice=await e.ClubChallengeAudit.filter({tenant_id:scope.tenant_id,challenge_event_id:session.id,action:'practice_roster_loaded'},'-created_date',1);
 const firstDummy=await e.ClubChallengeParticipant.filter({tenant_id:scope.tenant_id,challenge_event_id:session.id,unique_identity_key:'gate3-club-a-1'},'-created_date',1);
 if(practice?.length||firstDummy?.length)return fail('Practice sessions never save incident reports',409);
 }
 // Incident records are anchored by the authorised session even without a venue profile.
 // Never take a venue ID or emergency information from the report body.
 session={...session,venue_id:venue?.id};
 if((!writesEnabled()||!venue)&&Array.isArray(body.stockItems)&&body.stockItems.length)return fail('Record supplies used without adjusting inventory',409);
 }
 if(['reserve','submit'].includes(body.action)){if(!enabled)return fail('Safety writes disabled',409);try{return Response.json(await handleSubmission(e.SafetyIncident,scope,session,user.id,body,e.SafetyKitItem,{allowMissingVenue:competition}));}catch(err){return fail(err.message,409);}}
 if(body.action==='validate'){
 const errors=validateReport(body);
 if(!competition&&!session.venue_id)errors.push('Verified venue reference required');
 return Response.json({success:errors.length===0,errors,submissionEnabled:enabled});
 }
 return fail('Action unavailable pending security acceptance',409);
 }catch{return fail('Safety service unavailable',500);}
});
