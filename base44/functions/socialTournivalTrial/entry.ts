import {createClientFromRequest} from 'npm:@base44/sdk@0.8.48';
import {makeSocialTrialService,SOCIAL_TRIAL_KIND} from './core.js';

const headers={'cache-control':'private, no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff'};
const send=(status:number,body:unknown)=>Response.json(body,{status,headers});
async function smallJSON(req:Request){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||''))return null;
 const stream=req.body?.getReader();
 if(!stream)return null;
 try{
  const decoder=new TextDecoder();let size=0,body='';
  while(true){const {done,value}=await stream.read();if(done)break;
   size+=value.byteLength;if(size>20000){await stream.cancel();return null;}body+=decoder.decode(value,{stream:true});
  }
  return JSON.parse(body+decoder.decode());
 }catch{return null;}
}
Deno.serve(async(request)=>{
 if(request.method!=='POST')return send(405,{error:'Use POST.'});
 const body=await smallJSON(request);
 if(!body||typeof body.action!=='string')return send(400,{error:'Invalid request.'});
 try{
  const api=createClientFromRequest(request);
  const user=body.action==='player_public'?null:await api.auth.me().catch(()=>null);
  if(!user&&body.action!=='player_public')return send(401,{error:'Sign in to RallyHub.'});
  // Context-specific lookups only; there is no general list method or shared club data.
  const table=()=>api.asServiceRole.entities.RallyHubSocialTrial;
  const exact=async(query:Record<string,unknown>)=>{
   const rows=await table().filter({trial_kind:SOCIAL_TRIAL_KIND,...query},undefined,2);
   return Array.isArray(rows)&&rows.length===1?rows[0]:null;
  };
  const handle=makeSocialTrialService({
   findEvent:(slug:string)=>exact({event_slug:slug,revoked:false}),
   findPlayerEvent:(hash:string)=>exact({player_hash:hash,revoked:false,rehearsal:false}),
   insert:(row:Record<string,unknown>)=>table().create(row),
   saveIfCurrent:async(row:any,patch:Record<string,unknown>,stamp:number)=>{
    const update=await table().updateMany({id:row.id,trial_kind:SOCIAL_TRIAL_KIND,event_slug:row.event_slug,
     owner_user_id:row.owner_user_id,revoked:false,revision:row.revision,expiration_ms:{$gt:stamp}},{$set:patch});
    return update.updated===1;
   },
   findOneAccount:async(email:string)=>{
    const rows=await api.asServiceRole.entities.User.filter({email},undefined,2);
    return Array.isArray(rows)&&rows.length===1?rows[0]:null;
   },
  });
  const result=await handle({body,user});
  return send(result.status,result.body);
 }catch{return send(503,{error:'Social Tournival is temporarily unavailable.'});}
});
