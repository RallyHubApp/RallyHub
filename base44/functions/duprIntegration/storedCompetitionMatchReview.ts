import {validateMatch} from './uatCore.ts';

/** Common, read-only review of authoritative competition results. No transport
 * or credentials, and never an authority to submit a payload to DUPR. */
type Identity={duprId?:string,verified?:boolean,consent?:boolean};
const text=(v:any)=>String(v??'').trim();
const safeId=(v:any)=>/^[a-zA-Z0-9_-]{1,70}$/.test(text(v));
const canonicalDate=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const forbid=(m:any)=>m.rehearsal||m.excluded_from_dupr||m.forfeit||m.retired||m.withdrawal||m.is_bye||!['normal',''].includes(text(m.finishMethod));
function settledScore(a:any,b:any,rule:string){
 if(!Number.isInteger(a)||!Number.isInteger(b)||Math.min(a,b)<0||a===b)return false;
 const settings=/^first_(11|15|21)_by([12])$/.exec(rule);
 if(!settings)return false;
 const hi=Math.max(a,b),lo=Math.min(a,b),target=Number(settings[1]),margin=Number(settings[2]);
 return margin===1?hi===target&&lo<target:hi>=target&&hi-lo>=2&&(hi===target||hi-lo===2);
}
export function prepareStoredCompetitionDuprReview(input:any){
 const {source,event,rows,identities,prior={}}=input;
 const candidates:any[]=[],excluded:any[]=[];
 const done=(gate:string)=>({mode:'review_only',providerCalled:false,gate,candidates,excluded});
 if(!['RR','KOTC'].includes(source))return done('unsupported_format');
 if(event?.rehearsal||event?.sandbox||event?.excludedFromRatings)return done('unrated_environment');
 if(event?.reportingEnabled!==true)return done('event_not_opted_in');
 if(event?.clubAuthorised!==true)return done('club_authorisation_required');
 if(!event?.finalised)return done('event_not_finalised');
 if(!safeId(event?.id)||!canonicalDate(event?.date)||!text(event?.name)||!['SIDEOUT','RALLY'].includes(event?.scoringType))
  return done('event_metadata_or_scoring_type_missing');
 if(!Array.isArray(rows)||!rows.length)return done('no_matches');
 const used=new Set<string>();
 const identifiers=rows.map(m=>text(m.id));
 if(new Set(identifiers).size!==identifiers.length||!identifiers.every(safeId))return done('unsafe_match_identifiers');
 for(const match of rows){
  const matchId=match.id,reason=(why:string)=>excluded.push({matchId,reason:why});
  const identifier='RH-'+source+'-'+event.id+'-'+matchId;
  if(prior[identifier]){reason(['sent','submitted','accepted'].includes(prior[identifier])?'already_reported':'reconcile_existing_attempt');continue;}
  if(match.completed!==true){reason('score_unconfirmed');continue;}
  if(match.profileError){reason(match.profileError);continue;}
  if(forbid(match)){reason('non_standard_match');continue;}
  if(!/^first_(11|15|21)_by[12]$/.test(match.rule)){reason('non_points_scoring');continue;}
  if(!settledScore(match.a,match.b,match.rule)||match.winner!==(match.a>match.b?'A':'B')){reason('invalid_points_result');continue;}
  const a=match.teamA,b=match.teamB;
  if(!Array.isArray(a)||!Array.isArray(b)||![1,2].includes(a.length)||a.length!==b.length||
    [...a,...b].some(id=>!safeId(id))||new Set([...a,...b]).size!==a.length+b.length){reason('invalid_players');continue;}
  if(source==='KOTC'&&a.length!==2){reason('invalid_kotc_players');continue;}
  const persons=[...a,...b].map(id=>identities?.[id] as Identity);
  if(persons.some(p=>p?.consent!==true)){reason('player_consent_missing');continue;}
  if(persons.some(p=>p?.verified!==true||!text(p.duprId))){reason('verified_dupr_id_missing');continue;}
  if(new Set(persons.map(p=>text(p.duprId).toUpperCase())).size!==persons.length){reason('duplicate_dupr_identity');continue;}
  const side=(ids:string[],score:number)=>({player1:text(identities[ids[0]].duprId),...(ids.length===2?{player2:text(identities[ids[1]].duprId)}:{}),game1:score});
  // Existing partner payload validation is reused. This review never sets
  // a fake club ID or selects endpoints; deployment must wire authorised transport.
  const row={identifier,event:text(event.name).slice(0,180),matchDate:event.date,location:text(event.location).slice(0,180),
   format:a.length===1?'SINGLES':'DOUBLES',bracket:text(match.stage).slice(0,100),matchType:event.scoringType,
   matchSource:'PARTNER',matchPlayType:'TOURNAMENT',matchCompletionType:'COMPLETED',teamA:side(a,match.a),teamB:side(b,match.b)};
  if(!validateMatch(row,false).ok||used.has(identifier)){reason('provider_payload_invalid');continue;}
  used.add(identifier);candidates.push(row);
 }
 return done(candidates.length?'ready_for_review':'none_eligible');
}

export function reviewRoundRobinStoredResults(state:any,context:any){
 const event={...context.event,id:state?.id,reportingEnabled:state?.duprEnabled===true,finalised:state?.status==='Completed',sandbox:state?.sandbox===true};
 const rows=(state?.matches||[]).map((m:any)=>({id:m.id,stage:m.stage||((m.group?'Pool '+m.group+' · ':'')+'Round '+m.round),completed:m.status==='Completed',
    teamA:m.team1_player_ids,teamB:m.team2_player_ids,a:m.scores?.[0]?.team1,b:m.scores?.[0]?.team2,
    winner:m.winner_team==='team1'?'A':m.winner_team==='team2'?'B':null,rule:state.matchFormat,finishMethod:m.finishMethod,
    forfeit:m.forfeit,retired:m.retired,withdrawal:m.withdrawal,is_bye:m.is_bye}));
 return prepareStoredCompetitionDuprReview({...context,event,rows,source:'RR'});
}

// Use the exact persisted round, not the session's default, for each KOTC
// result. This mirrors the current live per-round profile contract. No fallback
// on missing/malformed/foreign round data, nor on shared first-court-to-target.
const sameScope=(session:any,row:any)=>row&&session&&safeId(session.id)&&safeId(session.tenant_id)&&safeId(session.club_id)&&
  row.session_id===session.id&&row.tenant_id===session.tenant_id&&row.club_id===session.club_id;
function ruleForKotcRound(session:any,m:any,rounds:any[]){
 const found=(rounds||[]).filter(r=>r.id===m.round_id&&sameScope(session,r));
 if(found.length!==1||found[0].status!=='completed'||Number(found[0].round_number)!==Number(m.round_number)||
    !!found[0].preset_finish_index!==!!m.preset_finish_index||found[0].setup_write_id||found[0].setup_write_json)
  return {rule:'',profileError:'round_scoring_unverified'};
 const round=found[0];
 if(round.preset_finish_index)return {rule:''};
 let p:any;
 if(round.scoring_profile_json!=null&&round.scoring_profile_json!==''){
  try{p=JSON.parse(round.scoring_profile_json)}catch{return {rule:'',profileError:'round_scoring_unverified'};}
  if(p?.version!==1||typeof p.winByTwo!=='boolean'||!round.scoring_start_command_id||
    !['timed','first_court_to_target','first_to'].includes(p.mode))return {rule:'',profileError:'round_scoring_unverified'};
  if(p.mode==='timed'&&(p.target!==null||p.winByTwo||p.cap!==null))return {rule:'',profileError:'round_scoring_unverified'};
  if(p.mode==='first_court_to_target'&&(p.target!==11||p.winByTwo||p.cap!==null))return {rule:'',profileError:'round_scoring_unverified'};
 }else{
  let normal;try{normal=JSON.parse(session.preset_finish_json||'{}').normal_scoring_mode}catch{return {rule:'',profileError:'round_scoring_unverified'};}
  p={mode:normal||session.scoring_mode,target:Number(session.score_target||11),winByTwo:session.win_by_two===true,cap:session.score_cap==null||Number(session.score_cap)===0?null:Number(session.score_cap)};
 }
 if(p.mode!=='first_to'||p.cap!==null)return {rule:''};
 if(![11,15,21].includes(p.target))return {rule:''};
 return {rule:`first_${p.target}_by${p.winByTwo?2:1}`};
}
export function reviewKotcStoredResults(session:any,matches:any[],participants:any[],context:any){
 const members=new Map((participants||[]).filter(p=>sameScope(session,p)).map(p=>[p.id,p]));
 const ids=(people:string[])=>Array.isArray(people)?people.map(id=>members.get(id)?.player_id):[];
 const event={...context.event,id:session?.id,reportingEnabled:context.event?.reportingEnabled===true,
   finalised:['completed','finalised'].includes(session?.status),sandbox:!!(session?.test_mode||session?.exclusion_reason||session?.excluded_from_leaderboard||session?.rehearsal)||!session?.id};
 const rows=(matches||[]).filter(m=>sameScope(session,m)).map(m=>({id:m.id,stage:'Round '+m.round_number,completed:m.status==='completed',
    a:m.team_a_score,b:m.team_b_score,winner:m.winner_side,teamA:ids(m.team_a_participant_ids),teamB:ids(m.team_b_participant_ids),...ruleForKotcRound(session,m,context.rounds),
    finishMethod:m.serving_side_at_horn?'timed_serving_tiebreak':m.result_method,forfeit:m.forfeit,retired:m.retired,withdrawal:m.withdrawal}));
 return prepareStoredCompetitionDuprReview({...context,event,rows,source:'KOTC'});
}
