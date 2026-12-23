import {allowedTournivalSpond,canImportBeforeDraw} from '../functions/spondIntegrationWorking/tournivalSpondRoster.mjs';
import {importNativeTournival} from './nativeTournivalRoster.mjs';
import {exactIds} from './kotcDraftLock.mjs';
const token=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v);
const fail=(status,error)=>({status,body:{success:false,error}});
export function createNativeTournivalImportHandler({e,resolveScope,sourceRoom}){
 return async function handle({user,body}){
  if(!user?.id||!token(body?.tournamentId)||!['native_tournival_preview','native_tournival_apply'].includes(body?.action))return fail(400,'Select a Tournival draft.');
  try{
   const scope=await resolveScope(user);
   if(scope?.mode!=='yellow'||![scope.tenantId,scope.clubId,scope.rehearsalId].every(token))return fail(404,'Native import not available.');
   const targets=await e.Tournament.filter({id:body.tournamentId,tenant_id:scope.tenantId,host_club_id:scope.clubId});
   const t=targets.length===1?targets[0]:null;
   if(!t||t.tenant_id!==scope.tenantId||t.host_club_id!==scope.clubId||!await allowedTournivalSpond(e,user,t))return fail(404,'Native import not available.');
   if(!canImportBeforeDraw(t))return fail(409,'Import is available before an unstarted no-fee draft is seeded.');
   const sessions=await e.TournivalSession.filter({tournament_id:t.id,tenant_id:scope.tenantId},'-created_at',500);
   if(!Array.isArray(sessions)||sessions.length)return fail(409,'Draw already exists; use live roster controls.');
   const linked=await sourceRoom.sportingImportSourceForTarget({verifiedUserId:user.id,scope,input:{format:'tournival',targetId:t.id}},{type:'service'});
   const h=linked?.handoff;
   if(linked?.status!=='ready'||h?.format!=='tournival'||h.targetId!==t.id||h.tenantId!==scope.tenantId||h.clubId!==scope.clubId||h.rehearsalId!==scope.rehearsalId||!token(h.occurrenceId)||h.selection!=='confirmed'||!Number.isSafeInteger(h.revision)||!h.playerIds?.length||h.playerIds.length>64||!exactIds(h.playerIds,h.playerIds))return fail(409,'Link one exact RallyHub session with verified attending players.');
   if(body.action==='native_tournival_preview')return {status:200,body:{success:true,occurrenceId:h.occurrenceId,revision:h.revision,count:h.playerIds.length,title:linked.title,startsAt:linked.startsAt}};
   if(body.occurrenceId!==h.occurrenceId||body.revision!==h.revision||typeof body.operationId!=='string')return fail(409,'Linked session changed. Refresh.');
   const result=await importNativeTournival({e,user,tournament:t,scope,occurrenceId:h.occurrenceId,expectedSourceRevision:h.revision,operationId:body.operationId,
    readHandoff:({accountId,scope:s,...input})=>sourceRoom.sportingImportSource({verifiedUserId:accountId,scope:s,input},{type:'service'})});
   return {status:200,body:result};
  }catch(error){return error?.tournivalRosterError?fail(error.status,error.message):fail(503,'Import could not be verified. Refresh the roster before trying again.');}
 };
}
