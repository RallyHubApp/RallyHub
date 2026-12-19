// Access uses verified master Person ids, not a name, client role or forwarded invitation.
const scoped = (subject, scope) => subject?.tenantId === scope?.tenantId &&
  subject?.clubId === scope?.clubId && subject?.rehearsalId === scope?.rehearsalId;

export function eligibleSessionPersonIds(session, groups) {
  if (!Array.isArray(groups) || !session?.invitationGroupId || !session?.tenantId ||
      !session?.clubId || !session?.rehearsalId) return [];
  const matches = groups.filter(group => group?.id === session.invitationGroupId && scoped(group, session));
  if (matches.length !== 1 || matches[0].active !== true || !Array.isArray(matches[0].personIds)) return [];
  const oneOff=Array.isArray(session.oneOffPersonIds)?session.oneOffPersonIds:[];
  const verified=Array.isArray(session.verifiedMasterPersonIds)?new Set(session.verifiedMasterPersonIds):null;
  return [...new Set([...matches[0].personIds,...oneOff].filter(id=>typeof id==='string'&&id.length>0&&(!verified||verified.has(id))))];
}

export function projectSessionAudience(session, groups) {
  return {...session, eligiblePersonIds:eligibleSessionPersonIds(session,groups)};
}

const existingBookingStatuses = new Set(['confirmed','payment_due','payment_review']);

export function hasExistingBooking(session, personId) {
  return typeof personId === 'string' && Object.hasOwn(session?.rows ?? {}, personId) &&
    existingBookingStatuses.has(session.rows[personId]?.status);
}
