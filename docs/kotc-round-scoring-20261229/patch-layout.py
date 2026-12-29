from pathlib import Path
import json
d=Path(__file__).parent
def read(n):return (d/'candidate'/n).read_text()
def save(n,s):(d/'candidate'/n).write_text(s)
def rep(s,a,b,n=1):
 if s.count(a)!=n:raise RuntimeError('source drift '+str(s.count(a))+' '+a[:120])
 return s.replace(a,b)
s=read('startKotcRound.ts.txt')
s=rep(s,'freezeKotcRoundStart,kotcRoundProfile','freezeKotcRoundStart,kotcRoundProfile,saveKotcProposedLayout')
a=s.index(' const changedIndexes:number[]=')
b=s.index(' const sessionUpdate:any=',a)
s=s[:a]+""" const now=nowIso();const firstSessionStart=!session.actual_first_round_start;
 const committed=await saveKotcProposedLayout({e:base44.asServiceRole.entities,session,round,expectedProposalRevision:Number(body.expectedProposalRevision),commandId,actorId:user.id,requested:body.slotParticipantIds||{},mode:body.scoringMode,kind:'start',now:Date.now(),finalPatch:{status:'started',confirmed_at:now,confirmed_by_user_id:user.id,started_at:now}});
 round=committed.round;const committedSlots=committed.slots,committedMatches=committed.matches;
"""+s[b:]
save('startKotcRound.ts.txt',s)
s=read('kotcCommand.ts.txt')
s=rep(s,'saveKotcRoundScoring,freezeKotcRoundStart','saveKotcRoundScoring,freezeKotcRoundStart,saveKotcProposedLayout')
a=s.index('      const changedCourts=new Set<number>();',s.index("if (commandType === 'start_proposed_round')"))
b=s.index('      const updatedSession=',a)
s=s[:a]+"""      const startedAt=nowIso();
      const sessionUpdate:any={status:session.status==='ready'?'in_progress':session.status,revision:currentRevision+1,last_command_id:commandId,current_round_number:round.round_number,current_round_id:round.id};if(!session.actual_first_round_start)sessionUpdate.actual_first_round_start=startedAt;
      const committed=await saveKotcProposedLayout({e:base44.asServiceRole.entities,session,round,expectedProposalRevision:Number(body.expectedProposalRevision),commandId,actorId:user.id,requested:body.slotParticipantIds||{},mode:body.scoringMode,kind:'start',now:Date.now(),finalPatch:{status:'started',confirmed_at:startedAt,confirmed_by_user_id:user.id,started_at:startedAt}});
      const updatedRound=committed.round,changedCourts=new Set(committed.changes.map((c:any)=>slots.find((x:any)=>x.id===c.slotId)?.ladder_court_rank));
"""+s[b:]
a=s.index('      const changed:any[]=[];',s.index("} else if (commandType === 'adjust_proposed_round')"))
b=s.index('      session=await base44.asServiceRole.entities.KotcSession.update(session.id',a)
s=s[:a]+"""      const committed=await saveKotcProposedLayout({e:base44.asServiceRole.entities,session,round,expectedProposalRevision:currentProposalRevision,commandId,actorId:user.id,requested:body.slotParticipantIds||{},kind:'adjust',now:Date.now(),finalPatch:{engine_output_hash:String(stableHash(JSON.stringify(slots.map((slot:any,i:number)=>({court:slot.ladder_court_rank,team:slot.team_side,slot:slot.slot_number,participant:nextIds[i]}))))) }});
      const updatedRound=committed.round,changed=committed.changes;
      if(committed.noChange)return Response.json({success:true,noChange:true,session,round:updatedRound});
"""+s[b:]
# Dead fallback start_proposed_round below the unconditional fast path must not
# retain an alternative layout writer
a=s.index("      if(commandType==='start_proposed_round'&&body.slotParticipantIds){",s.index("} else if (commandType === 'confirm_round'"))
b=s.index("      const target = ",a)
s=s[:a]+s[b:]
save('kotcCommand.ts.txt',s)
schema=json.loads(read('KotcRound.jsonc.txt'))
schema['properties']['setup_write_json']={'type':'string','description':'Private exact reviewed pending setup intent. No other scoring/start/layout changes while held; replay exact child CAS only.'}
save('KotcRound.jsonc.txt',json.dumps(schema,indent=2)+'\n')
