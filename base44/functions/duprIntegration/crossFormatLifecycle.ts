import {handleIndependentDuprUat,partnerToken} from './uatService.ts';
import {duprRequest,UAT_PARTNER,UAT_TEST_CLUB,validateMatch} from './uatCore.ts';

/** Only the server-reconstructed candidate and its exact ledger row may be managed.
 * Reserve the ledger with a compare-and-set before calling DUPR; a lost response
 * stays uncertain and must be reconciled, never blindly retried.
 */
export async function manageCrossFormatUat(b:any,user:any,match:any,row:any,operation:'update'|'delete',
 deps={preflight:handleIndependentDuprUat,token:partnerToken,request:duprRequest}){
 const fail=(error:string,status=409)=>Response.json({success:false,error,environment:'uat'},{status});
 if(user?.role!=='admin'||!['update','delete'].includes(operation))return fail('Super Admin UAT approval required',403);
 if(!row||!/^RH-(X-|TRN-)/.test(row.identifier)||operation==='update'&&(!match||row.identifier!==match.identifier)||
    !['submitted','updated'].includes(row.status)||!row.match_code||!row.last_action_at)return fail('Acknowledged exact result required');
 if(operation==='update'){
  const valid=validateMatch(match,true);
  if(!valid.ok||match.matchSource==='CLUB'&&String(match.clubId)!==UAT_TEST_CLUB)return fail('Invalid UAT result',400);
 }
 const pre=await deps.preflight('uat_match_preflight',{},b,user);
 const gate=pre?await pre.json():null;
 if(!gate?.ready||!gate.accounts?.some((a:any)=>a.slot==='brian'&&a.clubAdmin))return fail('Verified UAT director required',403);
 const allowed=new Set(gate.accounts.map((a:any)=>a.duprId));
 if(operation==='update'&&[match.teamA.player1,match.teamA.player2,match.teamB.player1,match.teamB.player2].filter(Boolean).some(id=>!allowed.has(id)))
  return fail('Only verified UAT test identities may be managed',403);
 const matchId=Number(row.match_code);
 if(!Number.isSafeInteger(matchId)||matchId<=0)return fail('DUPR match code requires reconciliation');
 const ledger=b.asServiceRole.entities.DuprUatSubmission;
 const token=await deps.token(); // no write if token unavailable
 const stamp=new Date().toISOString();
 const lock=await ledger.updateMany({id:row.id,identifier:row.identifier,status:row.status,last_action_at:row.last_action_at},
  {$set:{status:'needs_reconciliation',last_action_at:stamp,notes:'UAT '+operation+' awaiting provider reconciliation'}});
 if(lock?.updated!==1)return fail('Result changed or is already being managed');
 try{
  const result=await deps.request(UAT_PARTNER+'/match/v1.0/'+operation,{method:operation==='delete'?'DELETE':'POST',token,
   body:operation==='delete'?{identifier:row.identifier,matchCode:row.match_code}:{...match,matchId}});
  if(result?.status!=='SUCCESS')return fail('Provider outcome uncertain; reconcile before retrying',502);
  await ledger.update(row.id,{status:operation==='delete'?'deleted':'updated',last_action_at:new Date().toISOString(),notes:'UAT '+operation+' acknowledged'});
  return Response.json({success:true,environment:'uat',identifier:row.identifier,acknowledged:true,operation});
 }catch{return fail('Provider outcome uncertain; reconcile before retrying',502);}
}
