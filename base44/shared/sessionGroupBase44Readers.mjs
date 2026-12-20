import {confirmedSpondInviteList} from './sessionGroupSpondSource.mjs';
import {confirmedSpondExportSnapshot} from './sessionGroupRosterExportPlan.mjs';

/**
 * Read port for previewSessionGroupMatches. Install only in a server-side Yellow
 * entrypoint after resolving the actor and known source configuration there.
 * getBindings must not use a client-supplied venue, group ID mapping or season.
 * Spond reads use an existing server-authorised transport, passed as a callback.
 * An official export can be read only from a server-controlled private input
 * associated with the exact approved occurrence and independently captured counts.
 * No caller-supplied path, group, counts or source format may choose this route.
 */
export function createSessionGroupPreviewReaders({entities,getBindings,fetchDetail,fetchExport}) {
 const filters=({tenantId,clubId})=>({tenant_id:tenantId,club_id:clubId});
 return {
  async draftGroup(scope,id){
   const rows=await entities.SessionInvitationGroup.filter({id,...filters(scope),active:false},'-created_date',2);
   return Array.isArray(rows)&&rows.length===1 ? rows[0] : null;
  },
  sourceBindings:(scope,groupId)=>getBindings(scope,groupId),
  async confirmedInviteList(scope,binding){
   if(binding.sourceFormat==='spond_participant_export'){
    if(typeof fetchExport!=='function')throw Object.assign(Error('Verified participant export is unavailable.'),{code:'SOURCE'});
    const snapshot=await fetchExport(scope,binding);
    // Validate without replacing the original official status labels: the
    // preview revalidates the same independent totals before matching.
    confirmedSpondExportSnapshot(snapshot,binding);
    return snapshot;
   }
   if(binding.sourceFormat&&binding.sourceFormat!=='spond_api')throw Object.assign(Error('Unknown source format.'),{code:'SOURCE'});
   return confirmedSpondInviteList(await fetchDetail(scope,binding.spondEventId),binding);
  },
  memberships:(scope,opts)=>entities.ClubMembership.filter({...filters(scope),membership_season:scope.season},opts),
  people:(scope,opts)=>entities.Person.filter({tenant_id:scope.tenantId},opts),
  // Old links may not resolve in the current season; leave them for review.
  identityLinks:(scope,opts)=>entities.SpondIdentity.filter({...filters(scope),match_status:'matched'},opts),
 };
}
