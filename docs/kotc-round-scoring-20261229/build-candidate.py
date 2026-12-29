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
  a=s.index('      const [updatedRound,updatedSession]=await Promise.all([')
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
