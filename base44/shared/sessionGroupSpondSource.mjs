// Adapt an exact Spond occurrence detail. A broad group roster or just attendees
// must never be treated as the event distribution. Unknown/partial payloads fail closed.
const id=v=>typeof v==='string' && /^[a-zA-Z0-9_-]{1,160}$/.test(v) ? v : '';
const text=(v,n)=>typeof v==='string' && v.length<=n ? v.trim() : '';

export function confirmedSpondInviteList(event,binding) {
  const expiry=Date.parse(binding?.startsAt);
  const eventTime=Date.parse(event?.startTimestamp ?? event?.startTime ?? '');
  const sourceGroup=id(event?.recipients?.group?.id ?? event?.groupId);
  if(!id(binding?.occurrenceId) || !id(binding?.spondEventId) || !id(binding?.spondGroupId) ||
    id(event?.id)!==binding.spondEventId || sourceGroup!==binding.spondGroupId ||
    !Number.isFinite(expiry) || expiry!==eventTime || event?.cancelled===true || event?.canceled===true ||
    event?.isCancelled===true || event?.isCanceled===true || event?.status==='cancelled')return null;

  // If the provider indicates pagination or truncation, don't certify the snapshot.
  const recipients=event?.recipients;
  if(event?.hasMore===true||event?.nextCursor||recipients?.hasMore===true||
    recipients?.nextCursor||event?.distributionComplete===false)return null;
  const ids=event?.invitedMemberIds;
  // This field must be present on the exact detail. RSVP lists and selectors may
  // refer to the current group, not the people invited to this occurrence.
  if(!Array.isArray(ids) || ids.length>500 || ids.some(v=>!id(v)))return null;
  const invited=new Set(ids);
  if(Number.isInteger(event?.invitedMemberCount) && event.invitedMemberCount!==invited.size)return null;
  const rows=Array.isArray(recipients?.members)?recipients.members:[];
  const profiles=new Map(), conflicts=new Set();
  for(const row of rows) {
    const memberId=id(row?.memberId??row?.uid??row?.id);
    if(!invited.has(memberId))continue;
    const profile={memberId,email:text(row?.profile?.email??row?.email,254),mobile:text(row?.profile?.phoneNumber??row?.profile?.mobile??row?.phoneNumber??row?.mobile,50)};
    if(profiles.has(memberId) && JSON.stringify(profiles.get(memberId))!==JSON.stringify(profile))conflicts.add(memberId);
    profiles.set(memberId,profile);
  }
  if(conflicts.size)return null;
  return {occurrenceId:binding.occurrenceId,eventId:binding.spondEventId,groupId:sourceGroup,distributionConfirmed:true,
    recipients:[...invited].map(memberId=>profiles.get(memberId)??{memberId})};
}
