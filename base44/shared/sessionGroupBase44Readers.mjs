import {confirmedSpondInviteList} from './sessionGroupSpondSource.mjs';

/**
 * Read port for previewSessionGroupMatches. Install only in a server-side Yellow
 * entrypoint after resolving the actor and known source configuration there.
 * getBindings must not use a client-supplied venue, group ID mapping or season.
 * Spond reads use an existing server-authorised transport, passed as a callback.
 */
export function createSessionGroupPreviewReaders({entities,getBindings,fetchDetail}) {
 const filters=({tenantId,clubId})=>({tenant_id:tenantId,club_id:clubId});
 return {
  async draftGroup(scope,id){
   const rows=await entities.SessionInvitationGroup.filter({id,...filters(scope),active:false},'-created_date',2);
   return Array.isArray(rows)&&rows.length===1 ? rows[0] : null;
  },
  sourceBindings:(scope,groupId)=>getBindings(scope,groupId),
  confirmedInviteList:async(scope,binding)=>confirmedSpondInviteList(await fetchDetail(scope,binding.spondEventId),binding),
  memberships:(scope,opts)=>entities.ClubMembership.filter({...filters(scope),membership_season:scope.season},opts),
  people:(scope,opts)=>entities.Person.filter({tenant_id:scope.tenantId},opts),
  // Old links may not resolve in the current season; leave them for review.
  identityLinks:(scope,opts)=>entities.SpondIdentity.filter({...filters(scope),match_status:'matched'},opts),
 };
}
