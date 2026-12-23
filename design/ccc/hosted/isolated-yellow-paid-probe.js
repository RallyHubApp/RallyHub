import {createFileRoute} from '@tanstack/react-router';
import {requireUserRoute} from '@/lib/auth-middleware';
import {secrets} from 'base44:runtime';
import {roomId,occurrence,sandboxCode,verifiedFixture,initializePaid} from '@/lib/yellow-paid-rehearsal.server';
import {createYellowPaidSessionProvider,createSandboxRefundTransport} from '@/lib/yellowPaidSessionProvider.server';
const accepted=new Set(['initialize','my_sessions','respond','host_roster','host_change_capacity','host_queue_message','issue_sandbox_refund','reconcile_sandbox_refund','verify_sumup_sandbox','checkout','reconcile','request_refund_review','host_attendance','host_override_booking','host_cancel_booking','host_invite_member','session_tasks','session_change_task','session_comments','session_post_comment']);
const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
async function sandboxVerification(readSecret=name=>secrets.get(name), fetchImpl=fetch){
 let key,code;
 try{key=await readSecret('SUMUP_YELLOW_SANDBOX_API_KEY');code=await readSecret('SUMUP_YELLOW_SANDBOX_MERCHANT_CODE');}
 catch{return {stage:'sandbox secret access unavailable'};}
 if(typeof key!=='string'||!key.trim())return {stage:'sandbox credential unavailable'};
 if(typeof code!=='string'||code.trim()!==sandboxCode)return {stage:'sandbox merchant configuration does not match'};
 let r;
 try{r=await fetchImpl('https://api.sumup.com/v1/merchants/'+encodeURIComponent(sandboxCode),{headers:{Authorization:'Bearer '+key},redirect:'error'});}
 catch{return {stage:'sandbox merchant network request unavailable'};}
 if(!r?.ok)return {stage:'sandbox merchant verification rejected',providerStatus:Number.isInteger(r?.status)?r.status:null};
 let merchant;
 try{merchant=await r.json();}catch{return {stage:'sandbox merchant response unreadable'};}
 if(merchant?.merchant_code!==sandboxCode||merchant?.sandbox!==true)return {stage:'merchant is not confirmed as sandbox'};
 return {key};
}
async function sandboxKey(){return (await sandboxVerification()).key??null;}
export const Route=createFileRoute('/api/yellow-paid-probe')({server:{middleware:[requireUserRoute],handlers:{
 POST:async({context,request})=>{
 try{
  const u=context.user;if(!verifiedFixture(u))return reply({status:403},403);
  const text=await request.text();if(text.length>3500)return reply({status:413},413);
  const input=JSON.parse(text);if(!accepted.has(input?.action))return reply({status:400},400);
  const actor=context.getBase44().asServiceRole.actors.YellowPaidSessionRoom(roomId);
  if(input.action==='initialize')return reply(await initializePaid(context));
  if(input.action==='verify_sumup_sandbox'){
   if(u.role!=='admin')return reply({status:403},403);
   const result=await sandboxVerification();return reply({status:200,body:result.key?{sandboxVerified:true,realFunds:false}:{sandboxVerified:false,stage:result.stage,providerStatus:result.providerStatus??null}});
  }
  if(input.action==='issue_sandbox_refund'||input.action==='reconcile_sandbox_refund'){
   if(u.role!=='admin'||input.sessionId!==occurrence)return reply({status:403},403);
   const verified=await sandboxVerification();
   if(!verified.key)return reply({status:503,body:{stage:verified.stage}});
   const refunds=createSandboxRefundTransport({actor,verifiedUserId:u.id,account:{provider:'sumup',merchantAccountId:sandboxCode,credentialSecretName:'SUMUP_YELLOW_SANDBOX_API_KEY'},readSecret:async()=>verified.key});
   const result=input.action==='issue_sandbox_refund'?await refunds.issue(input):await refunds.reconcile(input);
   return reply({status:200,body:{success:['refunded','already_refunded'].includes(result.status),...result}});
  }
  if(input.action==='checkout'||input.action==='reconcile'){
   if(u.role!=='user'||(input.id??input.sessionId)!==occurrence)return reply({status:403},403);
   const origin=new URL(request.url).origin;if(!origin.startsWith('https://'))return reply({status:503,body:{stage:'trusted HTTPS unavailable'}});
   // The request may supply only occurrence/revision. Provider and all proof
   // fields are chosen on the authenticated server, never from browser JSON.
   const key=await sandboxKey();if(!key)return reply({status:503,body:{stage:'sandbox merchant not verified'}});
   const provider=createYellowPaidSessionProvider({actor,verifiedUserId:u.id,returnOrigin:origin,readSecret:async()=>key});
   const result=input.action==='checkout'?await provider.prepare(occurrence,input.revision):await provider.reconcile(occurrence);
   return reply({status:200,body:{success:result.status==='checkout_ready'||['booking_confirmed','already_recorded','pending','payment_review','payment_cancelled','checkout_closed'].includes(result.status),...result}});
  }
  const response=await actor.bookingFromTrustedServer({verifiedUserId:u.id,input});
  if(input.action==='host_roster'&&u.role==='admin'&&response.body?.roster)response.body.roster.refundExecutionAvailable=true;
  return reply(response);
 }catch(e){return reply({status:503,body:{stage:'paid rehearsal request unavailable',providerStatus:e?.status??null}});}
 }
}}});