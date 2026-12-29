import {freezeKotcRoundStart,kotcRoundProfile,saveKotcProposedLayout} from '../../shared/kotcRoundScoring.mjs';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';

const RUNTIME_VERSION='kotc-start-2026-09-10-r8';
function nowIso(){return new Date().toISOString();}
function sleep(ms:number){return new Promise(resolve=>setTimeout(resolve,ms));}
function isRateLimit(error:any){return /rate limit|too many requests|\b429\b/i.test(String(error?.message||error||''));}
async function retry<T>(label:string,fn:()=>Promise<T>,attempts=5){let last:any;for(let i=0;i<attempts;i++){try{return await fn();}catch(error){last=error;if(!isRateLimit(error)||i===attempts-1)throw error;const delay=Math.min(1600,180*Math.pow(2,i))+Math.floor(Math.random()*80);console.warn('KOTC start rate limit — retrying',{label,attempt:i+1,delay});await sleep(delay);}}throw last;}
function validAccess(a:any,tenantId:string,sessionId:string){if(!a||a.status!=='active'||String(a.tenant_id)!==String(tenantId)||String(a.session_id)!==String(sessionId)||a.role!=='session_host')return false;const now=Date.now();if(a.starts_at&&Date.parse(a.starts_at)>now)return false;if(a.ends_at&&Date.parse(a.ends_at)<now)return false;return true;}

Deno.serve(async(req)=>{try{
 const base44=createClientFromRequest(req);const user=await base44.auth.me();if(!user)return Response.json({error:'Unauthorized',runtimeVersion:RUNTIME_VERSION},{status:401});
 const body=await req.json().catch(()=>({}));const sessionId=String(body.sessionId||''),roundId=String(body.roundId||''),commandId=String(body.commandId||'');
 if(!sessionId||!roundId||!commandId)return Response.json({error:'sessionId, roundId and commandId are required',runtimeVersion:RUNTIME_VERSION},{status:400});
 let session=(await retry('session read',()=>base44.asServiceRole.entities.KotcSession.filter({id:sessionId})))?.[0];if(!session)return Response.json({error:'KOTC session not found',runtimeVersion:RUNTIME_VERSION},{status:404});
 let allowed=user.role==='admin';let hostAccess:any=null;if(!allowed){const grants=await retry('access read',()=>base44.asServiceRole.entities.KotcSessionAccess.filter({session_id:session.id,user_id:user.id,status:'active'}));hostAccess=(grants||[]).find((a:any)=>validAccess(a,session.tenant_id,session.id))||null;allowed=!!hostAccess;}if(!allowed)return Response.json({error:'Primary session host access required',runtimeVersion:RUNTIME_VERSION},{status:403});
 let round=(await retry('round read',()=>base44.asServiceRole.entities.KotcRound.filter({id:roundId,session_id:session.id})))?.[0];if(!round)return Response.json({error:'Round not found',runtimeVersion:RUNTIME_VERSION},{status:404});
 // Lost-response/retry repair: once the round is started, make the session pointer/status agree
 // and return success. The host must never be stranded by a partial final acknowledgement.
 if(round.status==='started'){
   if(body.scoringMode&&kotcRoundProfile(session,round).mode!==body.scoringMode)return Response.json({error:'Round has already started with a different scoring format. Refresh to see the locked format.',runtimeVersion:RUNTIME_VERSION},{status:409});
   if(String(session.current_round_id||'')!==String(round.id)&&Number(session.current_round_number)>Number(round.round_number))return Response.json({error:'That round is no longer current.',runtimeVersion:RUNTIME_VERSION},{status:409});
   if(String(session.current_round_id||'')!==String(round.id)||Number(session.current_round_number)!==Number(round.round_number)||session.status==='ready'){
     session=await retry('repair started session',()=>base44.asServiceRole.entities.KotcSession.update(session.id,{status:'in_progress',current_round_id:round.id,current_round_number:round.round_number,revision:Number(session.revision||0)+1,last_command_id:commandId,actual_first_round_start:session.actual_first_round_start||round.started_at||nowIso()}));
   }
   const slots=await retry('started slots read',()=>base44.asServiceRole.entities.KotcRoundSlot.filter({round_id:round.id,session_id:session.id}));
   const matches=await retry('started matches read',()=>base44.asServiceRole.entities.KotcMatch.filter({round_id:round.id,session_id:session.id}));
   return Response.json({success:true,alreadyStarted:true,session,round,slots,matches,runtimeVersion:RUNTIME_VERSION});
 }
 if(round.id!==session.current_round_id||Number(round.round_number)!==Number(session.current_round_number))return Response.json({error:'Only the current proposed round can start.',runtimeVersion:RUNTIME_VERSION},{status:409});
 if(round.status!=='proposed')return Response.json({error:`Round cannot start from ${round.status}.`,runtimeVersion:RUNTIME_VERSION},{status:409});
 if(Number(body.expectedProposalRevision)!==Number(round.proposal_revision||1))return Response.json({error:'Round proposal changed since you opened it. Reloading is required before starting.',conflict:true,currentProposalRevision:Number(round.proposal_revision||1),runtimeVersion:RUNTIME_VERSION},{status:409});
 const slots=(await retry('slots read',()=>base44.asServiceRole.entities.KotcRoundSlot.filter({round_id:round.id,session_id:session.id}))).sort((a:any,b:any)=>Number(a.ladder_court_rank)-Number(b.ladder_court_rank)||String(a.team_side).localeCompare(String(b.team_side))||Number(a.slot_number)-Number(b.slot_number));
 const participants=await retry('participants read',()=>base44.asServiceRole.entities.KotcSessionParticipant.filter({session_id:session.id}));
 const lockRows=await retry('locks read',()=>base44.asServiceRole.entities.KotcFixedPair.filter({session_id:session.id,status:'active'}));
 const eligible=new Set((participants||[]).filter((p:any)=>['registered','confirmed','present','leaving_early'].includes(p.status)&&!(p.scheduled_departure_at&&Date.parse(p.scheduled_departure_at)<=Date.now())).map((p:any)=>String(p.id)));
 const requested=body.slotParticipantIds||{};const nextIds=slots.map((s:any)=>String(requested[s.id]||s.participant_id));const expected=Number(round.active_court_count||0)*4;
 if(slots.length!==expected||nextIds.length!==expected)return Response.json({error:`Round not ready: expected ${expected} court positions.`,runtimeVersion:RUNTIME_VERSION},{status:409});
 if(new Set(nextIds).size!==nextIds.length)return Response.json({error:'Round not ready: a player appears more than once.',runtimeVersion:RUNTIME_VERSION},{status:409});
 if(nextIds.some((id:string)=>!eligible.has(id)))return Response.json({error:'Round not ready: an unavailable player is assigned.',runtimeVersion:RUNTIME_VERSION},{status:409});
 const teams:any={};for(let i=0;i<slots.length;i++){const s=slots[i],key=`${s.ladder_court_rank}-${s.team_side}`;(teams[key]||(teams[key]=[])).push(nextIds[i]);}
 for(const team of Object.values(teams) as any[])if(team.length!==2)return Response.json({error:'Round not ready: every team must contain two players.',runtimeVersion:RUNTIME_VERSION},{status:409});
 const locks=(lockRows||[]).filter((p:any)=>p.pair_source==='host_selected');for(const l of locks){const a=String(l.participant1_id),b=String(l.participant2_id);if(nextIds.includes(a)&&nextIds.includes(b)&&!Object.values(teams).some((t:any)=>t.includes(a)&&t.includes(b)))return Response.json({error:`Round not ready: locked pair ${l.pair_name||''} is split.`,runtimeVersion:RUNTIME_VERSION},{status:409});}
 const now=nowIso();const firstSessionStart=!session.actual_first_round_start;
 const committed=await saveKotcProposedLayout({e:base44.asServiceRole.entities,session,round,expectedProposalRevision:Number(body.expectedProposalRevision),commandId,actorId:user.id,requested:body.slotParticipantIds||{},mode:body.scoringMode,kind:'start',now:Date.now(),finalPatch:{status:'started',confirmed_at:now,confirmed_by_user_id:user.id,started_at:now}});
 round=committed.round;const committedSlots=committed.slots,committedMatches=committed.matches;const changedCourts=new Set(committed.changes.map((c:any)=>slots.find((x:any)=>x.id===c.slotId)?.ladder_court_rank));
 const sessionUpdate:any={status:'in_progress',revision:Number(session.revision||0)+1,last_command_id:commandId,current_round_number:round.round_number,current_round_id:round.id};if(!session.actual_first_round_start)sessionUpdate.actual_first_round_start=now;
 session=await retry('session start save',()=>base44.asServiceRole.entities.KotcSession.update(session.id,sessionUpdate));
 // A time-limited trial receives live-event grace only after the first round has
 // successfully started while the original host grant is still valid. Setup alone
 // never extends access past trial expiry.
 if(firstSessionStart&&hostAccess?.ends_at){try{const originalEnd=Date.parse(hostAccess.ends_at);if(Number.isFinite(originalEnd)&&originalEnd>=Date.now()){const graceEnd=new Date(originalEnd+6*60*60*1000).toISOString();await retry('live-event host grace',()=>base44.asServiceRole.entities.KotcSessionAccess.update(hostAccess.id,{ends_at:graceEnd}));const scorerTokens=await retry('live scorer links read',()=>base44.asServiceRole.entities.KotcScorerToken.filter({session_id:session.id,status:'active'}));for(const token of scorerTokens||[]){if(!token.expires_at||Date.parse(token.expires_at)<Date.parse(graceEnd))await retry('live scorer grace',()=>base44.asServiceRole.entities.KotcScorerToken.update(token.id,{expires_at:graceEnd}));}}}catch(error){console.warn('KOTC live-event grace extension skipped',{sessionId:session.id,error:String((error as any)?.message||error)});}}
 try{await base44.asServiceRole.entities.AuditLog.create({tenant_id:session.tenant_id,club_id:session.club_id,user_id:user.id,action:'kotc_round_started',entity_type:'KotcRound',entity_id:round.id,scope_type:'KotcSession',scope_id:session.id,after_state:JSON.stringify({round_number:round.round_number,started_at:now,manual_courts:[...changedCourts]})});}catch(error){console.warn('KOTC start audit skipped',{sessionId:session.id,error:String((error as any)?.message||error)});}
 return Response.json({success:true,session,round,slots:committedSlots,matches:committedMatches,runtimeVersion:RUNTIME_VERSION});
}catch(error){return Response.json({error:(error as any)?.message||'Unexpected KOTC start error',runtimeVersion:RUNTIME_VERSION},{status:(error as any)?.known?(error as any).status:isRateLimit(error)?503:500});}});