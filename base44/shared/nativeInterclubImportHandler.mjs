import {allowedNativeInterclub,importNativeInterclub,recoverNativeInterclub} from './nativeInterclubRoster.mjs';
const token=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v);
const fail=(status,error)=>({status,body:{success:false,error}});
export function createNativeInterclubImportHandler({e,resolveScope,sourceRoom}){
 return async function handle({user,body}){
  if(!user?.id||!token(body?.eventId)||!['pool','club_a','club_b'].includes(body.side)||!['native_interclub_preview','native_interclub_apply','native_interclub_reconcile'].includes(body.action))return fail(400,'Select an Interclub draft and team.');
  try{
   const scope=await resolveScope(user);
   if(scope?.mode!=='yellow')return fail(404,'Native import not available.');
   const targets=await e.ClubChallengeEvent.filter({id:body.eventId,tenant_id:scope.tenantId,host_club_id:scope.clubId});
   const event=targets.length===1?targets[0]:null;
   if(!await allowedNativeInterclub(e,user,event,scope))return fail(404,'Native import not available.');
   if(body.action==='native_interclub_reconcile'){
    const result=await recoverNativeInterclub({e,user,event,scope,readHandoff:({accountId,scope:s,...input})=>sourceRoom.sportingImportSource({verifiedUserId:accountId,scope:s,input},{type:'service'})});
    return {status:200,body:{success:true,...result}};
   }
   if(event.status!=='draft'||event.actual_started_at||event.draw_approved_at||event.native_roster_pending)return fail(409,'Import is available only in an unstarted, reconciled draft.');
   const matches=await e.ClubChallengeMatch.filter({challenge_event_id:event.id},'round_number',1);
   if(matches.length)return fail(409,'Fixtures exist; review the draw.');
   const linked=await sourceRoom.sportingImportSourceForTarget({verifiedUserId:user.id,scope,input:{format:'interclub',targetId:event.id,side:body.side}},{type:'service'});
   if(linked?.status!=='ready')return fail(409,'Link one exact RallyHub session with verified attending players to this team or pool.');
   const h=linked.handoff;
   if(body.action==='native_interclub_preview')return {status:200,body:{success:true,occurrenceId:h.occurrenceId,revision:h.revision,count:h.playerIds.length,title:linked.title,startsAt:linked.startsAt}};
   if(body.occurrenceId!==h.occurrenceId||body.revision!==h.revision)return fail(409,'Linked session changed. Refresh.');
   const result=await importNativeInterclub({e,user,event,scope,side:body.side,occurrenceId:h.occurrenceId,expectedSourceRevision:h.revision,
    readHandoff:({accountId,scope:s,...input})=>sourceRoom.sportingImportSource({verifiedUserId:accountId,scope:s,input},{type:'service'})});
   return {status:200,body:result};
  }catch(error){return error?.interclubRosterError?fail(error.status,error.message):fail(503,'Import could not be verified. Refresh the roster before trying again.');}
 };
}
