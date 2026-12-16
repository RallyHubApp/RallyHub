// Journey 4 draft planning only. No account grants, group mutations or notifications.
const id = value => typeof value === 'string' ? value.trim() : '';
const email = value => id(value).toLowerCase();
const phone = value => {
  const digits = id(value).replace(/[\s()+-]/g, '');
  return /^08[35679]\d{7}$/.test(digits) ? '353'+digits.slice(1)
    : /^003538[35679]\d{7}$/.test(digits) ? digits.slice(2)
    : /^3538[35679]\d{7}$/.test(digits) ? digits : '';
};
const scoped = (row, scope) => row?.tenant_id === scope.tenantId && row?.club_id === scope.clubId;
const active = row => row?.relationship_type === 'member' &&
  row?.membership_status === 'paid_active' && row?.include_in_rallyhub !== false;
const add = (map, key, value) => {
  if(!key || !value) return;
  if(!map.has(key)) map.set(key,new Set());
  map.get(key).add(value);
};
const get = (map, key) => map.get(key) ?? new Set();

/**
 * Invitees must come from the authoritative distribution of each chosen occurrence.
 * Only manually confirmed Spond links or two independent, unique primary contact
 * matches are accepted. Legacy links can have originated from name-only matches.
 * Results are draft person IDs, never access grants, and contain no contact data.
 */
export function planSessionGroupRoster({scope, occurrences, memberships, people, links}) {
  if(!id(scope?.tenantId) || !id(scope?.clubId) || !id(scope?.season)) throw Error('A club and season are required.');
  if(!Array.isArray(occurrences) || !occurrences.length || occurrences.some(o=>
    !id(o?.groupId) || !id(o?.occurrenceId) || o.distributionConfirmed!==true || !Array.isArray(o.recipients)
  )) throw Error('Use confirmed occurrence invite lists.');
  const clubMemberships=memberships.filter(m=>scoped(m,scope));
  const memberById=new Map(clubMemberships.map(m=>[m.id,m]));
  const current=new Map();
  for(const m of clubMemberships) if(m.membership_season===scope.season && active(m)) add(current,m.person_id,m.id);
  const emails=new Map(), phones=new Map(), verifiedLinks=new Map(), allLinks=new Map(), persons=new Set();
  for(const p of people) if(p.tenant_id===scope.tenantId && id(p.id)) {
    persons.add(p.id);
    add(emails,email(p.primary_email),p.id);
    add(phones,phone(p.mobile),p.id);
  }
  for(const link of links) {
    if(!scoped(link,scope) || link.match_status!=='matched' || !id(link.spond_member_id) || !id(link.spond_group_id)) continue;
    const personId=memberById.get(link.member_id)?.person_id;
    const key=JSON.stringify([link.spond_group_id,link.spond_member_id]);
    add(allLinks,key,personId);
    if(link.match_method==='manual' && Number.isFinite(Date.parse(link.last_verified_at))) add(verifiedLinks,key,personId);
  }
  const sources=new Map(), review=[], personIds=new Set();
  let duplicates=0;
  for(const o of occurrences) for(const [index,row] of o.recipients.entries()) {
    const source={occurrenceId:o.occurrenceId,groupId:o.groupId,recipientNumber:index+1};
    const memberId=id(row?.memberId);
    if(!memberId) {review.push({...source,reason:'missing_source_id'});continue;}
    const key=JSON.stringify([o.groupId,memberId]);
    const contacts=JSON.stringify([email(row.email),phone(row.mobile)]);
    const prior=sources.get(key);
    if(prior) {
      duplicates++;
      if(prior.contacts!==contacts) prior.conflicting=true;
    } else sources.set(key,{...source,contacts,memberId});
  }
  for(const [key,entry] of sources) {
    const {occurrenceId,groupId,recipientNumber,memberId}=entry;
    const flag=reason=>review.push({occurrenceId,groupId,recipientNumber,memberId,reason});
    const [e,p]=JSON.parse(entry.contacts), byEmail=get(emails,e), byPhone=get(phones,p);
    const byLink=get(verifiedLinks,key), linked=get(allLinks,key);
    if(entry.conflicting || linked.size>1 || byEmail.size>1 || byPhone.size>1) {flag('ambiguous');continue;}
    let personId=[...byLink][0];
    if(!personId && byEmail.size===1 && byPhone.size===1 && [...byEmail][0]===[...byPhone][0]) personId=[...byEmail][0];
    if(!personId) {flag('unconfirmed_identity');continue;}
    if([linked,byEmail,byPhone].some(matches=>matches.size===1&&!matches.has(personId))) {flag('conflicting_identity');continue;}
    if(!persons.has(personId) || get(current,personId).size!==1) {flag('no_unique_active_membership');continue;}
    personIds.add(personId);
  }
  return {personIds:[...personIds].sort(),review,duplicates};
}
