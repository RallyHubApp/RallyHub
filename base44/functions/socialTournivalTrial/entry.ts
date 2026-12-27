import {createClientFromRequest} from 'npm:@base44/sdk@0.8.48';
import {makeSocialTrialService,SOCIAL_TRIAL_KIND,currentSocialHostIds} from './core.js';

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
  const approvals=()=>api.asServiceRole.entities.RallyHubSocialHostApproval;
  const handle=makeSocialTrialService({
   findApproval:async(account_id:string)=>{
    const rows=await approvals().filter({account_id},'-created_date',2);
    if(!Array.isArray(rows))throw Error('Approval unavailable');
    if(rows.length>1&&rows[0].created_date===rows[1].created_date&&rows[0].decision!==rows[1].decision)return 'revoked';
    const decision=rows[0]?.decision;
    return rows.length?(decision==='approved'?'approved':'revoked'):null;
   },
   writeApproval:(account_id:string,decision:string,decided_by:string)=>approvals().create({account_id,decision,decided_by}),
   listApprovedHosts:async()=>{
    const history:any[]=[];
    for(let offset=0;;offset+=100){
     if(offset>=5000)throw Error('Social Host approval history needs review.');
     const page=await approvals().filter({},'-created_date',100,offset);
     if(!Array.isArray(page))throw Error('Approval history unavailable.');
     history.push(...page);
     if(page.length<100)break;
    }
    const ids=currentSocialHostIds(history),hosts:any[]=[];
    for(let offset=0;offset<ids.length;offset+=50){
     const rows=await api.asServiceRole.entities.User.filter({id:{$in:ids.slice(offset,offset+50)}},undefined,50);
     if(!Array.isArray(rows))throw Error('Approved host accounts unavailable.');
     hosts.push(...rows.filter(row=>row.role!=='admin'&&row.email));
    }
    return hosts.sort((a,b)=>(a.full_name||a.email).localeCompare(b.full_name||b.email,'en-IE'));
   },
   listHosted:async(host_user_id:string,stamp:number)=>{
    const rows:any[]=[];
    for(let offset=0;;offset+=100){
     if(offset>=5000)throw Error('Social tournament history needs review.');
     const page=await table().filter({trial_kind:SOCIAL_TRIAL_KIND,host_user_id,rehearsal:false,revoked:false,expiration_ms:{$gt:stamp}},'-created_date',100,offset);
     if(!Array.isArray(page))throw Error('Social tournament history unavailable.');
     rows.push(...page);
     if(page.length<100)break;
    }
    return rows;
   },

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
