import {createMemberSessionReadService} from './memberSessionReadService.mjs';

/** Server-owned router for the two native read actions. Nothing mounts it yet. */
export function createMemberSessionReadActions(dependencies){
 const reads=createMemberSessionReadService(dependencies);
 return async function run(body){
  try{
   if(body?.action==='my_sessions')return Response.json({success:true,sessions:await reads.mySessions()});
   if(body?.action==='host_roster')return Response.json({success:true,roster:await reads.hostRoster(body.activityId)});
   return Response.json({success:false,error:'Unsupported session action.'},{status:400});
  }catch(e){
   const status=[403,404,503].includes(e?.status)?e.status:503;
   const messages={403:'Verified club access is required.',404:'Session is not available.',503:'Could not load session bookings. Try again.'};
   return Response.json({success:false,error:messages[status]},{status});
  }
 };
}
