import {createVerifiedMemberSessionAdapter} from './verifiedMemberSessionAdapter.mjs';
import {createMemberSessionReadActions} from './memberSessionReadActions.mjs';

// No managed route is installed. Mount only with server-owned Yellow config
// and a repository that atomically verifies entitlement and commits state.
export function createMemberSessionBookingActions({dependencies,memberPorts,clock=Date.now}){
 const read=createMemberSessionReadActions(dependencies);
 const member=memberPorts?createVerifiedMemberSessionAdapter({ports:memberPorts,clock}):null;
 return async function run(body){
  if(body?.action!=='respond')return read(body);
  if(!member)return Response.json({success:false,error:'Session responses are not enabled.'},{status:503});
  try{
   const {id,operationId,type,revision}=body;
   const result=await member.respond(undefined,{id,operationId,type,revision});
   return Response.json({success:true,...result});
  }catch(error){
   const status=[403,404,409].includes(error?.status)?error.status:503;
   const message={403:'Verified club membership is required.',404:'Session is not available.',
    409:'The session has changed. Check its current status before trying again.',
    503:'The response could not be verified. Check your current booking before trying again.'};
   return Response.json({success:false,error:message[status]},{status});
  }
 };
}
