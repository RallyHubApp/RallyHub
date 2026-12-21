// Official participant spreadsheet fallback. Read-only Yellow planning, not an access grant.
// Export rows lack stable Spond member IDs: do not manufacture one.
const str=v=>typeof v==='string'?v.trim():'';
const email=v=>str(v).toLowerCase();
const phone=v=>{
 const d=str(v).replace(/[\s()+-]/g,'');
 return /^08[35679]\d{7}$/.test(d)?'353'+d.slice(1):
 /^003538[35679]\d{7}$/.test(d)?d.slice(2):
 /^3538[35679]\d{7}$/.test(d)?d:'';
};
const name=v=>str(v).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const response=new Map([['going','attending'],['not answered','unanswered'],["can't go",'declined'],['waiting list','waitlisted']]);
const keys=['attending','unanswered','declined','waitlisted'];
const inScope=(x,s)=>x?.tenant_id===s.tenantId&&x?.club_id===s.clubId;
const add=(m,k,v)=>{if(!k||!v)return;if(!m.has(k))m.set(k,new Set());m.get(k).add(v)};
const get=(m,k)=>m.get(k)??new Set();
const sourceError=()=>Object.assign(Error('Complete exact participant export could not be verified.'),{code:'SOURCE'});

/** Verify server-approved occurrence binding and all response totals.
 * Counts must come from the selected occurrence, not from the uploaded sheet.
 * This accepts already parsed official rows only; it is not a general CSV import.
 */
export function confirmedSpondExportSnapshot(snapshot,binding){
 const expected=binding?.exportResponseCounts;
 if(snapshot?.sourceFormat!=='spond_participant_export'||snapshot?.distributionConfirmed!==true||
 !str(binding?.occurrenceId)||!str(binding?.spondGroupId)||!str(binding?.spondEventId)||
 snapshot.occurrenceId!==binding.occurrenceId||snapshot.groupId!==binding.spondGroupId||
 snapshot.eventId!==binding.spondEventId||!expected||
 keys.some(k=>!Number.isSafeInteger(expected[k])||expected[k]<0)||
 !Array.isArray(snapshot.recipients)||snapshot.recipients.length>500||
 snapshot.recipients.length!==keys.reduce((n,k)=>n+expected[k],0))throw sourceError();
 const counts=Object.fromEntries(keys.map(k=>[k,0])),seen=new Set();
 const recipients=snapshot.recipients.map(r=>{
  const status=response.get(str(r?.status).toLowerCase()), n=name(r?.name);
  if(!status||!n||r?.memberId)throw sourceError();
  const signature=JSON.stringify([n,email(r.email),phone(r.mobile)]);
  if(seen.has(signature))throw sourceError();
  seen.add(signature);counts[status]++;
  return {name:str(r.name),email:str(r.email),mobile:str(r.mobile),status};
 });
 if(keys.some(k=>counts[k]!==expected[k]))throw sourceError();
 return {sourceFormat:snapshot.sourceFormat,distributionConfirmed:true,occurrenceId:snapshot.occurrenceId,groupId:snapshot.groupId,eventId:snapshot.eventId,recipients};
}

/** Compare a verified batch to the scoped master. Dual unique PRIMARY
 * contact matches plus consistent name and unique current membership are
 * required for draft candidates only. Alternate contacts detect ambiguity,
 * but do not by themselves establish identity. No contacts in the output.
 */
function plan({scope,snapshots,memberships,people,collectEvidence=false}){
 if(!str(scope?.tenantId)||!str(scope?.clubId)||!str(scope?.season)||
 !Array.isArray(snapshots)||!snapshots.length||snapshots.length>2||
 new Set(snapshots.map(x=>x.binding?.occurrenceId)).size!==snapshots.length||
 new Set(snapshots.map(x=>JSON.stringify([x.binding?.spondGroupId,x.binding?.spondEventId]))).size!==snapshots.length)throw sourceError();
 const occurrences=snapshots.map(({snapshot,binding})=>confirmedSpondExportSnapshot(snapshot,binding));
 const em=new Map(),ph=new Map(),persons=new Map(),members=new Map();
 for(const p of people){
  if(p?.tenant_id!==scope.tenantId||!str(p.id))continue;
  if(persons.has(p.id))throw Error('Master person list is incomplete or duplicated.');
  persons.set(p.id,p);
  for(const e of [p.primary_email,...(Array.isArray(p.alternate_emails)?p.alternate_emails:[])])add(em,email(e),p.id);
  for(const m of [p.mobile,...(Array.isArray(p.alternate_phones)?p.alternate_phones:[])])add(ph,phone(m),p.id);
 }
 for(const m of memberships)if(inScope(m,scope)&&m.membership_season===scope.season){
  if(!members.has(m.person_id))members.set(m.person_id,[]);
  members.get(m.person_id).push(m);
 }
 const personIds=new Set(),review=[],evidence=[];
 let duplicates=0;
 for(const o of occurrences)for(const [i,r] of o.recipients.entries()){
  const e=email(r.email),m=phone(r.mobile),es=get(em,e),ps=get(ph,m);
  const candidates=[...new Set([...es,...ps])].map(id=>persons.get(id)).filter(Boolean);
  const record=reason=>{if(collectEvidence)evidence.push({signature:JSON.stringify([name(r.name),e,m]),
   occurrenceId:o.occurrenceId,recipientNumber:i+1,response:r.status,sourceName:r.name,reason,
   candidateIds:candidates.map(p=>p.id),candidateNames:candidates.map(p=>String(p.full_name??'Name unavailable'))});};
  const flag=reason=>{review.push({occurrenceId:o.occurrenceId,groupId:o.groupId,recipientNumber:i+1,reason});record(reason);};
  if(es.size>1||ps.size>1){flag('shared_contact');continue;}
  if(es.size&&ps.size&&[...es][0]!==[...ps][0]){flag('conflicting_identity');continue;}
  const p=persons.get([...es][0]??[...ps][0]);
  if(!p){flag('no_contact_match');continue;}
  if(name(p.full_name)!==name(r.name)){flag('name_discrepancy');continue;}
  const ms=members.get(p.id)??[];
  if(ms.length!==1||ms[0].membership_status!=='paid_active'||ms[0].relationship_type!=='member'||ms[0].include_in_rallyhub===false){flag('no_unique_active_membership');continue;}
  if(!e||!m||es.size!==1||ps.size!==1||email(p.primary_email)!==e||phone(p.mobile)!==m){flag('manual_identity_review');continue;}
  if(personIds.has(p.id))duplicates++;
  personIds.add(p.id);record('dual_primary_match');
 }
 return {personIds:[...personIds].sort(),review,duplicates,...(collectEvidence?{evidence}: {})};
}
export function planSessionGroupExportRoster(input){
 return plan({...input,collectEvidence:false});
}
const token=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(v);
const timeValid=(v,check)=>v==null||(typeof v==='string'&&check(Date.parse(v)));
// Read-only review, not a match approval or grant. Server must supply complete,
// scoped snapshots and authenticated super-admin context. No contact fields,
// correlatable signature or IDs of users leave this view.
export function reviewSessionGroupExportReadiness({actor,snapshots,people,memberships,grants,accounts,complete,now}){
 if(actor?.authenticated!==true||actor.superAdmin!==true||actor.mode!=='yellow'||
    ![actor.tenantId,actor.clubId,actor.season].every(token)||complete!==true||
    !Number.isSafeInteger(now)||![people,memberships,grants,accounts].every(Array.isArray))
  throw Error('Verified Yellow super-admin review required.');
 const scope={tenantId:actor.tenantId,clubId:actor.clubId,season:actor.season};
 if(people.some(p=>p.tenant_id!==scope.tenantId)||memberships.some(m=>!inScope(m,scope)||m.membership_season!==scope.season)||
    grants.some(g=>!inScope(g,scope))||[people,memberships,grants,accounts].some(rows=>rows.some(r=>!token(r.id))||new Set(rows.map(r=>r.id)).size!==rows.length))
  throw Error('Incomplete or ambiguous scoped review.');
 const result=plan({scope,snapshots,people,memberships,collectEvidence:true});
 const peopleMap=new Map(people.map(p=>[p.id,p]));
 const accountMap=new Map(accounts.map(a=>[a.id,a]));
 function readiness(id){
  const p=peopleMap.get(id);
  const matches=grants.filter(g=>g.person_id===id);
  if(matches.length!==1)return matches.length?'access_ambiguous':'account_not_linked';
  const g=matches[0];
  const a=accountMap.get(g.user_id);
  if(grants.some(other=>other.id!==g.id&&other.user_id===g.user_id)||
     g.status!=='active'||g.relationship_type!=='member'||g.permission_bundle!=='member'||
     !token(g.user_id)||!timeValid(g.starts_at,t=>t<=now)||!timeValid(g.ends_at,t=>now<t)||
     (p.linked_user_id!=null&&p.linked_user_id!==g.user_id))return 'access_requires_review';
  if(a?.approval_status!=='approved'||a.active_tenant_id!==scope.tenantId||
     a.active_club_id!==scope.clubId||a.active_club_role!=='member')return 'account_requires_review';
  return 'verified_member_account';
 }
 const groups=new Map();
 for(const r of result.evidence){
  let group=groups.get(r.signature);
  if(!group){
   const candidate=r.candidateIds.length===1?r.candidateIds[0]:null;
   const safeIdentity=['dual_primary_match','manual_identity_review'].includes(r.reason);
   group={sourceName:r.sourceName,identityStatus:r.reason,candidateNames:r.candidateNames,
    accountStatus:safeIdentity&&candidate?readiness(candidate):'identity_review_first',occurrences:[]};
   groups.set(r.signature,group);
  }
  group.occurrences.push({occurrenceId:r.occurrenceId,recipientNumber:r.recipientNumber,response:r.response});
 }
 const rows=[...groups.values()].sort((a,b)=>a.sourceName.localeCompare(b.sourceName,'en-IE',{sensitivity:'base'}));
 return {matchedPeople:result.personIds.length,needsReview:result.review.length,duplicates:result.duplicates,
  uniqueSourceIdentities:rows.length,rows};
}

