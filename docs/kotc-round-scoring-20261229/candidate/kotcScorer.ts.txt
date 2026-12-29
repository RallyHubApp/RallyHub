import {kotcRoundScoringSession,kotcScoringSessionForMatch,readKotcScoringRound,publicKotcRoundScoring} from '../../shared/kotcRoundScoring.mjs';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';

const RESOLVED=new Set(['completed','retired','abandoned','not_played']);
const SCORER_CORRECTION_WINDOW_MS=90*1000;
function int0(v:any){const n=Number(v);return Number.isInteger(n)&&n>=0?n:null;}
function sleep(ms:number){return new Promise(resolve=>setTimeout(resolve,ms));}
function isRateLimit(error:any){return /rate limit|too many requests|\b429\b/i.test(String(error?.message||error||''));}
async function withRateLimitRetry<T>(label:string,fn:()=>Promise<T>,attempts=6){let last:any;for(let i=0;i<attempts;i++){try{return await fn();}catch(error){last=error;if(!isRateLimit(error)||i===attempts-1)throw error;const delay=Math.min(2600,300*Math.pow(2,i))+Math.floor(Math.random()*140);console.warn('KOTC scorer rate limit — retrying',{label,attempt:i+1,delay});await sleep(delay);}}throw last;}

function validScore(body:any,session:any){const a=int0(body.teamAScore),b=int0(body.teamBScore);if(a==null||b==null)return {error:'Scores must be non-negative whole numbers.'};if(a>99||b>99)return {error:'KOTC scores cannot exceed 99.'};if (session.scoring_mode === 'first_court_to_target') {
    const target=Number(session.score_target||11);
    if (a===target&&b===target) return {error:'Both teams cannot reach the first-to-11 target.'};
    if (Math.max(a,b)>target) return {error:`No score may exceed ${target} in first-court-to-target mode.`};
    if (a===b) {
      if (!['A','B'].includes(body.servingSideAtHorn)) return {error:'Select the serving team to resolve this tied court.'};
      return {a,b,winner:body.servingSideAtHorn,method:'timed_serving_tiebreak'};
    }
    return {a,b,winner:a>b?'A':'B',method:'normal'};
  }
  if(session.scoring_mode==='timed'){if(a===b){if(!['A','B'].includes(body.servingSideAtHorn))return {error:'A tied timed match requires the serving side at the horn.'};return {a,b,winner:body.servingSideAtHorn,method:'timed_serving_tiebreak'};}return {a,b,winner:a>b?'A':'B',method:'normal'};}if(a===b)return {error:'First-to scoring requires a winner.'};const target=Number(session.score_target||11),cap=Number(session.score_cap||0),winner=Math.max(a,b),loser=Math.min(a,b);if(winner<target)return {error:`Winner must reach at least ${target}.`};if(cap>0&&winner>cap)return {error:`Score cannot exceed cap of ${cap}.`};if(session.win_by_two&&winner-loser<2&&!(cap>0&&winner===cap))return {error:'Winner must lead by 2 unless the score cap is reached.'};if(!session.win_by_two&&winner>target&&!(cap>0&&winner===cap))return {error:`Match should finish when a team reaches ${target}.`};return {a,b,winner:a>b?'A':'B',method:'normal'};}
async function resolveToken(base44:any,token:string){const row=(await withRateLimitRetry('scorer token read',()=>base44.asServiceRole.entities.KotcScorerToken.filter({token,status:'active'})))?.[0];if(!row)throw new Error('Scorer link is invalid or revoked.');return row;}
function publicToken(){const b=new Uint8Array(32);crypto.getRandomValues(b);return Array.from(b).map(x=>x.toString(16).padStart(2,'0')).join('');}
async function ensureResultsShare(base44:any,session:any,scorer:any){const rows=await withRateLimitRetry('scorer results share read',()=>base44.asServiceRole.entities.KotcSessionShare.filter({session_id:session.id,status:'active'}));let share=(rows||[]).sort((a:any,b:any)=>Date.parse(b.created_date||0)-Date.parse(a.created_date||0))[0]||null;if(!share)share=await withRateLimitRetry('scorer results share create',()=>base44.asServiceRole.entities.KotcSessionShare.create({tenant_id:session.tenant_id,club_id:session.club_id,session_id:session.id,tournament_id:session.tournament_id,token:publicToken(),status:'active',created_by_user_id:scorer.created_by_user_id||undefined}));return share;}
function timerState(session:any){let t:any={};try{t=session.timer_state_json?JSON.parse(session.timer_state_json):{};}catch{}if(t.running&&t.deadlineAt)t.remainingSeconds=Math.max(0,Math.ceil((Date.parse(t.deadlineAt)-Date.now())/1000));return t;}
function lockActive(match:any){return !!(match?.scoring_lock_owner&&match?.scoring_lock_expires_at&&Date.parse(match.scoring_lock_expires_at)>Date.now());}
function lockSeconds(match:any){return match?.scoring_lock_expires_at?Math.max(0,Math.ceil((Date.parse(match.scoring_lock_expires_at)-Date.now())/1000)):0;}
function scorerCorrectionOpen(match:any,clientId:string){if(!RESOLVED.has(match?.status)||!clientId||String(match?.scorer_correction_owner_client_id||'')!==String(clientId)||!match?.completed_at)return false;return Date.now()-Date.parse(match.completed_at)<=SCORER_CORRECTION_WINDOW_MS;}
function scorerCorrectionSeconds(match:any,clientId:string){if(!scorerCorrectionOpen(match,clientId))return 0;return Math.max(0,Math.ceil((Date.parse(match.completed_at)+SCORER_CORRECTION_WINDOW_MS-Date.now())/1000));}

Deno.serve(async req=>{try{
 const base44=createClientFromRequest(req);const body=await req.json().catch(()=>({}));const token=String(body.token||'');if(!token)return Response.json({error:'Token required'},{status:400});
 const scorer=await resolveToken(base44,token);const session=(await withRateLimitRetry('scorer session read',()=>base44.asServiceRole.entities.KotcSession.filter({id:scorer.session_id})))?.[0];if(!session)return Response.json({error:'Session not found'},{status:404});
 const requestedAction=String(body.action||'state');const clientId=String(body.clientId||'').trim();
 if(['completed','finalised'].includes(session.status)){
   const share=await ensureResultsShare(base44,session,scorer);
   return Response.json({success:true,finished:true,results_path:`/kotc-live/${share.token}`,session:{name:session.name,status:session.status,current_round_number:session.current_round_number}});
 }
 if(scorer.expires_at&&Date.parse(scorer.expires_at)<Date.now())return Response.json({error:'Scorer link has expired.'},{status:410});
 const round=(await withRateLimitRetry('scorer round read',()=>base44.asServiceRole.entities.KotcRound.filter({id:session.current_round_id,session_id:session.id})))?.[0]||null;
 if(['claim','heartbeat','release'].includes(requestedAction)){
  if(!clientId)return Response.json({error:'Scorer device id required'},{status:400});
  if(session.status!=='in_progress'||round?.status!=='started')return Response.json({error:'Court scoring is only available while the current round is live.'},{status:409});
  const match=(await withRateLimitRetry('scorer current match read',()=>base44.asServiceRole.entities.KotcMatch.filter({id:String(body.matchId||''),session_id:session.id,round_id:round.id})))?.[0];if(!match)return Response.json({error:'Current-round match not found'},{status:404});
  if(requestedAction==='release'){if(String(match.scoring_lock_owner||'')===clientId)await withRateLimitRetry('scorer release lock',()=>base44.asServiceRole.entities.KotcMatch.update(match.id,{scoring_lock_owner:null,scoring_lock_acquired_at:null,scoring_lock_expires_at:null}));return Response.json({success:true,released:true});}
  if(requestedAction==='claim'){
   if(RESOLVED.has(match.status)&&!scorerCorrectionOpen(match,clientId))return Response.json({error:`Court ${match.ladder_court_rank} is already saved. The scorer correction window has closed; the host can still correct this result.`,saved:true,read_only:true},{status:423});
   const roundMatches=await withRateLimitRetry('scorer claim round matches',()=>base44.asServiceRole.entities.KotcMatch.filter({round_id:round.id,session_id:session.id}));const mine=(roundMatches||[]).find((m:any)=>String(m.id)!==String(match.id)&&String(m.scoring_lock_owner||'')===clientId&&lockActive(m));if(mine)return Response.json({error:`This device is already scoring Court ${mine.ladder_court_rank}. Save or cancel that court first.`,locked:true,retry_after_seconds:lockSeconds(mine)},{status:423});
  }
  if(lockActive(match)&&String(match.scoring_lock_owner)!==clientId)return Response.json({error:`Court ${match.ladder_court_rank} is being scored on another device.`,locked:true,retry_after_seconds:lockSeconds(match)},{status:423});
  if(requestedAction==='heartbeat'&&String(match.scoring_lock_owner||'')!==clientId)return Response.json({error:'Your scoring lock is no longer active. Tap Edit Score again.'},{status:423});
  const now=new Date().toISOString(),expires=new Date(Date.now()+90*1000).toISOString();
  await withRateLimitRetry('scorer claim lock write',()=>base44.asServiceRole.entities.KotcMatch.update(match.id,{scoring_lock_owner:clientId,scoring_lock_acquired_at:match.scoring_lock_acquired_at||now,scoring_lock_expires_at:expires}));
  await new Promise(r=>setTimeout(r,35));const verify=(await withRateLimitRetry('scorer claim verify',()=>base44.asServiceRole.entities.KotcMatch.filter({id:match.id,session_id:session.id})))?.[0];
  if(!verify||String(verify.scoring_lock_owner||'')!==clientId||!lockActive(verify))return Response.json({error:`Court ${match.ladder_court_rank} was claimed by another scorer.`,locked:true,retry_after_seconds:lockSeconds(verify)},{status:423});
  return Response.json({success:true,claimed:true,lease_seconds:90,expires_at:verify.scoring_lock_expires_at});
 }
 if(requestedAction==='save'||requestedAction==='correct'){
  if(session.status!=='in_progress'||round?.status!=='started')return Response.json({error:'Scores can only be entered or corrected while this round is still open with the host.'},{status:409});
  if(!clientId)return Response.json({error:'Scorer device id required'},{status:400});
  const match=(await withRateLimitRetry('scorer current match read',()=>base44.asServiceRole.entities.KotcMatch.filter({id:String(body.matchId||''),session_id:session.id,round_id:round.id})))?.[0];if(!match)return Response.json({error:'Current-round match not found'},{status:404});
  if(!lockActive(match)||String(match.scoring_lock_owner||'')!==clientId)return Response.json({error:`Court ${match.ladder_court_rank} is not locked to this scorer. Tap Score/Edit again.`,locked:true,retry_after_seconds:lockSeconds(match)},{status:423});
  const correcting=requestedAction==='correct';
  if(correcting&&!RESOLVED.has(match.status))return Response.json({error:'This score has not been saved yet.'},{status:409});
  if(correcting&&!scorerCorrectionOpen(match,clientId))return Response.json({error:'The 90-second scorer correction window has closed. Ask the host to correct this result.',read_only:true},{status:423});
  if(!correcting&&RESOLVED.has(match.status))return Response.json({error:'This result is already saved. Use Undo / Update on the scorer screen.'},{status:409});
  const current=Number(match.revision||0);if(Number(body.expectedRevision)!==current)return Response.json({error:'This score changed since you opened it. Refresh and check the saved result.',conflict:true,currentRevision:current},{status:409});
  const result:any=validScore(body,kotcRoundScoringSession(session,round));if(result.error)return Response.json({error:result.error},{status:400});const now=new Date().toISOString();
  const original=correcting?(match.original_result_json||JSON.stringify({team_a_score:match.team_a_score,team_b_score:match.team_b_score,winner_side:match.winner_side,result_method:match.result_method,revision:current})):undefined;
  const update:any={team_a_score:result.a,team_b_score:result.b,winner_side:result.winner,result_method:result.method,serving_side_at_horn:result.method==='timed_serving_tiebreak'?body.servingSideAtHorn:undefined,status:'completed',completed_at:match.completed_at||now,revision:current+1,command_id:`scorer-${scorer.id}-${Date.now()}`,scoring_lock_owner:null,scoring_lock_acquired_at:null,scoring_lock_expires_at:null,scorer_correction_owner_client_id:clientId};
  if(correcting)Object.assign(update,{correction_count:Number(match.correction_count||0)+1,last_corrected_at:now,last_corrected_by_user_id:`scorer-token:${scorer.id}`,last_correction_reason:'Scorer corrected saved score before next round',original_result_json:original});
  const updated=await withRateLimitRetry('scorer result save',()=>base44.asServiceRole.entities.KotcMatch.update(match.id,update));
  // Sporting persistence is the hot path. Token usage telemetry is intentionally not
  // written here; one optional metadata write per court was unnecessary Base44 burst load.
  try{await base44.asServiceRole.entities.AuditLog.create({tenant_id:session.tenant_id,club_id:session.club_id,user_id:`scorer-token:${scorer.id}`,action:correcting?'kotc_score_corrected_by_scorer_link':'kotc_score_completed_by_scorer_link',entity_type:'KotcMatch',entity_id:match.id,scope_type:'KotcSession',scope_id:session.id,before_state:correcting?JSON.stringify({team_a_score:match.team_a_score,team_b_score:match.team_b_score,winner_side:match.winner_side,revision:current}):undefined,after_state:JSON.stringify({team_a_score:result.a,team_b_score:result.b,winner_side:result.winner,revision:current+1}),reason:correcting?'Scorer corrected saved score before host prepared the next round':undefined});}catch{}
  return Response.json({success:true,corrected:correcting,match:updated,message:correcting?'Updated score saved':'Score saved'});
 }
 const participants=await withRateLimitRetry('scorer state participants',()=>base44.asServiceRole.entities.KotcSessionParticipant.filter({session_id:session.id}));const names=Object.fromEntries((participants||[]).map((p:any)=>[p.id,p.display_name]));
 const matches=round?await withRateLimitRetry('scorer state matches',()=>base44.asServiceRole.entities.KotcMatch.filter({round_id:round.id,session_id:session.id},'ladder_court_rank',30)):[];const assigned=new Set((matches||[]).flatMap((m:any)=>[...(m.team_a_participant_ids||[]),...(m.team_b_participant_ids||[])]));const bench=(participants||[]).filter((p:any)=>['registered','confirmed','present','leaving_early'].includes(p.status)&&!assigned.has(p.id)).map((p:any)=>p.display_name);
 const publicMatches=(matches||[]).map((m:any)=>({id:m.id,court:Number(m.ladder_court_rank),status:m.status,revision:Number(m.revision||0),team_a:(m.team_a_participant_ids||[]).map((id:string)=>names[id]||'Player'),team_b:(m.team_b_participant_ids||[]).map((id:string)=>names[id]||'Player'),team_a_score:m.team_a_score,team_b_score:m.team_b_score,winner_side:m.winner_side,lock_status:lockActive(m)?(clientId&&String(m.scoring_lock_owner||'')===clientId?'mine':'other'):'free',lock_seconds:lockActive(m)?lockSeconds(m):0,can_correct:scorerCorrectionOpen(m,clientId),correction_seconds_remaining:scorerCorrectionSeconds(m,clientId)}));
 const clubs=session.club_id?await withRateLimitRetry('scorer club branding read',()=>base44.asServiceRole.entities.Club.filter({id:session.club_id})):[];const club=clubs?.[0]||null;const clubBrand=club?{id:club.id,name:club.name,logo_url:club.logo_url||'',primary_colour:club.primary_colour||'',secondary_colour:club.secondary_colour||''}:null;
 return Response.json({success:true,session:{name:session.name,status:session.status,current_round_number:session.current_round_number,planned_rounds:session.planned_rounds,...publicKotcRoundScoring(session,round)},club_brand:clubBrand,round:round?{id:round.id,round_number:round.round_number,status:round.status}:null,matches:publicMatches,bench,timer:round?.status==='started'&&publicKotcRoundScoring(session,round).scoring_mode==='timed'&&timerState(session).roundId===round.id?timerState(session):{}});
}catch(error){console.error('kotcScorer failed',error);return Response.json({error:'Unable to load or save court scoring right now.'},{status:(error as any)?.known?(error as any).status:500});}});