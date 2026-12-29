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
  if(!['ready','in_progress','paused'].includes(session.status)||!scope(session,round)||round.id!==session.current_round_id||Number(round.round_number)!==Number(session.current_round_number)||round.status!=='proposed'||round.preset_finish_index)fail('Scoring format can only be changed on the current proposed sporting round.');
  const rev=Number(round.proposal_revision??1);if(!integer(rev,1,100000)||expectedProposalRevision!==rev)fail('Round setup changed; refresh.');
  const matches=await e.KotcMatch.filter({round_id:round.id,session_id:session.id,tenant_id:session.tenant_id,club_id:session.club_id},'id',51);
  if(matches.length!==Number(round.active_court_count)||matches.some(m=>!scope(session,m)||m.round_id!==round.id||!pristine(m,now)))fail('A court score is already in progress. Scoring format is locked.');
  const profile=selectedKotcRoundProfile(session,round,mode),json=JSON.stringify(profile);
  if(round.scoring_profile_json===json)return {status:200,body:{success:true,unchanged:true,round}};
  const patch={scoring_profile_json:json,proposal_revision:rev+1};
  const guard={...roundQuery(session,round),round_number:round.round_number,status:'proposed',proposal_revision:{$eq:round.proposal_revision??null},scoring_profile_json:{$eq:round.scoring_profile_json??null}};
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
 if(!scope(session,round)||round.id!==session.current_round_id||Number(round.round_number)!==Number(session.current_round_number)||!['proposed','confirmed'].includes(round.status)||!validId(commandId)||expectedProposalRevision!==Number(round.proposal_revision??1)||patch?.status!=='started')fail('Round start changed; refresh.');
 const selected=selectedKotcRoundProfile(session,round,mode),profile=JSON.stringify(selected);
 // Every call freezes its exact reviewed round. No historical profile rewrite.
 const final={...patch,scoring_profile_json:profile,scoring_start_command_id:commandId};
 const guard={...roundQuery(session,round),round_number:round.round_number,status:round.status,proposal_revision:{$eq:round.proposal_revision??null},scoring_profile_json:{$eq:round.scoring_profile_json??null}};
 let result;try{result=await e.KotcRound.updateMany(guard,{$set:final});}catch{/* read actual committed state once */}
 const fresh=await e.KotcRound.filter(roundQuery(session,round),'id',2);
 if(fresh.length!==1||!Object.entries(final).every(([k,v])=>eq(fresh[0][k],v))||result&&result.updated!==1&&result.updated!==0)fail('Round start or scoring format changed; refresh before retrying.');
 return fresh[0];
}
