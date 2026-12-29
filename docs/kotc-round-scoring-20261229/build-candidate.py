from pathlib import Path
import json,re
d=Path(__file__).parent
read=lambda n:(d/'original'/n).read_text()
def save(n,s):(d/'candidate'/n).write_text(s)
def rep(s,a,b,n=1):
 if s.count(a)!=n: raise RuntimeError(f'Unexpected source count {s.count(a)} expected {n}: {a[:110]}')
 return s.replace(a,b)
def imp(s,names):return "import {"+",".join(names)+"} from '../../shared/kotcRoundScoring.mjs';\n"+s
legacy="function scoringSessionForMatch(session:any,match:any){let original;try{original=JSON.parse(session.preset_finish_json||'{}').normal_scoring_mode}catch{}return {...session,scoring_mode:match.preset_finish_index?'timed':original||session.scoring_mode};}"
# All scoring paths validate against the exact locked round, not current
# session mode. Current scorer already has the authoritative round.
for name in ['kotcCommand','saveKotcScore','kotcPlayerScore','kotcScorer']:
 s=read(name+'.ts.txt')
 s=rep(s,legacy,'')
 s=imp(s,['kotcRoundProfile','kotcProfileFields','kotcRoundScoringSession','kotcScoringSessionForMatch','readKotcScoringRound','publicKotcRoundScoring','saveKotcRoundScoring','freezeKotcRoundStart'] if name=='kotcCommand' else ['kotcRoundScoringSession','kotcScoringSessionForMatch','readKotcScoringRound','publicKotcRoundScoring'])
 if name=='kotcScorer':
  s=rep(s,'scoringSessionForMatch(session,match)','kotcRoundScoringSession(session,round)')
  s=rep(s,'scoring_mode:session.scoring_mode,score_target:session.score_target,win_by_two:session.win_by_two','...publicKotcRoundScoring(session,round)')
 elif name=='kotcPlayerScore':
  s=rep(s,'scoringSessionForMatch(session,match)','kotcRoundScoringSession(session,scoringRound)')
  s=rep(s," if(action==='claim'){"," const scoringRound=await readKotcScoringRound(base44.asServiceRole.entities,session,match,{allowCompleted:false});\n if(action==='claim'){")
 else:
  s=rep(s,'scoringSessionForMatch(session,match)','await kotcScoringSessionForMatch(base44.asServiceRole.entities,session,match)',2 if name=='kotcCommand' else 1)
 if name=='kotcCommand':
  # Autosave previously accepted a future proposed match. The exact round
  # must already have started even though an earlier round left session live.
  s=rep(s,"      if (RESOLVED.has(match.status)) return Response.json({ error:'Resolved matches require a correction command.' }, { status:409 });","      if (RESOLVED.has(match.status)) return Response.json({ error:'Resolved matches require a correction command.' }, { status:409 });\n      await readKotcScoringRound(base44.asServiceRole.entities,session,match,{allowCompleted:false});")
  old=s[s.index("    } else if (commandType === 'update_prestart_scoring_mode') {"):s.index("    } else if (commandType === 'update_timer_settings') {")]
  new="""    } else if (commandType === 'update_prestart_scoring_mode') {
      const proposedRows=await base44.asServiceRole.entities.KotcRound.filter({id:String(body.roundId||''),session_id:session.id,tenant_id:session.tenant_id,club_id:session.club_id},'id',2);
      const proposed=proposedRows.length===1?proposedRows[0]:null;
      const change=await saveKotcRoundScoring({e:base44.asServiceRole.entities,session,round:proposed,mode:body.scoringMode,expectedProposalRevision:Number(body.expectedProposalRevision)});
      if(change.status!==200)return Response.json(change.body,{status:change.status});
      result={...change.body,session};
      if(!change.body.unchanged&&!change.body.alreadyApplied)try{await base44.asServiceRole.entities.AuditLog.create({tenant_id:session.tenant_id,club_id:session.club_id,user_id:user.id,action:'kotc_round_scoring_mode_updated',entity_type:'KotcRound',entity_id:proposed.id,scope_type:'KotcSession',scope_id:session.id,after_state:change.body.round.scoring_profile_json});}catch{}
"""
  s=rep(s,old,new)
  s=rep(s,"      if(session.scoring_mode!=='first_court_to_target'||session.status!=='in_progress')return Response.json({error:'Only a live first-court-to-target round can be called.'},{status:409});\n      const round=(await withRateLimitRetry('call round lookup',()=>base44.asServiceRole.entities.KotcRound.filter({id:session.current_round_id,session_id:session.id})))?.[0];","      const round=(await withRateLimitRetry('call round lookup',()=>base44.asServiceRole.entities.KotcRound.filter({id:session.current_round_id,session_id:session.id})))?.[0];\n      if(!round||kotcRoundProfile(session,round).mode!=='first_court_to_target'||session.status!=='in_progress')return Response.json({error:'Only a live first-court-to-target round can be called.'},{status:409});")
  # Alternate prepare route: validate previous actual format, inherit for new round.
  s=rep(s,"if(session.scoring_mode==='first_court_to_target'){","if(kotcRoundProfile(session,currentRound).mode==='first_court_to_target'){")
  s=rep(s,"const target=Number(session.score_target||11);\n        if(!matches.some","const target=kotcRoundProfile(session,currentRound).target;\n        if(!matches.some")
  s=rep(s,"status:'proposed',proposal_revision:1,active_court_count:activeCourts,bench_count:benchPlaces,generated_by_command_id:commandId,engine_input_hash:","status:'proposed',proposal_revision:1,scoring_profile_json:JSON.stringify(kotcRoundProfile(session,currentRound)),active_court_count:activeCourts,bench_count:benchPlaces,generated_by_command_id:commandId,engine_input_hash:")
  # First, atomic start commit, then session/parent writes; no mode switch on a
  # round already started. Legacy confirm path below uses the same helper.
  a=s.index('      const [updatedRound,updatedSession]=await Promise.all([',s.index("    if (commandType === 'start_proposed_round') {") )
  b=s.index('      session=updatedSession;',a)
  s=s[:a]+"""      const updatedRound=await freezeKotcRoundStart({e:base44.asServiceRole.entities,session,round,expectedProposalRevision:Number(body.expectedProposalRevision),mode:body.scoringMode,commandId,patch:{status:'started',confirmed_at:startedAt,confirmed_by_user_id:user.id,started_at:startedAt}});
      const updatedSession=await base44.asServiceRole.entities.KotcSession.update(session.id,sessionUpdate);
      if(session.tournament_id)await base44.asServiceRole.entities.Tournament.update(session.tournament_id,{status:'In Progress'});
"""+s[b:]
  s=rep(s,'const updatedRound = await base44.asServiceRole.entities.KotcRound.update(round.id, roundUpdate);',"const updatedRound = target==='started'?await freezeKotcRoundStart({e:base44.asServiceRole.entities,session,round,expectedProposalRevision:Number(body.expectedProposalRevision??round.proposal_revision??1),mode:body.scoringMode,commandId,patch:roundUpdate}):await base44.asServiceRole.entities.KotcRound.update(round.id, roundUpdate);")
  s=s.replace("reason:'Host returned unscored round to setup'","reason:'Host returned unscored round to setup; prior selected format remains editable until restart'")
  s=rep(s,"{status:'proposed',started_at:null,confirmed_at:null,confirmed_by_user_id:null}","{status:'proposed',started_at:null,confirmed_at:null,confirmed_by_user_id:null,scoring_start_command_id:null}")
  s=s.replace("{status:'proposed',started_at:undefined,confirmed_at:undefined,confirmed_by_user_id:undefined}","{status:'proposed',started_at:null,confirmed_at:null,confirmed_by_user_id:null,scoring_start_command_id:null}")
  s=rep(s,"return Response.json({ error:error?.message || 'Unexpected KOTC command error' }, { status:500 });","return Response.json({ error:error?.message || 'Unexpected KOTC command error' }, { status:error?.known?error.status:500 });")
 elif name=='saveKotcScore':
  s=rep(s,"{status:isRateLimit(error)?503:500}","{status:(error as any)?.known?(error as any).status:isRateLimit(error)?503:500}")
 elif name=='kotcPlayerScore':
  s=rep(s,"{status:500});}});","{status:(error as any)?.known?(error as any).status:500});}});")
 elif name=='kotcScorer':
  s=rep(s,"{status:500});}});","{status:(error as any)?.known?(error as any).status:500});}});")
 save(name+'.ts.txt',s)
# Primary live round start path. Start profiles and status written together
# with the existing proposal revision + the prior profile exact CAS.
s=imp(read('startKotcRound.ts.txt'),['freezeKotcRoundStart','kotcRoundProfile'])
s=rep(s," if(round.status==='started'){"," if(round.status==='started'){\n   if(String(session.current_round_id||'')!==String(round.id)&&Number(session.current_round_number)>Number(round.round_number))return Response.json({error:'That round is no longer current.',runtimeVersion:RUNTIME_VERSION},{status:409});")
s=rep(s," if(round.status!=='proposed')"," if(round.id!==session.current_round_id||Number(round.round_number)!==Number(session.current_round_number))return Response.json({error:'Only the current proposed round can start.',runtimeVersion:RUNTIME_VERSION},{status:409});\n if(round.status!=='proposed')")
s=rep(s,"round=await retry('round start save',()=>base44.asServiceRole.entities.KotcRound.update(round.id,{status:'started',confirmed_at:now,confirmed_by_user_id:user.id,started_at:now}));","round=await freezeKotcRoundStart({e:base44.asServiceRole.entities,session,round,expectedProposalRevision:Number(body.expectedProposalRevision),mode:body.scoringMode,commandId,patch:{status:'started',confirmed_at:now,confirmed_by_user_id:user.id,started_at:now}});")
s=rep(s,"{status:isRateLimit(error)?503:500}","{status:(error as any)?.known?(error as any).status:isRateLimit(error)?503:500}")
save('startKotcRound.ts.txt',s)
# Next round engine: use effective previous scoring. Preserve sporting movement.
s=imp(read('prepareKotcNextRound.ts.txt'),['kotcRoundProfile'])
s=rep(s,"if(session.scoring_mode==='first_court_to_target'){","if(kotcRoundProfile(session,currentRound).mode==='first_court_to_target'){")
s=rep(s,'Number(session.score_target||11)','kotcRoundProfile(session,currentRound).target',2)
s=rep(s,"if(!['timed','first_court_to_target'].includes(session.scoring_mode))","if(!['timed','first_court_to_target'].includes(kotcRoundProfile(session,currentRound).mode))")
s=rep(s,"status:'proposed',proposal_revision:1,active_court_count:maxCourts","status:'proposed',proposal_revision:1,scoring_profile_json:JSON.stringify({version:1,mode:'timed',target:null,winByTwo:false,cap:null}),active_court_count:maxCourts")
s=rep(s,"status:'proposed',proposal_revision:1,active_court_count:activeCourts","status:'proposed',proposal_revision:1,scoring_profile_json:JSON.stringify(kotcRoundProfile(session,currentRound)),active_court_count:activeCourts")
s=rep(s,"})()||8)","})()||session.play_minutes||8)")
s=rep(s,"{status:isRateLimit(error)?503:500}","{status:(error as any)?.known?(error as any).status:isRateLimit(error)?503:500}")
save('prepareKotcNextRound.ts.txt',s)
# Timer only for current started timed round. Stale/untimed timer writes blocked.
s=imp(read('kotcTimer.ts.txt'),['kotcRoundProfile'])
s=rep(s," const duration=Math.max(1,Number(session.play_minutes||8))*60;"," const profile=kotcRoundProfile(session,round);\n if(profile.mode!=='timed'||String(session.current_round_id)!==roundId||round.status!=='started')return Response.json({success:false,error:'Only the current timed round has a running timer.'},{status:409});\n const duration=Math.max(1,Number(session.play_minutes||8))*60;")
s=rep(s,"{status:500});}});","{status:e?.known?e.status:500});}});")
save('kotcTimer.ts.txt',s)
# Data rule snapshot fields additive only; no synced schema file changed.
schema=json.loads(read('KotcRound.jsonc.txt'))
schema['properties']['scoring_profile_json']={'type':'string','description':'Exact versioned scoring profile for this round. Frozen with start CAS; absent legacy sessions retain original session rules.'}
schema['properties']['scoring_start_command_id']={'type':'string','description':'Start command which committed the round scoring profile; used for exact lost acknowledgement recovery.'}
save('KotcRound.jsonc.txt',json.dumps(schema,indent=2)+'\n')
# Public current-mode and each historical result projection. The public route
# returns only scoring rule fields, not private profile metadata or host access.
s=imp(read('kotcResultsShare.ts.txt'),['publicKotcRoundScoring'])
s=rep(s,'scoring_mode:session.scoring_mode,score_target:session.score_target,win_by_two:session.win_by_two','...publicKotcRoundScoring(session,currentRound)')
s=rep(s,"({id:m.id,round_number:m.round_number,court:m.ladder_court_rank,status:m.status,","({id:m.id,round_id:m.round_id,...publicKotcRoundScoring(session,(rounds||[]).find((r:any)=>r.id===m.round_id)),round_number:m.round_number,court:m.ladder_court_rank,status:m.status,",2)
s=rep(s,"   const editableMatches=(matches||[])","   const managementRounds=await retry('management scoring rounds',()=>base44.asServiceRole.entities.KotcRound.filter({session_id:session.id}));\n   const editableMatches=(matches||[])")
s=rep(s,"({id:m.id,round_id:m.round_id,round_number:m.round_number,court:m.ladder_court_rank,team_a_participant_ids:","({id:m.id,round_id:m.round_id,...publicKotcRoundScoring(session,(managementRounds||[]).find((r:any)=>r.id===m.round_id)),round_number:m.round_number,court:m.ladder_court_rank,team_a_participant_ids:")
save('kotcResultsShare.ts.txt',s)
s=imp(read('saveKotcPresetFinish.ts.txt'),['kotcRoundProfile'])
s=rep(s," if(!['timed','first_court_to_target'].includes(session.scoring_mode))"," const currentRound=(await base44.asServiceRole.entities.KotcRound.filter({id:session.current_round_id,session_id:session.id}))?.[0];\n if(!currentRound||!['timed','first_court_to_target'].includes(kotcRoundProfile(session,currentRound).mode))")
save('saveKotcPresetFinish.ts.txt',s)

# Host frontend code keeps initial session default separate from effective current
# mode and historical card correction rules; user sees selector every proposed
# normal round, and formats are locked when Start is committed.
s="import {kotcRoundScoringSession} from '@/lib/kotcRoundScoring.mjs';\n"+read('KotcV2SessionView.jsx.txt')
s=rep(s,"{Number(round.round_number)===1&&<div className=\"grid grid-cols-2 gap-2\" data-testid=\"kotc-prestart-scoring-mode\">","{!round.preset_finish_index&&['timed','first_court_to_target'].includes(scoringMode)&&<div className=\"grid grid-cols-2 gap-2\" data-testid=\"kotc-prestart-scoring-mode\">")
s=rep(s,"{Number(round.round_number)===1&&onSaveScoringMode&&","{!round.preset_finish_index&&['timed','first_court_to_target'].includes(scoringMode)&&onSaveScoringMode&&")
s=rep(s,"disabled={saving||prestartMode===scoringMode} onClick={()=>onSaveScoringMode(prestartMode)}","disabled={saving||dirty||prestartMode===scoringMode} onClick={()=>onSaveScoringMode(prestartMode)}")
s=rep(s,'Confirm the round time and hall sound before players begin.','Choose the scoring format for this round. Start locks it; save court layout first if you want to save the format separately.')
s=rep(s,"const session=state?.session||null;const participants=state?.participants||[];const rounds=state?.rounds||[];","const baseSession=state?.session||null;const participants=state?.participants||[];const rounds=state?.rounds||[];const activeScoringRound=rounds.find(r=>r.id===baseSession?.current_round_id);const session=baseSession&&activeScoringRound?kotcRoundScoringSession(baseSession,activeScoringRound):baseSession;")
a=s.index("  const saveScoringMode=async(mode)=>")
b=s.index("  const startRound=async",a)
s=s[:a]+"""  const saveScoringMode=async(mode)=>{if(commanding||startingRound||mode===session.scoring_mode||currentRound?.status!=='proposed')return;try{setStartingRound(true);const res=await base44.functions.invoke('kotcCommand',{sessionId:session.id,roundId:currentRound.id,expectedProposalRevision:Number(currentRound.proposal_revision||1),commandId:commandId('save-prestart-scoring-mode'),commandType:'update_prestart_scoring_mode',expectedSessionRevision:Number(session.revision||0),scoringMode:mode});if(!res.data?.success||!res.data.round)throw new Error(res.data?.error||'Could not save this round’s scoring format.');queryClient?.setQueryData(['kotc-v2-state',stateKey],old=>old?{...old,session:res.data.session||old.session,rounds:(old.rounds||[]).map(r=>r.id===currentRound.id?res.data.round:r)}:old);toast.success('Round scoring format saved');await refetch();}catch(e){toast.error(errMsg(e));}finally{setStartingRound(false);}};
"""+s[b:]
a=s.index("    if(Number(currentRound.round_number)===1&&desiredScoringMode!==session.scoring_mode)")
b=s.index("    if(desiredScoringMode==='timed'",a)
s=s[:a]+s[b:]
s=rep(s,"expectedProposalRevision:Number(currentRound.proposal_revision||1),slotParticipantIds:draft});if(!res.data?.success)throw new Error(res.data?.error||'Round did not start.')","expectedProposalRevision:Number(currentRound.proposal_revision||1),slotParticipantIds:draft,...(['timed','first_court_to_target'].includes(desiredScoringMode)?{scoringMode:desiredScoringMode}:{})});if(!res.data?.success)throw new Error(res.data?.error||'Round did not start.')")
# Only ScoreCards' own match round decides history correction validation.
# The JSX contains three ScoreCard call sites, each with match={m}.
s,n=re.subn(r'(<ScoreCard[^>]*?match=\{m\}[^>]*?)session=\{session\}',r'\1session={kotcRoundScoringSession(baseSession,rounds.find(r=>r.id===m.round_id))}',s)
if n!=3:raise RuntimeError('Expected three ScoreCard call sites, '+str(n))
save('KotcV2SessionView.jsx.txt',s)
s=read('PublicKotcResults.jsx.txt')
s=rep(s,"['timed','first_court_to_target'].includes(data?.session?.scoring_mode)&&Number(editA)===Number(editB)","['timed','first_court_to_target'].includes(m.scoring_mode??data?.session?.scoring_mode)&&Number(editA)===Number(editB)")
s=rep(s,"['timed','first_court_to_target'].includes(data.session.scoring_mode)&&editA!==''","['timed','first_court_to_target'].includes(m.scoring_mode??data.session.scoring_mode)&&editA!==''")
save('PublicKotcResults.jsx.txt',s)
# Follow-up findings from the role/round rehearsal: do not surface a previous
# round's remaining clock after switching to an untimed format (or before start).
for n in ['kotcCommand','kotcPlayerScore','kotcScorer','saveKotcScore']:
 s=(d/'candidate'/f'{n}.ts.txt').read_text()
 s=s.replace("if (Math.max(a,b)>target) return", "if (a===target&&b===target) return {error:'Both teams cannot reach the first-to-11 target.'};\n    if (Math.max(a,b)>target) return")
 if n=='kotcCommand':
  s=rep(s,"      const correctionClaim=body.forCorrection===true;","      const correctionClaim=body.forCorrection===true;\n      await readKotcScoringRound(base44.asServiceRole.entities,session,match,{allowCompleted:correctionClaim});")
  s=rep(s,"      await readKotcScoringRound(base44.asServiceRole.entities,session,match,{allowCompleted:false});\n      const a = int0", "      const scoringRound=await readKotcScoringRound(base44.asServiceRole.entities,session,match,{allowCompleted:false});\n      const a = int0")
  s=rep(s,"      const updated = await base44.asServiceRole.entities.KotcMatch.update(match.id, { team_a_score:a, team_b_score:b, status:match.status", "      const profile=kotcRoundProfile(session,scoringRound);\n      if(profile.mode==='first_court_to_target'&&(Math.max(a,b)>profile.target||(a===profile.target&&b===profile.target)))return Response.json({error:'Invalid first-to-11 draft score.'},{status:400});\n      const updated = await base44.asServiceRole.entities.KotcMatch.update(match.id, { team_a_score:a, team_b_score:b, status:match.status")
 if n=='kotcScorer':
  s=s.replace("timer:timerState(session)", "timer:round?.status==='started'&&publicKotcRoundScoring(session,round).scoring_mode==='timed'&&timerState(session).roundId===round.id?timerState(session):{}")
 save(f'{n}.ts.txt',s)
s=(d/'candidate'/'kotcResultsShare.ts.txt').read_text()
s=rep(s,"if(timer.running&&timer.deadlineAt)timer.remainingSeconds", "if(!currentRound||currentRound.status!=='started'||publicKotcRoundScoring(session,currentRound).scoring_mode!=='timed'||timer.roundId!==currentRound.id)timer={firstCourtCalledRoundId:timer.firstCourtCalledRoundId===currentRound?.id?timer.firstCourtCalledRoundId:null};if(timer.running&&timer.deadlineAt)timer.remainingSeconds")
save('kotcResultsShare.ts.txt',s)
# Make rules clear for the participants too; no score-entry controls before START.
s=(d/'candidate'/'PublicKotcResults.jsx.txt').read_text()
s=rep(s,"{data.session.scoring_mode==='timed'&&!finished&&<Badge>{fmt(remaining)}</Badge>}", "{!finished&&<Badge data-testid=\"kotc-current-scoring-label\">{data.session.scoring_mode==='timed'?'Timed':data.session.scoring_mode==='first_court_to_target'?'First to 11 · All Stop':'First to '+(data.session.score_target||11)}</Badge>}{data.session.scoring_mode==='timed'&&!finished&&data.current_round?.status==='started'&&<Badge>{fmt(remaining)}</Badge>}")
s=rep(s,"data.player_link?.scoring_access==='open_players'&&activeTab==='scores'&&!finished?", "data.player_link?.scoring_access==='open_players'&&activeTab==='scores'&&!finished&&data.current_round?.status==='started'?")
s=rep(s,"data.player_link?.scoring_access==='verified_players'&&activeTab==='scores'&&!finished?", "data.player_link?.scoring_access==='verified_players'&&activeTab==='scores'&&!finished&&data.current_round?.status==='started'?")
save('PublicKotcResults.jsx.txt',s)
s=(d/'candidate'/'PublicKotcResults.jsx.txt').read_text()
s=rep(s,"'Scores are read-only for this session.'", "data.player_link?.scoring_access==='open_players'?(data.current_round?.status==='started'?'Use the score-entry cards above to save your court result.':'Wait for the host to start this round.'):'Scores are read-only for this session.'")
save('PublicKotcResults.jsx.txt',s)
s=(d/'candidate'/'startKotcRound.ts.txt').read_text()
s=rep(s," if(round.status==='started'){", " if(round.status==='started'){\n   if(body.scoringMode&&kotcRoundProfile(session,round).mode!==body.scoringMode)return Response.json({error:'Round has already started with a different scoring format. Refresh to see the locked format.',runtimeVersion:RUNTIME_VERSION},{status:409});")
save('startKotcRound.ts.txt',s)
s=(d/'candidate'/'kotcCommand.ts.txt').read_text()
s=rep(s,"if(round.status==='started'&&String(session.current_round_id||'')===String(round.id))return Response.json({success:true,alreadyStarted:true,session,round});", "if(round.status==='started'&&String(session.current_round_id||'')===String(round.id)){if(body.scoringMode&&kotcRoundProfile(session,round).mode!==body.scoringMode)return Response.json({error:'Round has already started with a different scoring format.'},{status:409});return Response.json({success:true,alreadyStarted:true,session,round});}")
# An unscored round explicitly returned to setup requires a fresh revision.
s=s.replace("scoring_start_command_id:null}", "scoring_start_command_id:null,proposal_revision:Number(round.proposal_revision||1)+1}")
# A claimed score is in progress even if no numbers have been entered yet.
s=s.replace("m.team_b_score!=null||m.autosaved_at);","m.team_b_score!=null||m.autosaved_at||(m.scoring_lock_owner&&Date.parse(m.scoring_lock_expires_at||'')>Date.now()));")
save('kotcCommand.ts.txt',s)
# Roster/court-count edge found during mixed-mode rehearsal: the older next-round
# validator demanded a court which no longer existed after two departures.
# Keep the existing movement/fairness engine and strict earned-court invariant
# for unchanged court count. For a resized ladder, validate exact eligibility,
# court capacity and uniqueness instead of impossible old court numbers.
s=(d/'candidate'/'prepareKotcNextRound.ts.txt').read_text()
s=rep(s,"outgoing=sporting.filter((s:any)=>selectedSet.has(s.participant_id))","outgoing=sporting.filter((s:any)=>selectedSet.has(s.participant_id)||!eligible.some((p:any)=>String(p.id)===String(s.participant_id)))")
s=rep(s," const finalCourtByPlayer:any={};"," const eligibleIds=new Set(eligible.map((p:any)=>String(p.id)));\n if(finalSlots.length!==activeCourts*4||new Set(finalSlots.map((x:any)=>String(x.participant_id))).size!==finalSlots.length||finalSlots.some((x:any)=>!eligibleIds.has(String(x.participant_id))||selectedSet.has(String(x.participant_id)))||Array.from({length:activeCourts},(_,i)=>i+1).some(rank=>finalSlots.filter((x:any)=>Number(x.ladder_court_rank)===rank).length!==4))return Response.json({error:'Court transition roster invariant failed.'},{status:409});\n const finalCourtByPlayer:any={};")
s=rep(s," for(const c of courts){const rank=Number(c.courtRank),side=results[rank]", " if(activeCourts===currentActive)for(const c of courts){const rank=Number(c.courtRank),side=results[rank]")
s=rep(s,"if(selectedSet.has(id))continue;const expected=", "if(selectedSet.has(id)||!eligibleIds.has(String(id)))continue;const expected=",2)
save('prepareKotcNextRound.ts.txt',s)
s=(d/'candidate'/'kotcCommand.ts.txt').read_text()
s=rep(s,"outgoing=sportingSlots.filter((s:any)=>selectedSet.has(s.participant_id))","outgoing=sportingSlots.filter((s:any)=>selectedSet.has(s.participant_id)||!projected.some((p:any)=>String(p.id)===String(s.participant_id)))")
save('kotcCommand.ts.txt',s)
# The layout safety pass adds a digest-bound pending intent and exact child
# CAS, plus primary/legacy proposal guard adapters and the recovery screen.
# These overlays are the exact reviewed sources for this immutable original
# checkpoint; do not rebase them onto a different live version silently.
for overlay in sorted((d/'layout-overlays').glob('*.txt')):
 save(overlay.name,overlay.read_text())
