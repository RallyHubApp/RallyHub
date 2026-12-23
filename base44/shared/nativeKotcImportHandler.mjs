import {allowedNativeKotc,importNativeKotc,editNativeKotcRoster} from './nativeKotcRoster.mjs';
const token=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v);
const fail=(status,error)=>({status,body:{success:false,error}});
export function createNativeKotcImportHandler({e,resolveScope,sourceRoom}){
 return async function handle({user,body}){
  if(!user?.id||!token(body?.tournamentId)||!['native_kotc_preview','native_kotc_apply','native_kotc_manual_roster'].includes(body?.action))return fail(400,'Select a KOTC draft.');
  try{
   const scope=await resolveScope(user);
   if(scope?.mode!=='yellow')return fail(404,'Native import not available.');
   const targets=await e.Tournament.filter({id:body.tournamentId,tenant_id:scope.tenantId,host_club_id:scope.clubId});
   const t=targets.length===1?targets[0]:null;
   if(!await allowedNativeKotc(e,user,t,scope))return fail(404,'Native import not available.');
   if(t.status!=='Draft')return fail(409,'Import is available before Round 1.');
   const sessions=await e.KotcSession.filter({tournament_id:t.id},'-created_date',100);
   if(sessions.length>=100||sessions.some(s=>!['cancelled','abandoned'].includes(String(s.status||'').toLowerCase())))return fail(409,'Round 1 already exists; use live roster controls.');
   if(body.action==='native_kotc_manual_roster'){
    const result=await editNativeKotcRoster({e,user,tournament:t,scope,expectedRosterIds:body.expectedRosterIds,expectedOrder:body.expectedOrder,patch:body.patch});
    return {status:200,body:result};
   }
   const linked=await sourceRoom.sportingImportSourceForTarget({verifiedUserId:user.id,scope,input:{format:'kotc',targetId:t.id}},{type:'service'});
   if(linked?.status!=='ready')return fail(409,'Link one exact RallyHub session with verified attending players.');
   const h=linked.handoff;
   if(body.action==='native_kotc_preview')return {status:200,body:{success:true,occurrenceId:h.occurrenceId,revision:h.revision,count:h.playerIds.length,title:linked.title,startsAt:linked.startsAt}};
   if(body.occurrenceId!==h.occurrenceId||body.revision!==h.revision)return fail(409,'Linked session changed. Refresh.');
   const result=await importNativeKotc({e,user,tournament:t,scope,occurrenceId:h.occurrenceId,expectedSourceRevision:h.revision,
    readHandoff:({accountId,scope:s,...input})=>sourceRoom.sportingImportSource({verifiedUserId:accountId,scope:s,input},{type:'service'})});
   return {status:200,body:result};
  }catch(error){return error?.kotcRosterError?fail(error.status,error.message):fail(503,'Import could not be verified. Refresh the roster before trying again.');}
 };
}
