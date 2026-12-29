import {ENGINE,eventContext,exactRows,exactOne,nativeDirectory} from './competitionReleaseAuthority.js';
import {packCompetitionJSON,unpackCompetitionJSON,packCompetitionReceipts,unpackCompetitionReceipts,RECEIPT_LIMIT} from './competitionStateCodec.js';
import {defaults,validateReleaseSetup,makeReleaseDraw,releaseProjection,applyReleaseCommand} from './competitionReleaseEngine.js';
const key=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,160}$/.test(v);
const fail=(status,message)=>{throw Object.assign(Error(message),{status,known:true})};
const ok=body=>({status:200,body:{success:true,...body}}),no=(status,error)=>({status,body:{success:false,error}});
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const validate=fn=>{try{return fn()}catch(err){fail(400,String(err.message).slice(0,160))}};
const hex=async v=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(v)))),x=>x.toString(16).padStart(2,'0')).join('');
const patchLimit=p=>Object.values(p).every(v=>typeof v!=='string'||new TextEncoder().encode(v).length<=18000);
export async function unpack(row,ctx){
 if(!row||row.engine!==ENGINE||row.init_lock!==ctx.tournament.competition_init_lock||row.id!==ctx.tournament.competition_state_id||!Number.isInteger(row.revision)||row.revision<0)fail(409,'Native competition link needs review.');
 let setup,state,receipts,consents;try{[setup,state,receipts,consents]=await Promise.all([unpackCompetitionJSON(row.setup_json),unpackCompetitionJSON(row.state_json),unpackCompetitionReceipts(row),unpackCompetitionJSON(row.consents_json)])}catch{fail(503,'Stored competition needs review.')}
 if(!Array.isArray(receipts)||receipts.length>256||!consents||typeof consents!=='object'||Array.isArray(consents)||!setup||state&&(state.id!==ctx.tournament.id||state.status!==row.status)||!state&&row.status!=='Draft')fail(503,'Stored competition is inconsistent.');
 return {setup,state,receipts,consents};
}
async function exactSession(table,scope){return exactOne(table,scope);}
async function noLegacy(e,id){const m=await e.Match.filter({tournament_id:id},'id',1);if(!Array.isArray(m)||m.length)fail(409,'Existing legacy matches require review; no draw was changed.');}
function mirrorFields(saved){
 const status=saved.state.status==='Completed'?'Completed':'In Progress';
 const pairs=saved.setup.mode==='Fixed Partners'?saved.state.entries.map((p,i)=>({player1_id:p.player1_id,player2_id:p.player2_id,pair_name:p.name,seed:i+1})):[];
 return {status,format:saved.state.format,player_ids:saved.setup.playerIds,partner_pairs:pairs,partnership_type:saved.setup.mode==='Rotating Partners'?'Random Partners':saved.setup.mode,counts_toward_leaderboard:false,counts_toward_performance_analytics:false};
}
function mirrorNeeded(ctx,row,saved){return !!saved.state&&!Object.entries(mirrorFields(saved)).every(([k,v])=>eq(ctx.tournament[k],v));}
async function mirror(e,ctx,row,saved){
 if(!saved.state||!mirrorNeeded(ctx,row,saved))return;
 await noLegacy(e,ctx.tournament.id);
 const t=await exactOne(e.Tournament,{id:ctx.tournament.id,tenant_id:ctx.scope.tenant_id,host_club_id:ctx.scope.club_id});
 if(!t||t.competition_engine!==ENGINE||t.competition_state_id!==row.id||t.competition_init_lock!==row.init_lock||!['Draft','In Progress','Completed'].includes(t.status))fail(409,'Tournament metadata requires review.');
 const fields=mirrorFields(saved),{status,partner_pairs:pairs}=fields;
 if(t.status!=='Draft'&&(!eq(t.player_ids??[],saved.setup.playerIds)||t.format!==saved.state.format||!eq(t.partner_pairs??[],pairs)||t.counts_toward_leaderboard!==false||t.counts_toward_performance_analytics!==false))fail(409,'Tournament metadata changed separately. Review the exact saved competition.');
 if(Object.entries(fields).every(([k,v])=>eq(t[k],v)))return;
 if(t.status==='Completed'&&status!=='Completed')fail(409,'Completed competition cannot be reopened.');
 try{await e.Tournament.updateMany({id:t.id,tenant_id:ctx.scope.tenant_id,host_club_id:ctx.scope.club_id,competition_engine:ENGINE,competition_state_id:row.id,competition_init_lock:row.init_lock,status:t.status},{$set:fields})}catch{}
 const f=await exactOne(e.Tournament,{id:t.id,tenant_id:ctx.scope.tenant_id,host_club_id:ctx.scope.club_id});
 if(!f||f.competition_state_id!==row.id||!Object.entries(fields).every(([k,v])=>eq(f[k],v)))fail(503,'Sporting state saved. Recover the exact operation to verify tournament metadata.');
 ctx.tournament=f;
}
async function initialize(e,ctx){
 const table=e.CompetitionSession,t=ctx.tournament;
 await noLegacy(e,t.id);
 if(!['Draft','In Progress','Completed'].includes(t.status))fail(409,'Unsupported competition stage.');
 let row=await exactSession(table,ctx.scope);
 if(row){
  if(row.engine!==ENGINE||!key(row.init_lock)||row.init_lock!==t.competition_init_lock)fail(409,'Competition setup needs review.');
  if(t.competition_state_id===row.id)return row;
  if(t.competition_state_id!=null)fail(409,'Competition link changed.');
 }else{
  if(t.status!=='Draft'||t.competition_state_id!=null||t.competition_init_lock!=null)fail(409,'Competition setup is held for review; do not create a duplicate.');
  const lock=crypto.randomUUID();
  let changed;try{changed=await e.Tournament.updateMany({id:t.id,tenant_id:ctx.scope.tenant_id,host_club_id:ctx.scope.club_id,competition_engine:ENGINE,status:'Draft',competition_init_lock:{$eq:null},competition_state_id:{$eq:null}},{$set:{competition_init_lock:lock}})}catch{}
  const read=await exactOne(e.Tournament,{id:t.id,tenant_id:ctx.scope.tenant_id,host_club_id:ctx.scope.club_id});
  if(changed?.updated!==1||read?.competition_init_lock!==lock||read.competition_state_id!=null)fail(409,'Another setup may be in progress. Refresh before retrying.');
  t.competition_init_lock=lock;
  const directory=await nativeDirectory(e,ctx.scope),initial=(t.player_ids??[]).filter(id=>directory.some(p=>p.id===id));
  const setup=defaults(t.format,initial);if(t.partnership_type==='Singles')setup.mode='Singles';else if(t.partnership_type==='Random Partners'&&t.format==='Round Robin'){setup.mode='Rotating Partners';setup.playoffMode='none';}
  const fields={...ctx.scope,init_lock:lock,engine:ENGINE,status:'Draft',revision:0,setup_json:JSON.stringify(setup),state_json:'null',receipts_json:'[]',consents_json:'{}'};
  try{await table.create(fields)}catch{}
  row=await exactSession(table,ctx.scope);
  if(!row||row.init_lock!==lock||row.engine!==ENGINE||row.revision!==0)fail(503,'Setup claim saved. Exact session creation requires review; never create a second row.');
 }
 try{await e.Tournament.updateMany({id:t.id,tenant_id:ctx.scope.tenant_id,host_club_id:ctx.scope.club_id,competition_engine:ENGINE,competition_init_lock:row.init_lock,competition_state_id:{$eq:null}},{$set:{competition_state_id:row.id}})}catch{}
 const fresh=await exactOne(e.Tournament,{id:t.id,tenant_id:ctx.scope.tenant_id,host_club_id:ctx.scope.club_id});
 if(fresh?.competition_state_id!==row.id||fresh.competition_init_lock!==row.init_lock)fail(503,'Link save requires recovery.');
 ctx.tournament=fresh;return row;
}
export async function view(e,ctx,row,{rehearsal,unpacked=null,directory=null}){
 if(!row){if(ctx.role==='player')fail(403,'Competition fixtures not available.');return {role:ctx.role,tournamentId:ctx.tournament.id,notPrepared:true,format:ctx.tournament.format,rehearsal};}
 const p=unpacked??await unpack(row,ctx),base={role:ctx.role,tournamentId:ctx.tournament.id,eventId:row.id,revision:row.revision,status:row.status,rehearsal,metadataPending:mirrorNeeded(ctx,row,p)};
 if(ctx.role==='player'){
  if(!p.setup.playerIds.includes(ctx.playerId))fail(403,'This account is not part of this competition.');
  return {...base,...releaseProjection(p.state,'player',ctx.playerId),consent:p.consents[ctx.playerId]?.accepted===true,duprReviewRequested:p.setup.duprReviewRequested};
 }
 const roster=p.state?.rosterSnapshot??[];
 return {...base,setup:p.setup,roster:p.state?roster:directory??await nativeDirectory(e,ctx.scope),...releaseProjection(p.state,ctx.role,ctx.playerId)};
}
async function review(e,ctx,p,rehearsal){
 if(!p.state||p.state.status!=='Completed')return {mode:'review_only',providerCalled:false,gate:'event_not_finalised',eligible:0,excluded:[]};
 if(rehearsal||p.state.sandbox)return {mode:'review_only',providerCalled:false,gate:'unrated_environment',eligible:0,excluded:[]};
 if(!p.setup.duprReviewRequested)return {mode:'review_only',providerCalled:false,gate:'event_not_opted_in',eligible:0,excluded:[]};
 // Existing central integration is UAT only. A real submission must be commissioned
 // there with verified provider club, sporting identity and exact participant consent.
 return {mode:'review_only',providerCalled:false,gate:'existing_dupr_transport_not_commissioned',eligible:0,excluded:[],consented:p.setup.playerIds.filter(id=>p.consents[id]?.accepted===true).length};
}
export async function nativeCompetitionRelease({e,user,input,clock=()=>new Date().toISOString(),rehearsal=false}){
 try{
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!['action','tournamentId','eventId','operationId','expectedRevision','setup','command','consent'].includes(k)))return no(400,'Invalid competition request.');
  const ctx=await eventContext(e,user,input.tournamentId,Date.parse(clock()));
  let row=await exactSession(e.CompetitionSession,ctx.scope);
  if(input.action==='read')return ok(await view(e,ctx,row,{rehearsal}));
  if(input.action==='initialize'){if(ctx.role==='player')return no(403,'Host access required.');row=await initialize(e,ctx);return ok(await view(e,ctx,row,{rehearsal}));}
  if(!row||input.eventId!==row.id)return no(404,'Exact competition required.');
  const p=await unpack(row,ctx);
  if(input.action==='review_dupr'){if(ctx.role==='player')return no(403,'Host review only.');return ok({review:await review(e,ctx,p,rehearsal)});}
  if(!['save_setup','create_draw','command','consent','sync_metadata'].includes(input.action)||!key(input.operationId)||!Number.isInteger(input.expectedRevision))return no(400,'Invalid competition command.');
  if(ctx.role==='player'&&input.action!=='consent'||ctx.role!=='player'&&input.action==='consent')return no(403,'Verified role required.');
  const h=await hex({action:input.action,expectedRevision:input.expectedRevision,setup:input.setup??null,command:input.command??null,consent:input.consent??null});
  const receipt=p.receipts.find(x=>x.id===input.operationId);
  if(receipt){if(receipt.actor!==user.id||receipt.hash!==h)return no(409,'Operation already used.');if(ctx.role!=='player'&&p.state){await noLegacy(e,ctx.tournament.id);await mirror(e,ctx,row,p);}return ok({...await view(e,ctx,row,{rehearsal}),alreadyApplied:true,appliedRevision:receipt.revision});}
  if(input.expectedRevision!==row.revision)return no(409,'Competition changed. Refresh first.');
  if(p.receipts.length>=RECEIPT_LIMIT)return no(409,'Competition operation history limit reached.');
  await noLegacy(e,ctx.tournament.id);
  if(p.state&&ctx.role!=='player')await mirror(e,ctx,row,p);
  let setup=p.setup,state=p.state,consents=p.consents;
  if(input.action==='save_setup'){if(state)return no(409,'Draw is locked.');if(p.receipts.length>=30)return no(409,'Setup history limit reached; create a new draft before play.');if(!rehearsal&&input.setup?.duprReviewRequested)return no(409,'DUPR-rated mode is not commissioned for this format.');const directory=await nativeDirectory(e,ctx.scope);setup=validate(()=>validateReleaseSetup(input.setup,directory)).setup;if(Number.isInteger(ctx.tournament.max_players)&&setup.playerIds.length>ctx.tournament.max_players)return no(400,'Selected roster exceeds the competition capacity.');}
  else if(input.action==='create_draw'){if(!rehearsal&&setup.duprReviewRequested)return no(409,'DUPR-rated mode is not commissioned for this format.');if(state||ctx.tournament.status!=='Draft')return no(409,'Draw already created.');if(Number.isInteger(ctx.tournament.max_players)&&setup.playerIds.length>ctx.tournament.max_players)return no(400,'Selected roster exceeds the competition capacity.');const directory=await nativeDirectory(e,ctx.scope);state=validate(()=>makeReleaseDraw({...ctx.tournament,format:setup.format},setup,directory,{rehearsal}));}
  else if(input.action==='command'){
   const optional=['correctScore','hold'].includes(input.command?.kind);
   if(optional&&((state?.scoreCorrections?.length??0)+(state?.holdHistory?.length??0)*2>=20))return no(409,'Optional sporting review limit reached. Existing scores are retained.');
   if(!state||!input.command||Object.keys(input.command).some(k=>!['kind','matchId','a','b','serving','qualifierOrderByPool','tieReason','reason','scores'].includes(k)))return no(400,'Invalid sporting action.');
   if(['score','correctScore'].includes(input.command.kind)&&(!key(input.command.matchId)||!Number.isInteger(input.command.a)||!Number.isInteger(input.command.b)||Math.min(input.command.a,input.command.b)<0||Math.max(input.command.a,input.command.b)>99))return no(400,'Enter two valid scores.');
   state=validate(()=>applyReleaseCommand(state,{...input.command,expectedRevision:state.revision},clock));
  }else if(input.action==='consent'){
   if(!rehearsal||!setup.duprReviewRequested||!setup.playerIds.includes(ctx.playerId)||typeof input.consent!=='boolean')return no(409,'Explicit participant consent is not available.');
   consents={...consents,[ctx.playerId]:{accepted:input.consent,personId:ctx.personId,accountId:user.id,recordedAt:clock(),version:'dupr-event-review-v1'}};
  }else if(input.action==='sync_metadata'&&!state)return no(409,'No draw to synchronise.');
  const revision=row.revision+1;const nextReceipt={id:input.operationId,actor:user.id,hash:h,revision,at:clock()};
  let packed,receiptFields;try{[packed,receiptFields]=await Promise.all([Promise.all([setup,state,consents].map(packCompetitionJSON)),packCompetitionReceipts([...p.receipts,nextReceipt])]);}catch{return no(409,'Competition exceeds tested storage capacity. No change was saved.');}
  const patch={status:state?.status??'Draft',revision,setup_json:packed[0],state_json:packed[1],...receiptFields,consents_json:packed[2]};
  if(!patchLimit(patch))return no(409,'Competition exceeds tested storage limits.');
  // Re-read exact canonical role and scope before atomic state+receipt CAS.
  const freshCtx=await eventContext(e,user,input.tournamentId,Date.parse(clock()));if(freshCtx.role!==ctx.role||freshCtx.playerId!==ctx.playerId||freshCtx.tournament.competition_state_id!==row.id)return no(403,'Access changed.');
  let count,writeError;try{count=(await e.CompetitionSession.updateMany({...ctx.scope,id:row.id,engine:ENGINE,init_lock:row.init_lock,revision:row.revision,status:row.status},{$set:patch})).updated}catch(err){writeError=err;}
  // Exact conditional updateMany acknowledged one matching row. Do not spend
  // a redundant read per successful score wave; only uncertain/conflicting
  // responses require an exact canonical read and receipt reconciliation.
  const fresh=count===1?{...row,...patch}:await exactSession(e.CompetitionSession,ctx.scope),now=await unpack(fresh,freshCtx),proof=now.receipts.find(r=>r.id===input.operationId&&r.actor===user.id&&r.hash===h&&r.revision===revision);
  if(!proof){
   if(fresh.revision!==row.revision)return no(409,'Competition changed. Refresh first.');
   if(writeError?.status===429||writeError?.response?.status===429)return {status:503,body:{success:false,error:'Service is temporarily busy. Your scores are retained on this device.',retryAfterSeconds:15}};
   return no(503,'Save not verified. Refresh; retry only the same operation.');
  }
  if(ctx.role!=='player'&&now.state)await mirror(e,freshCtx,fresh,now);
  return ok({...await view(e,freshCtx,fresh,{rehearsal}),alreadyApplied:count!==1,appliedRevision:revision});
 }catch(err){if(err.status===429||err.response?.status===429)return {status:503,body:{success:false,error:'Service is temporarily busy. Your scores are retained on this device.',retryAfterSeconds:15}};return no(err.known?err.status:503,err.known?err.message:'Competition unavailable. Refresh before retrying.');}
}
