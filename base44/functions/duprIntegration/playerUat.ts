import {UAT_LOGIN,UAT_PUBLIC,UAT_PARTNER,duprRequest,basicDuprIdentity,sealTokens,entitled} from './uatCore.ts';
import {tokenSecret,partnerToken} from './uatService.ts';
const json=(value:unknown,status=200)=>Response.json(value,{status});
const stamp=()=>new Date().toISOString();
const table=(b:any)=>b.asServiceRole.entities.DuprPlayerUatLink;
export function publicPlayerLink(row:any){
 if(row?.status!=='connected')return {connected:false};
 let rating:any={};try{rating=JSON.parse(row.rating_snapshot_json||'{}')}catch{}
 return {connected:true,duprId:row.dupr_id,verifiedAt:row.verified_at,eligible:row.eligible===true,
  subscribed:row.webhook_subscribed===true,singles:rating.singles??null,doubles:rating.doubles??null,
  ratingUpdatedAt:row.rating_observed_at??null};
}
export function acceptsPlayerTokens(body:any){
 return typeof body?.accessToken==='string'&&typeof body?.refreshToken==='string'&&
  body.accessToken.length>0&&body.accessToken.length<=8000&&body.refreshToken.length>0&&body.refreshToken.length<=8000;
}
export async function handlePlayerUat(action:string,body:any,b:any,user:any,
 deps={request:duprRequest,secret:tokenSecret,partner:partnerToken}):Promise<Response|null>{
 if(!action.startsWith('uat_player_'))return null;
 if(!user?.id)return json({success:false,error:'Sign in to RallyHub first'},401);
 try{
  const t=table(b);
  const own=await t.filter({owner_user_id:user.id},'-created_date',3);
  if(!Array.isArray(own)||own.length>1)return json({success:false,error:'Duplicate player links require review'},409);
  const row=own[0];
  if(action==='uat_player_status')return json({success:true,environment:'uat',...publicPlayerLink(row)});
  if(action==='uat_player_start'){
   const key=Deno.env.get('DUPR_CLIENT_KEY')||'';
   if(!key)return json({success:false,error:'DUPR UAT is not configured'},503);
   return json({success:true,environment:'uat',url:UAT_LOGIN+'/login-external-app/'+btoa(key)});
  }
  if(action==='uat_player_connect'){
   if(!acceptsPlayerTokens(body))return json({success:false,error:'DUPR sign-in tokens required'},400);
   const id=basicDuprIdentity(await deps.request(UAT_PUBLIC+'/public/user/info',{token:body.accessToken})).duprId;
   const entitlement=await deps.request(UAT_PUBLIC+'/subscription/active',{method:'POST',token:body.accessToken});
   const eligible=entitled(entitlement);
   const conflicts=await t.filter({dupr_id:id,status:'connected'},'-verified_at',3);
   if(conflicts.some((r:any)=>r.owner_user_id!==user.id))
    return json({success:false,error:'This DUPR identity is already linked to another RallyHub account'},409);
   if(row?.status==='connected'&&row.dupr_id!==id)
    return json({success:false,error:'A different DUPR account is already linked'},409);
   const update={owner_user_id:user.id,dupr_id:id,status:'connected',verified_at:stamp(),eligible,entitlement_verified_at:stamp(),
    encrypted_token_pair:await sealTokens({accessToken:body.accessToken,refreshToken:body.refreshToken},deps.secret()),
    token_expires_at:new Date(Date.now()+7*86400000).toISOString(),
    refresh_expires_at:new Date(Date.now()+30*86400000).toISOString(),
    webhook_subscribed:row?.dupr_id===id&&row?.webhook_subscribed===true};
   const saved=row?await t.update(row.id,update):await t.create(update);
   return json({success:true,environment:'uat',...publicPlayerLink(saved)});
  }
  if(action==='uat_player_subscribe'){
   if(row?.status!=='connected')return json({success:false,error:'Connect your DUPR account first'},409);
   if(!row.webhook_subscribed){
    const token=await deps.partner();
    await deps.request(UAT_PARTNER+'/user/v1.0/subscribe/webhook-event',{method:'POST',token,
     body:{duprIds:[row.dupr_id],topic:'RATING'}});
    await t.update(row.id,{webhook_subscribed:true});
   }
   return json({success:true,environment:'uat',connected:true,subscribed:true});
  }
  return json({success:false,error:'Unsupported player UAT action'},400);
 }catch{return json({success:false,error:'DUPR UAT player request failed; check the connection or reconnect'},502);}
}
