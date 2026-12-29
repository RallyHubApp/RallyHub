// Per-round scoring profile. Legacy sessions keep their original session rules;
// no session-wide mode mutation is needed. A preset finish remains timed.
const modes=new Set(['timed','first_court_to_target','first_to']);
const validId=x=>typeof x==='string'&&x.length>0&&x.length<=160;
const integer=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
const terminal=new Set(['completed','retired','abandoned','not_played']);
const fail=(msg,status=409)=>{throw Object.assign(Error(msg),{status,known:true})};
const parse=x=>{try{return JSON.parse(x)}catch{return null}};
const eq=(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null);
const scope=(s,r)=>r&&s&&String(r.session_id)===String(s.id)&&String(r.tenant_id)===String(s.tenant_id)&&String(r.club_id)===String(s.club_id);
const roundQuery=(s,r)=>({id:r.id,session_id:s.id,tenant_id:s.tenant_id,club_id:s.club_id});
function cleanProfile(p){
 if(!p||p.version!==1||!modes.has(p.mode)||typeof p.winByTwo!=='boolean')fail('Round scoring format requires review.');
 if(p.mode==='timed'){if(p.target!==null||p.winByTwo||p.cap!==null)fail('Invalid timed profile.');}
 if(p.mode==='first_court_to_target'){if(p.target!==11||p.winByTwo||p.cap!==null)fail('Invalid first court profile.');}
 if(p.mode==='first_to'&&(!integer(p.target,1,99)||p.cap!==null&&!integer(p.cap,p.target,99)))fail('Invalid first-to profile.');
 return {version:1,mode:p.mode,target:p.target,winByTwo:p.winByTwo,cap:p.cap};
}
export function legacyKotcRoundProfile(session,round){
 const preset=round?.preset_finish_index;
 let normal;try{normal=JSON.parse(session?.preset_finish_json||'{}').normal_scoring_mode}catch{}
 const mode=preset?'timed':normal||session?.scoring_mode;
 if(mode==='timed')return {version:1,mode,target:null,winByTwo:false,cap:null};
 if(mode==='first_court_to_target')return {version:1,mode,target:11,winByTwo:false,cap:null};
 if(mode==='first_to')return cleanProfile({version:1,mode,target:Number(session.score_target||11),winByTwo:session.win_by_two===true,cap:session.score_cap==null||Number(session.score_cap)===0?null:Number(session.score_cap)});
 fail('Session scoring format unknown.');
}
export function kotcRoundProfile(session,round){
 if(!scope(session,round)||!validId(round.id)||!integer(Number(round.round_number),1,1000))fail('Round scoring scope unavailable.',404);
 if(round.scoring_profile_json!=null&&round.scoring_profile_json!==''){
  const p=cleanProfile(parse(round.scoring_profile_json));
  if(round.preset_finish_index&&p.mode!=='timed')fail('Preset finish must be timed.');
  return p;
 }
 return legacyKotcRoundProfile(session,round);
}
export function selectedKotcRoundProfile(session,round,mode){
 const prior=kotcRoundProfile(session,round);
 if(mode==null)return prior;
 if(mode!=='timed'&&mode!=='first_court_to_target')fail('Choose Timed or First to 11.',400);
 if(round.preset_finish_index&&mode!=='timed')fail('Preset finish uses timed scoring.');
 return mode==='timed'?{version:1,mode,target:null,winByTwo:false,cap:null}:{version:1,mode,target:11,winByTwo:false,cap:null};
}
export function kotcProfileFields(p){return {scoring_mode:p.mode,score_target:p.target,win_by_two:p.winByTwo,score_cap:p.cap}}
export function kotcRoundScoringSession(session,round){return {...session,...kotcProfileFields(kotcRoundProfile(session,round))}}
// Only verified exact saved rounds may determine a score. A proposed round
// must never accept a result, even if the session contains prior live rounds.
export async function readKotcScoringRound(e,session,match,{allowCompleted=terminal.has(match?.status)}={}){
 if(!scope(session,match)||!validId(match.round_id))fail('Score scope unavailable.',404);
 const list=await e.KotcRound.filter({id:match.round_id,session_id:session.id,tenant_id:session.tenant_id,club_id:session.club_id},'id',2);
 const r=list.length===1?list[0]:null;
 if(!scope(session,r)||r.id!==match.round_id||Number(r.round_number)!==Number(match.round_number)||!!r.preset_finish_index!==!!match.preset_finish_index)fail('Score round unavailable.',404);
 if(r.status!=='started'&&!(allowCompleted&&r.status==='completed'))fail('Start the round before entering its scores.');
 return r;
}
export async function kotcScoringSessionForMatch(e,session,match,opts){return kotcRoundScoringSession(session,await readKotcScoringRound(e,session,match,opts))}
export function publicKotcRoundScoring(session,round){
 return round?kotcProfileFields(kotcRoundProfile(session,round)):kotcProfileFields(legacyKotcRoundProfile(session,null));
}
const pristine=(m,now)=>m.status==='scheduled'&&m.team_a_score==null&&m.team_b_score==null&&!m.autosaved_at&&!(m.scoring_lock_owner&&Date.parse(m.scoring_lock_expires_at||'')>now);
// Caller must first verify primary session host/super-admin access. The exact
// round row is the atomic authority shared by select and start. No global
// scoring change, previous rounds, matches or timer mutation.
export async function saveKotcRoundScoring({e,session,round,mode,expectedProposalRevision,now=Date.now()}){
 try{
  if(!['ready','in_progress','paused'].includes(session.status)||!scope(session,round)||round.id!==session.current_round_id||Number(round.round_number)!==Number(session.current_round_number)||round.status!=='proposed'||round.preset_finish_index||(round.setup_write_json||round.setup_write_id))fail('Scoring format can only be changed on the current proposed sporting round.');
  const rev=Number(round.proposal_revision??1);if(!integer(rev,1,100000)||expectedProposalRevision!==rev)fail('Round setup changed; refresh.');
  const matches=await e.KotcMatch.filter({round_id:round.id,session_id:session.id,tenant_id:session.tenant_id,club_id:session.club_id},'id',51);
  if(matches.length!==Number(round.active_court_count)||matches.some(m=>!scope(session,m)||m.round_id!==round.id||!pristine(m,now)))fail('A court score is already in progress. Scoring format is locked.');
  const profile=selectedKotcRoundProfile(session,round,mode),json=JSON.stringify(profile);
  if(round.scoring_profile_json===json)return {status:200,body:{success:true,unchanged:true,round}};
  const patch={scoring_profile_json:json,proposal_revision:rev+1};
  const guard={...roundQuery(session,round),round_number:round.round_number,status:'proposed',proposal_revision:{$eq:round.proposal_revision??null},scoring_profile_json:{$eq:round.scoring_profile_json??null},setup_write_id:{$eq:null}};
  let saved;try{saved=await e.KotcRound.updateMany(guard,{$set:patch});}catch{/* independently check exact result */}
  const fresh=await e.KotcRound.filter(roundQuery(session,round),'id',2);
  if(fresh.length!==1||fresh[0].status!=='proposed'||!Object.entries(patch).every(([k,v])=>eq(fresh[0][k],v)))fail('Round setup changed or save requires verification.');
  if(saved&&saved.updated!==1&&saved.updated!==0)fail('Round format save requires verification.',503);
  // A concurrent identical request is harmless: exact saved format is returned.
  return {status:200,body:{success:true,round:fresh[0],alreadyApplied:saved?.updated!==1}};
 }catch(error){return {status:error.known?error.status:503,body:{success:false,error:error.known?error.message:'Round format could not be verified.'}};}
}
// Final start commit is a single exact round CAS: mode and started status
// become durable together. Racing mode changes or duplicate starts cannot
// silently select inconsistent rules. Prior layout-save behavior unchanged.
export async function freezeKotcRoundStart({e,session,round,expectedProposalRevision,mode,commandId,patch}){
 if(!scope(session,round)||round.id!==session.current_round_id||Number(round.round_number)!==Number(session.current_round_number)||!['proposed','confirmed'].includes(round.status)||!validId(commandId)||expectedProposalRevision!==Number(round.proposal_revision??1)||patch?.status!=='started'||(round.setup_write_json||round.setup_write_id))fail('Round start changed; refresh.');
 const selected=selectedKotcRoundProfile(session,round,mode),profile=JSON.stringify(selected);
 // Every call freezes its exact reviewed round. No historical profile rewrite.
 const final={...patch,scoring_profile_json:profile,scoring_start_command_id:commandId};
 const guard={...roundQuery(session,round),round_number:round.round_number,status:round.status,proposal_revision:{$eq:round.proposal_revision??null},scoring_profile_json:{$eq:round.scoring_profile_json??null},setup_write_id:{$eq:null}};
 let result;try{result=await e.KotcRound.updateMany(guard,{$set:final});}catch{/* read actual committed state once */}
 const fresh=await e.KotcRound.filter(roundQuery(session,round),'id',2);
 if(fresh.length!==1||!Object.entries(final).every(([k,v])=>eq(fresh[0][k],v))||result&&result.updated!==1&&result.updated!==0)fail('Round start or scoring format changed; refresh before retrying.');
 return fresh[0];
}

// Proposed layout and scoring format share the same exact round CAS. The
// persisted intent is deterministic and contains only synthetic-safe IDs and
// expected revisions. Child mutations are compare-and-set, never blind retry.
const guardRound=(s,r)=>({...roundQuery(s,r),round_number:r.round_number,status:r.status,proposal_revision:{$eq:r.proposal_revision??null},scoring_profile_json:{$eq:r.scoring_profile_json??null},setup_write_id:{$eq:r.setup_write_id??null}});
const actualRow=async(entity,q)=>{const a=await entity.filter(q,'id',2);if(a.length!==1)fail('Setup record requires review.',503);return a[0]};
const guardedWrite=async(entity,q,patch,readQuery=q)=>{
 let attempt;try{attempt=await entity.updateMany(q,{$set:patch})}catch{}
 const row=await actualRow(entity,readQuery);
 if(!Object.entries(patch).every(([k,v])=>eq(row[k],v))||attempt&&![0,1].includes(attempt.updated))fail('Round setup save requires verification.',409);
 return row;
};
const exactChildQuery=(s,r,x)=>({id:x.id,round_id:r.id,session_id:s.id,tenant_id:s.tenant_id,club_id:s.club_id});
const serial=x=>JSON.stringify(x);
const digest=async x=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(x))),b=>b.toString(16).padStart(2,'0')).join('');
const compareSlot=(a,b)=>Number(a.ladder_court_rank)-Number(b.ladder_court_rank)||String(a.team_side).localeCompare(String(b.team_side))||Number(a.slot_number)-Number(b.slot_number);
const keysFor=x=>Object.fromEntries(Object.entries(x).map(([k,v])=>[k,{$eq:v??null}]));
const setupScopeOK=(s,r)=>['ready','in_progress','paused'].includes(s?.status)&&scope(s,r)&&r.id===s.current_round_id&&Number(r.round_number)===Number(s.current_round_number)&&r.status==='proposed';
export async function saveKotcProposedLayout({e,session,round,expectedProposalRevision,commandId,actorId,requested={},mode,kind,now=Date.now(),finalPatch={}}){
 if(!setupScopeOK(session,round)||!validId(commandId)||!validId(actorId)||!['start','adjust'].includes(kind)||expectedProposalRevision!==Number(round.proposal_revision??1)||!requested||typeof requested!=='object'||Array.isArray(requested))fail('Round setup changed; refresh.');
 const slots=(await e.KotcRoundSlot.filter({round_id:round.id,session_id:session.id,tenant_id:session.tenant_id,club_id:session.club_id},'id',201)).sort(compareSlot);
 const matches=await e.KotcMatch.filter({round_id:round.id,session_id:session.id,tenant_id:session.tenant_id,club_id:session.club_id},'id',51);
 if(slots.length!==Number(round.active_court_count)*4||matches.length!==Number(round.active_court_count)||Object.keys(requested).some(id=>!slots.some(s=>s.id===id))||slots.some(s=>!scope(session,s)||s.round_id!==round.id)||matches.some(m=>!scope(session,m)||m.round_id!==round.id||!pristine(m,now)))fail('Exact proposed court assignments unavailable.');
 const profile=kind==='start'?selectedKotcRoundProfile(session,round,mode):kotcRoundProfile(session,round);
 const previous=parse(round.setup_write_json);
 const target=slots.map(s=>({id:s.id,participantId:String(requested[s.id]??s.participant_id)}));
 if(new Set(target.map(x=>x.participantId)).size!==target.length)fail('A participant appears more than once.',400);
 const bySlot=new Map(target.map(s=>[s.id,s.participantId]));
 const participants=await e.KotcSessionParticipant.filter({session_id:session.id,tenant_id:session.tenant_id,club_id:session.club_id},'id',101);
 const eligible=new Set(participants.filter(p=>['registered','confirmed','present','leaving_early'].includes(p.status)&&!(p.scheduled_departure_at&&Date.parse(p.scheduled_departure_at)<=now)).map(p=>String(p.id)));
 if(participants.length>100||target.some(s=>!eligible.has(s.participantId)))fail('Round includes an unavailable player.');
 const lockRows=await e.KotcFixedPair.filter({session_id:session.id,tenant_id:session.tenant_id,club_id:session.club_id,status:'active'},'id',101);
 const teams=matches.map(m=>({match:m,rank:Number(m.ladder_court_rank),a:slots.filter(s=>Number(s.ladder_court_rank)===Number(m.ladder_court_rank)&&s.team_side==='A').map(s=>bySlot.get(s.id)),b:slots.filter(s=>Number(s.ladder_court_rank)===Number(m.ladder_court_rank)&&s.team_side==='B').map(s=>bySlot.get(s.id))}));
 if(new Set(teams.map(t=>t.rank)).size!==matches.length||teams.some(t=>t.a.length!==2||t.b.length!==2))fail('Every active court must contain two complete teams.');
 if(kind==='start'&&lockRows.some(l=>l.pair_source==='host_selected'&&target.some(s=>s.participantId===String(l.participant1_id))&&target.some(s=>s.participantId===String(l.participant2_id))&&!teams.some(t=>[t.a,t.b].some(a=>a.includes(String(l.participant1_id))&&a.includes(String(l.participant2_id))))))fail('Round not ready: a locked pair is split.');
 let intent;
 if(round.setup_write_id&&!round.setup_write_json||round.setup_write_json&&!round.setup_write_id)fail('Round setup intent requires review.',503);
 if(round.setup_write_json){
  if(!previous||previous.kind!==kind||previous.commandId!==commandId||previous.actorId!==actorId||!eq(previous.target,target)||!eq(previous.profile,profile))fail('Another round setup is being saved. Refresh; do not start a second round.');
  if(await digest(round.setup_write_json)!==round.setup_write_id)fail('Round setup intent digest changed.',503);
  intent=previous;
 }else{
  const slotPlan=slots.flatMap(s=>String(s.participant_id)===bySlot.get(s.id)?[]:[{id:s.id,before:{participant_id:s.participant_id,assignment_revision:s.assignment_revision??null},after:{participant_id:bySlot.get(s.id),assignment_type:'manual_override',assignment_revision:Number(s.assignment_revision||1)+1}}]);
  const matchPlan=teams.flatMap(({match:m,a,b})=>eq(m.team_a_participant_ids,a)&&eq(m.team_b_participant_ids,b)?[]:[{id:m.id,before:{revision:m.revision??null,status:'scheduled',team_a_participant_ids:m.team_a_participant_ids,team_b_participant_ids:m.team_b_participant_ids},after:{revision:Number(m.revision||0)+1,team_a_participant_ids:a,team_b_participant_ids:b,command_id:commandId}}]);
  if(kind==='adjust'&&!slotPlan.length&&!matchPlan.length)return {round,slots,matches,changes:[],noChange:true};
  intent={version:1,kind,commandId,actorId,target,profile,slotPlan,matchPlan,finalPatch,at:new Date(now).toISOString()};
  if(serial(intent).length>30000)fail('Round layout is too large to save safely.',400);
  const guard=guardRound(session,round);
  round=await guardedWrite(e.KotcRound,guard,{setup_write_json:serial(intent),setup_write_id:await digest(serial(intent))},roundQuery(session,round));
 }
 const claim=serial(intent);
 if(round.setup_write_json!==claim||round.setup_write_id!==await digest(claim))fail('Round layout claim changed.');
 for(const [entity,list] of [[e.KotcRoundSlot,intent.slotPlan],[e.KotcMatch,intent.matchPlan]]){
  for(const plan of list){
   const q=exactChildQuery(session,round,plan);
   const child=await actualRow(entity,q);
   if(Object.entries(plan.after).every(([k,v])=>eq(child[k],v)))continue;
   if(!Object.entries(plan.before).every(([k,v])=>eq(child[k],v)))fail('A court assignment changed during recovery. Stop and review.',409);
   await guardedWrite(entity,{...q,...keysFor(plan.before)},plan.after,q);
  }
 }
 const freshSlots=(await e.KotcRoundSlot.filter({round_id:round.id,session_id:session.id,tenant_id:session.tenant_id,club_id:session.club_id},'id',201)).sort(compareSlot);
 const freshMatches=await e.KotcMatch.filter({round_id:round.id,session_id:session.id,tenant_id:session.tenant_id,club_id:session.club_id},'id',51);
 if(!eq(freshSlots.map(s=>({id:s.id,participantId:String(s.participant_id)})),intent.target)||freshMatches.length!==teams.length||freshMatches.some(m=>{const t=teams.find(t=>t.match.id===m.id);return !t||!pristine(m,now)||!eq(m.team_a_participant_ids,t.a)||!eq(m.team_b_participant_ids,t.b)}))fail('Court layout readback requires review.',503);
 const changes=intent.slotPlan.map(p=>({slotId:p.id,fromParticipantId:p.before.participant_id,toParticipantId:p.after.participant_id}));
 const final=kind==='start'?{...intent.finalPatch,status:'started',scoring_profile_json:serial(intent.profile),scoring_start_command_id:commandId,setup_write_json:null,setup_write_id:null}:{...intent.finalPatch,proposal_revision:Number(round.proposal_revision??1)+1,setup_write_json:null,setup_write_id:null};
 const held=await actualRow(e.KotcRound,roundQuery(session,round));if(held.setup_write_id!==round.setup_write_id||held.setup_write_json!==claim)fail('Round setup intent changed.',409);
 const saved=await guardedWrite(e.KotcRound,guardRound(session,round),final,roundQuery(session,round));
 return {round:saved,slots:freshSlots,matches:freshMatches,changes};
}
// Existing surgical substitutions, pair selection and roster moves keep their
// existing behavior, but acquire the same proposed-round fence before writing.
// They cannot race a newly started round. An interrupted multi-record legacy
// operation is held for review rather than silently permitting play.
export async function beginKotcProposalMutation({e,session,round,kind,commandId,actorId}){
 if(!round||round.status!=='proposed')return null;
 if(!setupScopeOK(session,round)||!validId(commandId)||!validId(actorId)||round.setup_write_id||round.setup_write_json)fail('Round setup is being saved. Refresh.');
 const recoverable=!['finish','abandon','reset_setup'].includes(kind);
 const q={round_id:round.id,session_id:session.id,tenant_id:session.tenant_id,club_id:session.club_id};
 const [slots,matches]=recoverable?await Promise.all([e.KotcRoundSlot.filter(q,'id',201),e.KotcMatch.filter(q,'id',51)]):[[],[]];
 const snapshot=recoverable?{
  slots:slots.map(x=>({id:x.id,participant_id:x.participant_id,assignment_type:x.assignment_type,assignment_revision:x.assignment_revision??null,replacement_for_participant_id:x.replacement_for_participant_id??null})),
  matches:matches.map(x=>({id:x.id,team_a_participant_ids:x.team_a_participant_ids,team_b_participant_ids:x.team_b_participant_ids,revision:x.revision??null}))
 }:null;
 const intent=serial({version:1,kind:'legacy_'+kind,commandId,actorId,revision:Number(round.proposal_revision??1),snapshot});
 if(intent.length>30000)fail('Setup too large for safe recovery.',400);
 const id=await digest(intent);
 const saved=await guardedWrite(e.KotcRound,guardRound(session,round),{setup_write_id:id,setup_write_json:intent},roundQuery(session,round));
 return {id,intent,round:saved};
}
export async function finishKotcProposalMutation({e,session,claim}){
 if(!claim)return null;
 const fresh=await actualRow(e.KotcRound,roundQuery(session,claim.round));
 if(!setupScopeOK(session,fresh)||fresh.setup_write_id!==claim.id||fresh.setup_write_json!==claim.intent)fail('Round setup mutation ownership changed.',503);
 return guardedWrite(e.KotcRound,guardRound(session,fresh),{setup_write_id:null,setup_write_json:null,proposal_revision:Math.max(Number(fresh.proposal_revision??1),Number(claim.round.proposal_revision??1)+1)},roundQuery(session,fresh));
}
export async function confirmKotcProposal({e,session,round,patch}){
 if(!setupScopeOK(session,round)||round.setup_write_id||round.setup_write_json||patch?.status!=='confirmed')fail('Round setup changed; refresh.');
 return guardedWrite(e.KotcRound,guardRound(session,round),patch,roundQuery(session,round));
}
export async function closeKotcProposalMutation({e,session,claim,patch}){
 if(!claim||!['abandoned','completed'].includes(patch?.status))fail('Round closure requires exact proposal review.');
 const fresh=await actualRow(e.KotcRound,roundQuery(session,claim.round));
 if(!setupScopeOK(session,fresh)||fresh.setup_write_id!==claim.id||fresh.setup_write_json!==claim.intent)fail('Round closure ownership changed.',503);
 return guardedWrite(e.KotcRound,guardRound(session,fresh),{...patch,setup_write_id:null,setup_write_json:null},roundQuery(session,fresh));
}

// A failed legacy operation is marked only after its handler has stopped writing.
// A browser timeout alone is not evidence that a writer has stopped. No timeout
// based unlock is allowed. A confirmed failed save can be reconciled in-place;
// partial layout changes revert to the exact previously reviewed court mapping,
// while roster and pair changes already committed are retained for host review.
export async function markKotcProposalMutationFailed({e,session,claim}){
 if(!claim)return;
 const fresh=await actualRow(e.KotcRound,roundQuery(session,claim.round));
 if(!setupScopeOK(session,fresh)||fresh.setup_write_id!==claim.id||fresh.setup_write_json!==claim.intent)return;
 const original=parse(claim.intent);if(!original?.snapshot)return;
 const failed=serial({...original,failed:true});
 return guardedWrite(e.KotcRound,guardRound(session,fresh),{setup_write_json:failed,setup_write_id:await digest(failed)},roundQuery(session,fresh));
}
export async function recoverKotcLegacyProposal({e,session,round,expectedHoldId,actorId,isAdmin=false,now=Date.now()}){
 if(!setupScopeOK(session,round)||!round.setup_write_json||round.setup_write_id!==expectedHoldId||await digest(round.setup_write_json)!==expectedHoldId)fail('Setup recovery changed. Refresh.');
 const intent=parse(round.setup_write_json);
 if(!intent||!String(intent.kind).startsWith('legacy_')||intent.failed!==true||!intent.snapshot||(!isAdmin&&intent.actorId!==actorId))fail('Only the original host or Super Admin may recover a verified failed setup.',403);
 const q={round_id:round.id,session_id:session.id,tenant_id:session.tenant_id,club_id:session.club_id};
 const slots=await e.KotcRoundSlot.filter(q,'id',201),matches=await e.KotcMatch.filter(q,'id',51);
 const prior=intent.snapshot;
 if(slots.length!==prior.slots.length||matches.length!==prior.matches.length||slots.length!==Number(round.active_court_count)*4||matches.length!==Number(round.active_court_count)||slots.some(x=>!prior.slots.find(y=>x.id===y.id))||matches.some(x=>!prior.matches.find(y=>x.id===y.id)||!pristine(x,now)))fail('The failed round is not safe to recover automatically. Review with Super Admin.',409);
 const consistent=(ss,mm)=>new Set(ss.map(x=>String(x.participant_id))).size===ss.length&&mm.every(m=>{
  const team=(side)=>ss.filter(x=>x.ladder_court_rank===m.ladder_court_rank&&x.team_side===side).sort(compareSlot).map(x=>String(x.participant_id));
  return eq(team('A'),m.team_a_participant_ids)&&eq(team('B'),m.team_b_participant_ids);
 });
 let restoredLayout=intent.restoreLayout===true;
 if(!consistent(slots,matches)||restoredLayout){
  if(!restoredLayout){
   const next=serial({...intent,restoreLayout:true}),id=await digest(next);
   round=await guardedWrite(e.KotcRound,guardRound(session,round),{setup_write_id:id,setup_write_json:next},roundQuery(session,round));
   expectedHoldId=id;
  }
  restoredLayout=true;
  // Verify original reviewed map itself is complete before changing a child.
  const snapshotSlots=slots.map(x=>({...x,...prior.slots.find(z=>z.id===x.id)})),snapshotMatches=matches.map(x=>({...x,...prior.matches.find(z=>z.id===x.id)}));
  if(!consistent(snapshotSlots,snapshotMatches))fail('Original round mapping is inconsistent. No recovery writes made.',409);
  for(const x of slots){const old=prior.slots.find(y=>y.id===x.id);const fields={participant_id:old.participant_id,assignment_type:old.assignment_type,replacement_for_participant_id:old.replacement_for_participant_id};if(Object.entries(fields).every(([k,v])=>eq(x[k],v)))continue;
   await guardedWrite(e.KotcRoundSlot,{...exactChildQuery(session,round,x),assignment_revision:{$eq:x.assignment_revision??null},participant_id:x.participant_id},{...fields,assignment_revision:Number(x.assignment_revision||0)+1},exactChildQuery(session,round,x));
  }
  for(const x of matches){const old=prior.matches.find(y=>y.id===x.id),fields={team_a_participant_ids:old.team_a_participant_ids,team_b_participant_ids:old.team_b_participant_ids};if(Object.entries(fields).every(([k,v])=>eq(x[k],v)))continue;
   await guardedWrite(e.KotcMatch,{...exactChildQuery(session,round,x),revision:{$eq:x.revision??null},status:'scheduled',team_a_score:{$eq:null},team_b_score:{$eq:null},scoring_lock_owner:{$eq:x.scoring_lock_owner??null}}, {...fields,revision:Number(x.revision||0)+1,command_id:intent.commandId},exactChildQuery(session,round,x));
  }
 }
 const latestSlots=await e.KotcRoundSlot.filter(q,'id',201),latestMatches=await e.KotcMatch.filter(q,'id',51);
 if(latestSlots.length!==slots.length||latestMatches.length!==matches.length||latestMatches.some(x=>!pristine(x,now))||!consistent(latestSlots,latestMatches)||restoredLayout&&(latestSlots.some(x=>!eq(x.participant_id,prior.slots.find(y=>x.id===y.id)?.participant_id))||latestMatches.some(x=>!eq(x.team_a_participant_ids,prior.matches.find(y=>x.id===y.id)?.team_a_participant_ids)||!eq(x.team_b_participant_ids,prior.matches.find(y=>x.id===y.id)?.team_b_participant_ids))))fail('Recovered layout requires review; round remains held.',409);
 const fresh=await actualRow(e.KotcRound,roundQuery(session,round));
 if(fresh.setup_write_id!==expectedHoldId||fresh.setup_write_json!==round.setup_write_json||!setupScopeOK(session,fresh))fail('Recovery ownership changed.');
 const released=await guardedWrite(e.KotcRound,guardRound(session,fresh),{setup_write_id:null,setup_write_json:null,proposal_revision:Number(fresh.proposal_revision??1)+1},roundQuery(session,fresh));
 return {round:released,restoredLayout,reviewRequired:true};
}
