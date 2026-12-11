import { createClientFromRequest } from 'npm:@base44/sdk@0.8.29';
import { makeHandler } from './core.js';

Deno.serve(async (request: Request) => {
 const connection=createClientFromRequest(request);
 // Resolve only exact event/secret hashes. Treat duplicate rows as unavailable.
 const entity=connection.asServiceRole.entities.SocialPilotEvent;
 async function find(query: Record<string,unknown>){
  const events=await entity.filter(query,undefined,2);
  return events.length===1?events[0]:null;
 }
 return makeHandler({
  authenticate:()=>connection.auth.me().catch(()=>null),
  findHostEvent:(slug:string)=>find({event_slug:slug,revoked:false}),
  findPlayerEvent:(hash:string)=>find({player_hash:hash,revoked:false}),
  writeHostEvent:async(row:any,userId:string,at:number,patch:any)=>{
   const result=await entity.updateMany({
    id:row.id,event_slug:row.event_slug,host_user_id:userId,
    revoked:false,host_expires_ms:{$gt:at},revision:row.revision
   },{$set:patch});
   return result.updated===1;
  }
 })(request);
});
