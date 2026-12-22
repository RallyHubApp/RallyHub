// Server-only contract: trusted handoff from exact occurrence; caller commits conditionally
// against BOTH current source and target revisions, then adapts rows to each format.
const formats=new Set(['kotc','interclub','tournival']);
const sides=new Set(['pool','club_a','club_b']);
const token=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(x);
const blocked=status=>({status});
export function planSessionCompetitionRoster({scope,handoff,draft,sourceRevision,targetRevision,apply=false,confirmRemoval=false}){
 if(scope?.mode!=='yellow'||!formats.has(handoff?.format)||!draft||draft.format!==handoff.format||
    ![scope.tenantId,scope.clubId,scope.rehearsalId].every(token)||
    ['tenantId','clubId','rehearsalId'].some(k=>draft[k]!==scope[k]||handoff[k]!==scope[k])||
    draft.id!==handoff.targetId||!token(handoff.occurrenceId)||!Array.isArray(handoff.playerIds)||
    !handoff.playerIds.every(token)||new Set(handoff.playerIds).size!==handoff.playerIds.length||
    !['confirmed','checked_in'].includes(handoff.selection)||
    (handoff.format==='interclub'&&!sides.has(handoff.side)))return blocked('not_available');
 if(!(draft.status==='Draft'||(handoff.format==='interclub'&&draft.status==='draft'))||draft.drawStarted!==false||draft.playStarted!==false||
    !Array.isArray(draft.roster)||!Array.isArray(draft.fixtures)||draft.fixtures.length!==0)return blocked('locked');
 if(!Number.isSafeInteger(handoff.revision)||handoff.revision!==sourceRevision||
    !Number.isSafeInteger(draft.revision)||draft.revision!==targetRevision)return blocked('conflict');
 if(handoff.playerIds.length===0)return blocked('not_enough_players');
 const rows=draft.roster;
 if(rows.some(r=>!token(r?.playerId))||new Set(rows.map(r=>r.playerId)).size!==rows.length)return blocked('needs_review');
 const requested=new Set(handoff.playerIds),existing=new Set(rows.map(r=>r.playerId));
 const sourceKey=JSON.stringify([handoff.occurrenceId,handoff.format,handoff.side??null]);
 const previous=rows.filter(r=>r.nativeRosterSource===sourceKey);
 if(handoff.format==='interclub'&&handoff.side!=='pool'&&rows.some(r=>requested.has(r.playerId)&&r.side!==handoff.side))
   return blocked('side_conflict');
 const additions=handoff.playerIds.filter(id=>!existing.has(id));
 const removalCandidates=previous.filter(r=>!requested.has(r.playerId));
 // Strongly protect manually seeded/moved players even if manualEdited marker is absent.
 const isEdited=r=>r.manuallyEdited===true||r.seed!=null||
   (handoff.format==='interclub'&&r.side!==handoff.side);
 const removed=removalCandidates.filter(r=>!isEdited(r));
 const retainedManual=removalCandidates.filter(isEdited);
 const summary={added:additions.length,alreadyPresent:handoff.playerIds.length-additions.length,
   proposedRemoval:removed.length,retainedManual:retainedManual.length};
 if(!apply)return {status:'ready',summary};
 if(removed.length&&!confirmRemoval)return {status:'confirm_removals',summary};
 if(!additions.length&&!removed.length)return {status:'unchanged',summary};
 const remove=new Set(removed.map(r=>r.playerId));
 const roster=rows.filter(r=>!remove.has(r.playerId));
 for(const playerId of additions)roster.push({playerId,nativeRosterSource:sourceKey,
   ...(handoff.format==='interclub'?{side:handoff.side}:{})});
 return {status:'applied',summary,next:{...draft,roster,revision:draft.revision+1}};
}
