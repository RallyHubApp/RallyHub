import {kotcRoundProfile} from '../../shared/kotcRoundScoring.mjs';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';

function allowedAccess(a:any, tenantId:string, sessionId:string){if(!a||a.status!=='active')return false;if(String(a.tenant_id||'')!==String(tenantId||''))return false;if(String(a.session_id||'')!==String(sessionId||''))return false;if(!['session_host','assistant_host'].includes(a.role))return false;const now=Date.now();if(a.starts_at&&Date.parse(a.starts_at)>now)return false;if(a.ends_at&&Date.parse(a.ends_at)<now)return false;return true;}
function clamp(v:any,min:number,max:number){const n=Number(v);return Number.isFinite(n)?Math.max(min,Math.min(max,n)):min;}

Deno.serve(async(req)=>{try{
 const base44=createClientFromRequest(req);const user=await base44.auth.me();if(!user)return Response.json({error:'Unauthorized'},{status:401});
 const body=await req.json().catch(()=>({}));const sessionId=String(body.sessionId||''),roundId=String(body.roundId||''),action=String(body.action||'get');if(!sessionId||!roundId)return Response.json({error:'sessionId and roundId required'},{status:400});
 let session=(await base44.asServiceRole.entities.KotcSession.filter({id:sessionId}))?.[0];if(!session)return Response.json({error:'KOTC session not found'},{status:404});
 let allowed=user.role==='admin';if(!allowed){const grants=await base44.asServiceRole.entities.KotcSessionAccess.filter({session_id:session.id,user_id:user.id,status:'active'});allowed=(grants||[]).some((a:any)=>allowedAccess(a,session.tenant_id,session.id));}if(!allowed)return Response.json({error:'KOTC host permission required'},{status:403});
 const round=(await base44.asServiceRole.entities.KotcRound.filter({id:roundId,session_id:session.id}))?.[0];if(!round)return Response.json({error:'Round not found'},{status:404});
 const profile=kotcRoundProfile(session,round);
 if(profile.mode!=='timed'||String(session.current_round_id)!==roundId||round.status!=='started')return Response.json({success:false,error:'Only the current timed round has a running timer.'},{status:409});
 const duration=Math.max(1,Number(session.play_minutes||8))*60;let state:any=null;try{state=session.timer_state_json?JSON.parse(session.timer_state_json):null;}catch{}
 if(!state||String(state.roundId)!==roundId){state={roundId,roundNumber:Number(round.round_number||0),durationSeconds:duration,remainingSeconds:duration,running:false,deadlineAt:null,lastAction:'reset'};}
 if(state.running&&state.deadlineAt){state.remainingSeconds=Math.max(0,Math.ceil((Date.parse(state.deadlineAt)-Date.now())/1000));if(state.remainingSeconds===0){state.running=false;state.deadlineAt=null;state.lastAction='finish';}}
 if(action!=='get'){
  if(!['start','pause','resume','reset'].includes(action))return Response.json({error:'Unknown timer action'},{status:400});
  const requested=clamp(body.remainingSeconds,0,duration);
  if(action==='start'||action==='resume'){const remaining=action==='start'?duration:requested;state={...state,durationSeconds:duration,remainingSeconds:remaining,running:true,deadlineAt:new Date(Date.now()+remaining*1000).toISOString(),lastAction:action};}
  if(action==='pause'){state={...state,durationSeconds:duration,remainingSeconds:requested,running:false,deadlineAt:null,lastAction:'pause'};}
  if(action==='reset'){state={...state,durationSeconds:duration,remainingSeconds:duration,running:false,deadlineAt:null,lastAction:'reset'};}
 }
 // Reading a clock must never overwrite a newer timer, especially when the
 // next round switches to first-to-11 while an old device is polling.
 if(action==='get')return Response.json({success:true,state});
 state.updatedAt=new Date().toISOString();state.updatedByUserId=user.id;
 const timerJson=JSON.stringify(state);
 const filter={id:session.id,tenant_id:session.tenant_id,club_id:session.club_id,current_round_id:round.id,status:session.status,revision:{$eq:session.revision??null},timer_state_json:{$eq:session.timer_state_json??null},play_minutes:{$eq:session.play_minutes??null}};
 let result;try{result=await base44.asServiceRole.entities.KotcSession.updateMany(filter,{$set:{timer_state_json:timerJson}});}catch{}
 const current=(await base44.asServiceRole.entities.KotcSession.filter({id:session.id,tenant_id:session.tenant_id,club_id:session.club_id},'id',2));
 if(current.length!==1||current[0].current_round_id!==round.id||current[0].timer_state_json!==timerJson||result&&![0,1].includes(result.updated))return Response.json({error:'Timer changed. Refresh and retry the current round.',conflict:true},{status:409});
 return Response.json({success:true,state});
}catch(e){return Response.json({error:e?.message||'KOTC timer error'},{status:e?.known?e.status:500});}});