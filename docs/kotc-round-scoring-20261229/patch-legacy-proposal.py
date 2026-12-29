from pathlib import Path
p=Path(__file__).parent/'candidate/kotcCommand.ts.txt'
s=p.read_text()
def rep(a,b,n=1):
 global s
 if s.count(a)!=n:raise RuntimeError('source drift '+str(s.count(a))+' '+a[:120])
 s=s.replace(a,b)
rep('freezeKotcRoundStart,saveKotcProposedLayout','freezeKotcRoundStart,saveKotcProposedLayout,beginKotcProposalMutation,finishKotcProposalMutation,confirmKotcProposal')
rep('    let result:any = null;','    let result:any = null;\n    let proposalMutation:any=null;\n    const beginProposal=async(round:any)=>beginKotcProposalMutation({e:base44.asServiceRole.entities,session,round,kind:commandType,commandId,actorId:user.id});')
rep("      const joinedAtRound=Number(session.current_round_number||1)+(currentRound?.status==='started'?1:0);","      proposalMutation=await beginProposal(currentRound);\n      const joinedAtRound=Number(session.current_round_number||1)+(currentRound?.status==='started'?1:0);")
rep('      let automaticSubstitution:any=null;','      proposalMutation=await beginProposal(round);\n      let automaticSubstitution:any=null;')
rep('      const replacement=original.map((id:string)=>id===outgoingId?incomingId:id);','      const replacement=original.map((id:string)=>id===outgoingId?incomingId:id);\n      proposalMutation=await beginProposal(round);')
rep('      const applied:any[]=[];\n      for(const change of changes){','      proposalMutation=await beginProposal(round);\n      const applied:any[]=[];\n      for(const change of changes){')
rep("      const restored=await base44.asServiceRole.entities.KotcSessionParticipant.update(participant.id,","      const restoreRound=(await base44.asServiceRole.entities.KotcRound.filter({id:session.current_round_id,session_id:session.id}))?.[0];\n      proposalMutation=await beginProposal(restoreRound);\n      const restored=await base44.asServiceRole.entities.KotcSessionParticipant.update(participant.id,")
rep("      const hostLocks=(existing||[]).filter((p:any)=>p.pair_source==='host_selected');","      const hostLocks=(existing||[]).filter((p:any)=>p.pair_source==='host_selected');\n      const pairRound=(await base44.asServiceRole.entities.KotcRound.filter({id:session.current_round_id,session_id:session.id}))?.[0];\n      proposalMutation=await beginProposal(pairRound);")
rep(":await base44.asServiceRole.entities.KotcRound.update(round.id, roundUpdate);",":await confirmKotcProposal({e:base44.asServiceRole.entities,session,round,patch:roundUpdate});")
rep("    try{await base44.asServiceRole.entities.KotcCommandLog.update(commandLog.id,{status:'applied'","    if(proposalMutation){const released=await finishKotcProposalMutation({e:base44.asServiceRole.entities,session,claim:proposalMutation});if(result&&released)result.round=released;}\n    try{await base44.asServiceRole.entities.KotcCommandLog.update(commandLog.id,{status:'applied'")
p.write_text(s)
