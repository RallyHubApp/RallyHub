export function delegatedSafetyActor(link,event,session,now=Date.now()){
 if(!link?.id||link.token_type!=='host'||link.revoked_at||!link.expires_at||!(Date.parse(link.expires_at)>now))return null;
 if(link.safety_reporting_enabled!==true||link.tenant_id!==event.tenant_id||link.club_id!==event.host_club_id||link.tournament_id!==event.id||session.rehearsal)return null;
 return 'tournival-host:'+link.id;
}
