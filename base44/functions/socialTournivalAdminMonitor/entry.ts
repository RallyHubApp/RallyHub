import {createClientFromRequest} from 'npm:@base44/sdk@0.8.48';
import {makeMonitor} from './core.mjs';
const headers={'cache-control':'private, no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff'};
const send=(status:number,body:unknown)=>Response.json(body,{status,headers});
Deno.serve(async(request)=>{
 if(request.method!=='POST')return send(405,{error:'Use POST.'});
 try{
  const api=createClientFromRequest(request);
  const user=await api.auth.me().catch(()=>null);
  if(!user)return send(401,{error:'Sign in to RallyHub.'});
  if(user.role!=='admin')return send(403,{error:'Super Admin access required.'});
  if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||''))return send(400,{error:'Invalid request.'});
  const raw=await request.text();if(raw.length>1024)return send(400,{error:'Invalid request.'});
  let body;try{body=JSON.parse(raw);}catch{return send(400,{error:'Invalid request.'});}
  const table=()=>api.asServiceRole.entities.RallyHubSocialTrial;
  const filter=(now:number)=>({trial_kind:'rallyhub_social_tournival',rehearsal:false,revoked:false,expiration_ms:{$gt:now},host_user_id:{$ne:''}});
  const handle=makeMonitor({
   listRows:(now:number,limit:number,skip:number)=>table().filter(filter(now),'-updated_date',limit,skip),
   findRow:async(event_slug:string,now:number)=>{const rows=await table().filter({...filter(now),event_slug},undefined,2);return Array.isArray(rows)&&rows.length===1?rows[0]:null;},
   hostNames:async(ids:string[])=>{
    if(!ids.length)return new Map();
    const rows=await api.asServiceRole.entities.User.filter({id:{$in:ids}},undefined,ids.length);
    if(!Array.isArray(rows))throw Error('Hosts unavailable');
    return new Map(rows.filter(r=>ids.includes(r.id)).map(r=>[r.id,r.full_name||r.email||'Host unavailable']));
   }
  });
  const result=await handle({body,user});return send(result.status,result.body);
 }catch{return send(503,{error:'Tournament monitor is temporarily unavailable.'});}
});

