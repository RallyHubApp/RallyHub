export function validInterclubSafetyGrant(grant, tenantId, kind, now=Date.now()){
 if(!grant||!tenantId||grant.tenant_id!==tenantId)return false;
 if(kind==='organiser')return grant.active===true&&['organiser','owner'].includes(grant.role);
 if(kind!=='tournament')return false;
 return grant.status==='active'&&['event_manager','event_host'].includes(grant.role)
  &&(!grant.starts_at||Date.parse(grant.starts_at)<=now)&&(!grant.ends_at||Date.parse(grant.ends_at)>now);
}
export function practiceSafetyEvent(row){
 return !!row&&(row.rehearsal===true||row.demo_mode===true||row.exclude_from_aggregates===true||String(row.description||'').includes('RALLYHUB_KOTC_SANDBOX_V1'));
}

export function competitionSafetyWritesEnabled(competitionFlag, globalFlag){
 return competitionFlag==='true'&&globalFlag!=='false';
}
export function verifiedCompetitionVenue(profile){
 return !!profile&&!!profile.verified_by&&Number.isFinite(Date.parse(profile.verified_at||''));
}
