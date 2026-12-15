// Inputs are trusted service reads, never browser-supplied recipient rows.
// Authentication and exact event grants must be established by the centre before calling.
const emailOf=v=>String(v||'').trim().toLowerCase();
const validEmail=v=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const present=v=>typeof v==='string'&&v.trim().length>0;
const unavailable=new Set(['no_show','withdrawn','replaced','left']);
const terminal=new Set(['completed','draw','retired','forfeit']);
const key=(r,tenantId,field,id)=>r?.tenant_id===tenantId&&r[field]===id;
const token=v=>typeof v==='string'&&/^[A-Za-z0-9_-]+$/.test(v);
const participantIds=m=>[...(m.club_a_participant_ids||[]),...(m.club_b_participant_ids||[])];
export function resolveSportAudienceFacts({source,scope,verifiedGrant,snapshot}){
 const {module,purpose,recordId}=source||{}, {tenantId,clubId}=scope||{};
 const {event,participants=[],players=[],matches=[],resultTokens=[],share,display,restrictions=[],memberships=[],legacySent=[]}=snapshot||{};
 if(!present(tenantId)||!present(clubId)||!present(recordId)||!present(verifiedGrant?.principalId)
   ||verifiedGrant.tenantId!==tenantId||verifiedGrant.clubId!==clubId||verifiedGrant.recordId!==recordId||verifiedGrant.module!==module
   ||!key(event,tenantId,'id',recordId)||event.demo_mode||event.rehearsal||event.is_test)throw Error('Sport communication scope not verified');
 if(!((module==='kotc'&&purpose==='results')||(module==='interclub'&&['results','tournament_update'].includes(purpose))))throw Error('Unsupported sport communication purpose');
 const kotc=module==='kotc', results=purpose==='results', ref=kotc?'session_id':'challenge_event_id';
 if((kotc?event.club_id:event.host_club_id)!==clubId)throw Error('Sport communication club not verified');
 const idMap=new Map(players.filter(p=>key(p,tenantId,'club_id',clubId)).map(p=>[p.id,p]));
 const excludedPeople=new Set([
   ...restrictions.filter(r=>key(r,tenantId,'club_id',clubId)&&r.status==='active'&&['all_bookings','membership_only'].includes(r.scope||'all_bookings')),
   ...memberships.filter(m=>key(m,tenantId,'club_id',clubId)&&(['terminated','inactive','former_member','not_renewing'].includes(m.membership_status)||['inactive','former_member'].includes(m.relationship_type)))
 ].map(r=>r.person_id).filter(Boolean));
 const prior=new Set(legacySent.filter(r=>key(r,tenantId,ref,recordId)&&r.club_id===clubId&&r.purpose===purpose&&r.status==='sent').map(r=>emailOf(r.email)));
 const played=new Set(matches.filter(m=>key(m,tenantId,ref,recordId)&&!m.is_showcase&&terminal.has(m.status)).flatMap(participantIds));
 const sharedPath=kotc&&key(share,tenantId,ref,recordId)&&share.club_id===clubId&&share.status==='active'&&token(share.token)?'/kotc-live/'+share.token:
   !kotc&&!results&&key(display,tenantId,ref,recordId)&&display.active===true&&token(display.token)?'/club-challenge/display/'+display.token:null;
 const byAddress=new Map(), skip={wrongScope:0,ineligible:0,missingEmail:0,missingLink:0,alreadySent:0,ambiguousAddress:0};
 for(const p of participants){
   if(!key(p,tenantId,ref,recordId)){skip.wrongScope++;continue;}
   if(!present(p.id)||!present(p.status)||unavailable.has(p.status)||(!kotc&&(p.participant_type==='waiting_list'||!['club_a','club_b'].includes(p.side)||results&&!played.has(p.id)))){
     skip.ineligible++;continue;
   }
   const player=kotc?idMap.get(p.player_id):p;
   if(!player||(kotc&&(p.participant_type==='guest'||['Inactive','Suspended'].includes(player.status)||['suspended','archived','revoked','blocked'].includes(player.relationship_status)||excludedPeople.has(player.person_id)))){skip.ineligible++;continue;}
   const email=emailOf(player.email);
   if(!validEmail(email)){skip.missingEmail++;continue;}
   if(prior.has(email)){skip.alreadySent++;continue;}
   const personToken=!kotc&&results?resultTokens.find(t=>key(t,tenantId,ref,recordId)&&t.club_id===clubId&&t.participant_id===p.id&&t.status==='active'&&token(t.token)):null;
   const path=personToken?'/interclub-results/'+personToken.token:sharedPath;
   if(!path){skip.missingLink++;continue;}
   const displayName=String(p.display_name||player.full_name||'').trim();
   const list=byAddress.get(email)||[];
   list.push({recipientId:p.id,email,fields:{FIRST_NAME:displayName.split(/\s+/)[0]||'',EVENT_NAME:event.name||[event.club_a_name,event.club_b_name].filter(Boolean).join(' v ')},ctaFacts:{path}});
   byAddress.set(email,list);
 }
 const recipients=[];
 for(const list of byAddress.values()){
   if(list.length!==1){skip.ambiguousAddress+=list.length;continue;}
   recipients.push(list[0]);
 }
 recipients.sort((a,b)=>a.recipientId.localeCompare(b.recipientId));
 return {source,scope,recipients,skip,deliveryPolicy:'manual_review_only'};
}
