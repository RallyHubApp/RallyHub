import {planSessionGroupRoster} from './sessionGroupRosterPlan.mjs';
import {confirmedSpondExportSnapshot,planSessionGroupExportRoster} from './sessionGroupRosterExportPlan.mjs';

const validId=v=>typeof v==='string' && /^[a-zA-Z0-9_-]{1,160}$/.test(v);
const inScope=(row,{tenantId,clubId})=>row?.tenant_id===tenantId && row?.club_id===clubId;
const fail=(code,message)=>Object.assign(new Error(message),{code});

async function entireScopedRead(read,scope,belongs) {
  const size=100, limit=25, complete=[], seen=new Set();
  const cursors=new Set();
  let cursor;
  for(let page=0;page<limit;page++){
    const result=await read(scope,{limit:size,sort:'-created_date',...(cursor?{cursor}:{})});
    const rows=result?.items;
    if(!Array.isArray(rows) || rows.length>size || typeof result.has_more!=='boolean') throw fail('INCOMPLETE','The master list could not be verified.');
    for(const row of rows) {
      if(!belongs(row,scope) || !validId(row?.id) || seen.has(row.id)) throw fail('INCOMPLETE','The master list could not be verified.');
      seen.add(row.id);
      complete.push(row);
    }
    if(!result.has_more)return complete;
    cursor=result.next_cursor;
    if(typeof cursor!=='string' || !cursor || cursors.has(cursor) || !rows.length) throw fail('INCOMPLETE','The master list could not be verified.');
    cursors.add(cursor);
  }
  throw fail('INCOMPLETE','The master list could not be verified.');
}

/**
 * Yellow dry-run server orchestration. Read-only ports must use the same
 * authenticated app/season context. Actor is created by the server, not a JSON body.
 * Resolve scope and approved occurrence IDs before fetching invitations.
 */
export async function previewSessionGroupMatches({actor, selectors, readers}) {
  if(actor?.authenticated!==true || actor?.superAdmin!==true || actor?.mode!=='yellow' ||
    !validId(actor?.tenantId) || !validId(actor?.clubId) || !validId(actor?.season)) {
    throw fail('FORBIDDEN','This preview is only available to Super Admin in Yellow.');
  }
  const scope={tenantId:actor.tenantId,clubId:actor.clubId,season:actor.season};
  const {groupId, occurrenceIds}=selectors??{};
  if(!validId(groupId) || !Array.isArray(occurrenceIds) || occurrenceIds.length<1 ||
    occurrenceIds.length>2 || occurrenceIds.some(v=>!validId(v)) ||
    new Set(occurrenceIds).size!==occurrenceIds.length) throw fail('INPUT','Choose a draft group and one or two distinct source sessions.');
  const group=await readers.draftGroup(scope,groupId);
  if(!inScope(group,scope) || group.id!==groupId || group.active!==false) throw fail('NOT_FOUND','Draft group is unavailable.');
  const approved=await readers.sourceBindings(scope,group.id);
  if(!Array.isArray(approved))throw fail('SOURCE','The source sessions have not been verified for this group.');
  // The reader supplies the approved comparison batch for this draft. A caller
  // may reorder it, but must not silently omit one half of a shared group.
  const bindings=approved.filter(o=>inScope(o,scope) && o.group_id===group.id);
  if(bindings.length!==occurrenceIds.length ||
    bindings.some(o=>!validId(o.occurrenceId) || !validId(o.spondGroupId) || !validId(o.spondEventId)) ||
    new Set(bindings.map(o=>o.occurrenceId)).size!==bindings.length ||
    new Set(bindings.map(o=>JSON.stringify([o.spondGroupId,o.spondEventId]))).size!==bindings.length ||
    bindings.some(o=>!occurrenceIds.includes(o.occurrenceId))) {
    throw fail('SOURCE','Choose every verified source session for this draft group.');
  }
  const occurrences=[], exportSnapshots=[];
  for(const binding of bindings) {
    const snapshot=await readers.confirmedInviteList(scope,binding);
    if(snapshot?.distributionConfirmed!==true || snapshot.occurrenceId!==binding.occurrenceId ||
      snapshot.eventId!==binding.spondEventId || snapshot.groupId!==binding.spondGroupId ||
      !Array.isArray(snapshot.recipients) || snapshot.recipients.length>500) {
      throw fail('SOURCE','The complete invite list could not be verified.');
    }
    if(snapshot.sourceFormat==='spond_participant_export') {
      // A server-approved exact occurrence and independent status totals are
      // required; spreadsheets have no stable provider member IDs.
      confirmedSpondExportSnapshot(snapshot,binding);
      exportSnapshots.push({snapshot,binding});
    }
    occurrences.push({occurrenceId:snapshot.occurrenceId,groupId:snapshot.groupId,distributionConfirmed:true,recipients:snapshot.recipients});
  }
  if(exportSnapshots.length!==0&&exportSnapshots.length!==occurrences.length)throw fail('SOURCE','Use the same verified source format for every selected session.');
  // Budget passes sequentially; no per-recipient API calls, polling, writes or sends.
  const memberships=await entireScopedRead(readers.memberships,scope,inScope);
  const people=await entireScopedRead(readers.people,scope,(p,s)=>p.tenant_id===s.tenantId);
  const result=exportSnapshots.length
    ?planSessionGroupExportRoster({scope,snapshots:exportSnapshots,memberships,people})
    :planSessionGroupRoster({scope,occurrences,memberships,people,links:await entireScopedRead(readers.identityLinks,scope,inScope)});
  const reviewReasons={};
  for(const {reason} of result.review)reviewReasons[reason]=(reviewReasons[reason]??0)+1;
  return {draftGroupId:group.id,sourceCount:occurrences.length,
    invitations:occurrences.reduce((n,o)=>n+o.recipients.length,0),
    matchedPeople:result.personIds.length,needsReview:result.review.length,
    duplicateInvitations:result.duplicates,reviewReasons};
}
