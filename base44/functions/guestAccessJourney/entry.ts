import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';
import { sendWithConfiguredEmailTransport } from './emailRouter.ts';
import { renderBasicBrandedEmail } from './communicationsBasicRenderer.ts';
import { scopedBookingRecord, bookingApprovalRateLimitResponse, bookingApprovalProjection } from './approvalRecovery.mjs';


async function clubRestrictionCheck(base44:any,tenantId:any,clubId:any,identity:any){
 const rows=await base44.asServiceRole.entities.ClubAccessRestriction.filter({tenant_id:String(tenantId),club_id:String(clubId),status:'active'},'-created_date',200);
 const email=String(identity.email||'').trim().toLowerCase(),phone=String(identity.mobile||'').replace(/\D/g,'');
 const name=String(identity.fullName||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
 for(const r of rows||[]){
  const re=String(r.email_key||'').toLowerCase(),rp=String(r.mobile_key||'').replace(/\D/g,'');
  const rn=String(r.full_name||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  if((email&&re===email)||(phone.length>=9&&rp.length>=9&&phone.slice(-9)===rp.slice(-9)))return 'deny';
  if(name&&rn===name)return 'review';
 }
 return 'clear';
}
function nameKey(value:any){return String(value||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()}
function clubRestrictionResponse(v:string){return Response.json({error:v==='deny'?'This registration cannot be accepted. Contact the club.':'This registration needs club review. Contact the club.'},{status:v==='deny'?403:409});}


const SPOND_API_BASE='https://api.spond.com/core/v1';
async function spondLogin(){
  const email=Deno.env.get('SPOND_EMAIL'),password=Deno.env.get('SPOND_PASSWORD');
  if(!email||!password)return null;
  const response=await fetch(`${SPOND_API_BASE}/auth2/login`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email,password})});
  if(!response.ok)return null;
  const data=await response.json();
  return data.accessToken?.token||data.loginToken||data.token||null;
}
async function spondGet(path:string,token:string){
  const response=await fetch(`${SPOND_API_BASE}${path}`,{headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'}});
  if(!response.ok)throw new Error(`Spond API error ${response.status}`);
  return response.json();
}
// Resolve a saved weekly session binding to one unambiguous current Spond occurrence.
// A series/event ID alone is not evidence that a particular week's event exists.
async function applySpondAvailability(base44:any,club:any,sessions:any[]){
  const bindings=await base44.asServiceRole.entities.SpondSessionBinding.filter({tenant_id:club.tenant_id,club_id:club.id,listing_slug:club.slug,active:true},'directory_session_key',100);
  const byKey=new Map((bindings||[]).map((b:any)=>[String(b.directory_session_key||''),b]));
  if(!sessions.some((s:any)=>byKey.has(String(s.id))))return sessions;
  try{
    const token=await spondLogin();
    if(!token)return sessions.map((s:any)=>byKey.has(String(s.id))?{...s,spondStatus:'unverified'}:s);
    const groups=new Map();
    const now=new Date();
    const from=new Date(now.getTime()-86400000).toISOString();
    const to=new Date(now.getTime()+15*86400000).toISOString();
    return await Promise.all(sessions.map(async(s:any)=>{
      const binding=byKey.get(String(s.id));
      if(!binding)return s;
      try{
        const gid=String(binding.spond_group_id||'');
        if(!groups.has(gid)){
          const q=new URLSearchParams({groupId:gid,minStartTimestamp:from,maxStartTimestamp:to,max:'200',scheduled:'true',includeComments:'false',includeHidden:'false',addProfileInfo:'false'});
          groups.set(gid,spondGet(`/sponds?${q.toString()}`,token));
        }
        const events=await groups.get(gid);
        const targetDate=nextDateForDay(s.day,s.start,s.end);
        const startTime=(v:any)=>new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Dublin',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(v));
        const localDate=(v:any)=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Dublin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(v));
        const matches=(Array.isArray(events)?events:[]).filter((e:any)=>{
          const start=e.startTimestamp||e._resolvedStartTimestamp;
          if(!start||!Number.isFinite(Date.parse(start)))return false;
          return localDate(start)===targetDate && startTime(start)===s.start &&
            (String(e.id)===String(binding.spond_event_id)||String(e.heading||'').trim().toLowerCase()===String(binding.spond_heading||'').trim().toLowerCase());
        });
        if(matches.length!==1)return {...s,spondStatus:matches.length?'ambiguous':'unpublished'};
        const event=await spondGet(`/sponds/${encodeURIComponent(String(matches[0].id))}`,token);
        const acceptedCount=Array.isArray(event?.responses?.acceptedIds)?event.responses.acceptedIds.length:0;
        const waitingCount=(event?.responses?.waitinglistIds||event?.responses?.waitingListIds||[]).length||0;
        const capacity=Number(event?.maxAccepted||event?.maxParticipants||s.capacity||0)||null;
        const full=!!capacity&&acceptedCount>=capacity;
        return {...s,capacity,acceptedCount,waitingCount,spondEventId:String(matches[0].id),spondStatus:full?(waitingCount?'waiting_list':'full'):'available',full};
      }catch{return {...s,spondStatus:'unverified'}}
    }));
  }catch{return sessions.map((s:any)=>byKey.has(String(s.id))?{...s,spondStatus:'unverified'}:s)}
}

const PRIORITY_WINDOWS=[{match:/ennistymon/i,day:0,hour:19,minute:0},{match:/corofin/i,day:0,hour:17,minute:0},{match:/shannon/i,day:6,hour:19,minute:0},{match:/clarecastle/i,day:1,hour:10,minute:30}];
function priorityOpening(session:any,date:string){const rule=PRIORITY_WINDOWS.find(r=>r.match.test(String(session.venueName||'')));if(!rule)return null;const target=new Date(`${date}T12:00:00Z`);const sessionDay=target.getUTCDay();const daysBack=(sessionDay-rule.day+7)%7;const published=new Date(target.getTime()-daysBack*86400000);const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Dublin',timeZoneName:'shortOffset'}).formatToParts(published);const tz=parts.find(p=>p.type==='timeZoneName')?.value||'GMT';const offset=tz.includes('+1')?1:0;const publishUtc=Date.UTC(published.getUTCFullYear(),published.getUTCMonth(),published.getUTCDate(),rule.hour-offset,rule.minute);return new Date(publishUtc+86400000)}
function clean(v:any,max=250){return String(v??'').trim().replace(/\s+/g,' ').slice(0,max)}
function emailKey(v:any){return clean(v,200).toLowerCase()}
function mobileKey(v:any){return clean(v,50).replace(/[^0-9]/g,'')}
function requestToken(){return `gr_${crypto.randomUUID().replaceAll('-','')}`}
function sessionToken(){return `gs_${crypto.randomUUID().replaceAll('-','')}`}
function inviteToken(){return `gi_${crypto.randomUUID().replaceAll('-','')}`}
function weekday(date:string){const d=new Date(`${date}T12:00:00Z`);return Number.isFinite(d.getTime())?['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][d.getUTCDay()]:''}
function firstName(v:any){return clean(v,120).split(/\s+/).filter(Boolean)[0]||'there'}
function escapeHtml(v:any){return String(v??'').replace(/[&<>"']/g,(ch)=>({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' } as any)[ch])}
function formatDate(v:string){try{return new Intl.DateTimeFormat('en-IE',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Dublin'}).format(new Date(`${v}T12:00:00Z`))}catch{return v}}
function money(v:any){try{return new Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR'}).format(Number(v||0))}catch{return `€${Number(v||0).toFixed(2)}`}}
const PREVIOUS_SPORT_OPTIONS=['Tennis','Badminton','Squash','Racketball','Padel','Table Tennis','None of these'];
function previousSports(value:any){
  const supplied=Array.isArray(value)?value:[];
  const cleaned=[...new Set(supplied.map((v:any)=>clean(v,80)).filter((v:string)=>PREVIOUS_SPORT_OPTIONS.includes(v)))];
  return cleaned.includes('None of these')?['None of these']:cleaned;
}

async function tenantEmailBrandKit(base44:any,tenantId:string,clubId:string){
  const rows=await base44.asServiceRole.entities.CommunicationBrandKit.filter({tenant_id:tenantId,owner_scope:'tenant',status:'active'},'-updated_date',30);
  return (rows||[]).find((k:any)=>!k.club_id||String(k.club_id)===String(clubId))||null;
}


async function sendApprovedGuestInvite(base44:any,club:any,row:any,session:any,venue:any,date:string,inviteUrl:string){
  const scope={scopeType:'tenant' as const,purpose:'club_comms',tenantId:club.tenant_id,clubId:club.id};
  const hello=firstName(row.full_name);
  const fee=money(Number(session.price||0)||(/cash/i.test(String(session.paymentMethod||''))?5:5.5));
  const payment=/cash/i.test(String(session.paymentMethod||''))?`${fee} cash on arrival`:`${fee} online`;
  const venueName=String(venue.name||'');
  const spondCode=/shannon/i.test(venueName)?'TXYEC':/clarecastle/i.test(venueName)?'VDWTB':'';
  const spondUrl=spondCode?`https://spond.com/invite/${spondCode}`:'';
  const spondText=spondCode?`\n\nFor future sessions, we use the free Spond app to send invitations. You are welcome to download Spond, create an account and join our group at ${spondUrl}. If asked for a group code, enter ${spondCode}. Once you join, you can respond to future session invitations in Spond. This is optional and does not affect your current booking.`:'';
  const spondHtml=spondCode?`<div style="margin:20px 0;padding:16px;border:1px solid #dfe5ee;border-radius:12px;background:#f7f9fc;font-size:14px;line-height:1.7;"><strong>Want to keep playing with us?</strong><br>We use the free Spond app to organise future sessions. You are welcome to download Spond, create an account and <a href="${escapeHtml(spondUrl)}">join our group</a>. If asked for a group code, enter <strong>${escapeHtml(spondCode)}</strong>. You can then respond to future session invitations through Spond. Joining is optional for this booking.</div>`:'';
  const subject=`${club.name} · Guest request approved · ${formatDate(date)} ${session.start||''}`;
  const authorisedContact=[row.email?`email ${row.email}`:'',row.mobile?`mobile ${row.mobile}`:''].filter(Boolean).join(' or ');
  const textBody=`Hi ${hello},\n\nYour guest request has been reviewed and approved.\n\nDate: ${formatDate(date)}\nTime: ${session.start||''}${session.end?`–${session.end}`:''}\nVenue: ${venue.name||''}\nFee: ${payment}\n\nYour private link for participation details:\n${inviteUrl}\n\n${spondText}\n\nThis link is for you only. Please don't share it.\n\nHope you enjoy the session.\n\nYours in sport,\nBrian Moore\nChairperson, Clare Pickleball\n\nPowered by RallyHub`;
  const brandKit=await tenantEmailBrandKit(base44,club.tenant_id,club.id);
  if(!brandKit)console.warn('Guest approval email: no active tenant brand kit; using club fallback',club.id);
  const cash=/cash/i.test(String(session.paymentMethod||''));
  const mapsQuery=encodeURIComponent([venue.name,venue.address||venue.full_address||'',venue.eircode||'', 'County Clare Ireland'].filter(Boolean).join(', '));
  const mapsUrl='https://www.google.com/maps/search/?api=1&query='+mapsQuery;
  const startTime=String(session.start||'').trim();
  const isEnnistymon=/ennistymon/i.test(venueName);
  const hostName=/clarecastle/i.test(venueName)?'John McLaughlin'
    :/shannon/i.test(venueName)?'Liz Daley'
    :/corofin/i.test(venueName)?'Bróna McBreen'
    :isEnnistymon&&startTime==='19:00'?'Mary Fahy'
    :isEnnistymon&&startTime==='20:00'?'Jenny Martin':'';
  const details='<p style="font-size:15px;line-height:1.7">Hi '+escapeHtml(hello)+', your guest session has been approved.</p>'
    +'<div style="padding:16px;background:#f7f9fc;border:1px solid #dfe5ee;border-radius:12px;line-height:1.8"><strong>'+escapeHtml(formatDate(date))+'</strong><br>'+escapeHtml(String(session.start||'')+(session.end?'–'+session.end:''))+'<br>'+escapeHtml(venueName)+'<br>'+escapeHtml(payment)+'</div>'
    +'<p><a href="'+escapeHtml(mapsUrl)+'" style="color:#081342;text-decoration:underline">Directions to the venue (Google Maps)</a></p>'
    +(hostName?'<p>On arrival, please ask for <strong>'+escapeHtml(hostName)+'</strong>, your session host.</p>':'')
    +(cash?'<p>Your place has been approved. Please bring '+escapeHtml(fee)+' cash for the hall contribution. No online payment is needed.</p>':'<p>To finish your online booking and payment, please use your private link below.</p><p><a href="'+escapeHtml(inviteUrl)+'" style="display:inline-block;background:#081342;color:#fff;padding:12px 20px;border-radius:9px;text-decoration:none;font-weight:700">Complete booking and payment</a></p>')
    +spondHtml
    +(cash?'<p style="font-size:12px;color:#64748b">If you still need to complete your participation declaration, use your <a href="'+escapeHtml(inviteUrl)+'">private guest details link</a>.</p>':'');
  // Communications Centre owns approved wording. Venue-specific approved templates
  // take precedence over the generic guest approval template. Existing messages
  // remain a compatibility fallback until each venue has an approved template.
  const venueKey=/shannon/i.test(venueName)?'shannon':/clarecastle/i.test(venueName)?'clarecastle':/corofin/i.test(venueName)?'corofin':/ennistymon/i.test(venueName)?'ennistymon':'';
  const purposes=[...(venueKey?[`guest_request_approved_${venueKey}`]:[]),'guest_request_approved'];
  let approvedTemplate:any=null;
  for(const purpose of purposes){
    const templates=await base44.asServiceRole.entities.CommunicationTemplate.filter({tenant_id:club.tenant_id,purpose},'-created_date',30);
    approvedTemplate=(templates||[]).find((t:any)=>t.owner_scope==='tenant'&&t.status==='approved');
    if(approvedTemplate)break;
  }
  const fields:Record<string,string>={guest_name:hello,guest_full_name:String(row.full_name||''),club_name:String(club.name||''),session_date:formatDate(date),session_time:String(session.start||''),venue_name:venueName,host_name:hostName,fee:fee,payment:payment,maps_url:mapsUrl,spond_code:spondCode,spond_url:spondUrl,private_link:inviteUrl};
  const merge=(value:string)=>String(value||'').replace(/{{([a-z_]+)}}/g,(_match:string,key:string)=>fields[key]??'');
  const renderedSubject=approvedTemplate?.subject_template?merge(approvedTemplate.subject_template):subject;
  const renderedText=approvedTemplate?.plain_text_template?merge(approvedTemplate.plain_text_template):textBody;
  const renderedContent=approvedTemplate?.html_template?merge(approvedTemplate.html_template):details;
  const htmlBody=renderBasicBrandedEmail(renderedContent,brandKit,club,club.name||'Clare Pickleball','Your guest session is approved',formatDate(date)+' · '+venueName);
  await sendWithConfiguredEmailTransport(base44,scope,{to:row.email,subject:renderedSubject,textBody:renderedText,htmlBody,senderName:club.name});
}

async function loadClub(base44:any,slug:string){
  const club=(await base44.asServiceRole.entities.Club.filter({slug,status:'active'},'-updated_date',10))?.[0];
  if(!club)throw Object.assign(new Error('Club guest requests are unavailable.'),{status:404});
  return club;
}

async function loadDirectory(base44:any,slug:string){
  const profile=(await base44.asServiceRole.entities.DirectoryListingProfile.filter({listing_slug:slug,status:'active'},'-updated_at',5))?.[0];
  const data=profile?.public_json?JSON.parse(profile.public_json):{};
  return {profile,data,venues:Array.isArray(data?.venues)?data.venues:[],sessions:Array.isArray(data?.sessions)?data.sessions:[]};
}

async function loadConfig(base44:any,tenantId:string,clubId:string){
  return (await base44.asServiceRole.entities.ClubGuestJourneyConfig.filter({tenant_id:tenantId,club_id:clubId,active:true},'-updated_date',10))?.[0]||null;
}

async function approvalNotificationEmail(base44:any,club:any,sessionId:string){
  try{
    const links=await base44.asServiceRole.entities.GuestSessionLink.filter({tenant_id:club.tenant_id,club_id:club.id,session_label:sessionId},'-created_at',50);
    const recent=(links||[]).find((row:any)=>emailKey(row.notification_email||''));
    if(recent?.notification_email)return emailKey(recent.notification_email);
  }catch{}
  return emailKey(club.public_contact_email||'');
}

async function sendGuestRequestAcknowledgement(base44:any,club:any,row:any,selected:any){
  const brandKit=await tenantEmailBrandKit(base44,club.tenant_id,club.id);
  if(!brandKit)throw Error('Clare Pickleball brand kit unavailable; guest acknowledgement not sent.');
  const hello=firstName(row.full_name);
  const venue=String(selected?.venueName||row.preferred_venue_key||'your preferred venue');
  const subject=`${club.name} — We've received your guest session request`;
  const textBody=`Hi ${hello},\n\nThank you for your interest in joining us for a Clare Pickleball session.\n\nWe've received your request for ${venue}.\n\nOur club members are given first priority for session places, so guest bookings are subject to availability and approval by the club.\n\nWe review guest requests once member availability is confirmed. If we can accommodate you, we'll email you a private link to complete your booking.\n\nIf your preferred session is full, we'll do our best to offer you an alternative date or session.\n\nPlease note that your place is not confirmed yet. There's nothing further you need to do at this stage, and no payment has been taken.`;
  const content=`<p>Hi ${escapeHtml(hello)},</p><p>Thank you for your interest in joining us for a Clare Pickleball session.</p><p>We've received your request for <strong>${escapeHtml(venue)}</strong>.</p><p>Our club members are given first priority for session places, so guest bookings are <strong>subject to availability and approval by the club</strong>.</p><p>We review guest requests once member availability is confirmed. If we can accommodate you, we'll email you a private link to complete your booking.</p><p>If your preferred session is full, we'll do our best to offer you an alternative date or session.</p><p><strong>Please note that your place is not confirmed yet.</strong> There's nothing further you need to do at this stage, and no payment has been taken.</p><p>We look forward to hopefully welcoming you onto the court.</p>`;
  // The approved tenant brand renderer owns the header, signature, utility links and footer.
  const htmlBody=renderBasicBrandedEmail(content,brandKit,club,club.name||'Clare Pickleball','Guest request received — awaiting approval');
  await sendWithConfiguredEmailTransport(base44,{scopeType:'tenant' as const,purpose:'club_comms',tenantId:club.tenant_id,clubId:club.id},{to:row.email,subject,textBody,htmlBody,senderName:club.name});
}

async function sendPendingApprovalEmail(base44:any,club:any,row:any,selected:any){
  const to=await approvalNotificationEmail(base44,club,String(row.preferred_session_key||selected?.id||''));
  if(!to)return {sent:false,reason:'No club booking notification email is configured.'};
  const scope={scopeType:'tenant' as const,purpose:'club_comms',tenantId:club.tenant_id,clubId:club.id};
  const manageUrl='******/app/guest-bookings';
  const subject=`Action required · ${club.name} guest session request · ${row.full_name}`;
  const sessionText=`${selected?.day||''} ${selected?.start||''}${selected?.end?`–${selected.end}`:''}`.trim();
  const textBody=`A new guest session request is waiting for approval in RallyHub.\n\nGuest: ${row.full_name}\nEmail: ${row.email}\nMobile: ${row.mobile}\nExperience: ${row.experience_level||''}\nSession: ${sessionText}\nVenue: ${selected?.venueName||row.preferred_venue_key||''}\n${row.home_club?`Home club: ${row.home_club}\n`:''}${row.dupr_id?`DUPR: ${row.dupr_id}\n`:''}${row.health_declaration_applies===true?'Health/medical details were supplied — review them securely inside RallyHub.\n':''}\nOpen Session Bookings to review and approve or decline:\n${manageUrl}\n\nRallyHub`;
  // All club notifications use the approved tenant Basic ****** renderer.
  // Never embed a legacy RallyHub logo, signature or footer in a workflow email.
  const brandKit=await tenantEmailBrandKit(base44,club.tenant_id,club.id);
  if(!brandKit)throw new Error('Approved Clare Pickleball email brand kit is unavailable; notification not sent.');
  const content='<p style="margin:0 0 18px;line-height:1.65">A new guest request needs your decision in RallyHub.</p>'
    +'<div style="padding:16px;border:1px solid #dfe5ee;border-radius:12px;background:#f8fafc;line-height:1.75;font-size:14px">'
    +'<strong>'+escapeHtml(row.full_name)+'</strong><br>'+escapeHtml(row.email)+' · '+escapeHtml(row.mobile)
    +'<br>'+escapeHtml(sessionText)+'<br>'+escapeHtml(selected?.venueName||row.preferred_venue_key||'')
    +(row.health_declaration_applies===true?'<br><strong style="color:#b45309">Health/medical details supplied — review securely in RallyHub.</strong>':'')
    +'</div><div style="text-align:center;margin-top:22px"><a href="'+escapeHtml(manageUrl)+'" style="display:inline-block;padding:13px 20px;border-radius:10px;background:'+escapeHtml(brandKit.colours?.primary||'#0755a8')+';color:#fff;text-decoration:none;font-weight:800">Review Session Booking</a></div>';
  const htmlBody=renderBasicBrandedEmail(content,brandKit,club,club.name||'Clare Pickleball','Guest request waiting for approval');
  await sendWithConfiguredEmailTransport(base44,scope,{to,subject,textBody,htmlBody,senderName:club.name});
  return {sent:true,to};
}

function publicOptions(directory:any,config:any){
  const venues=(directory.venues||[]).map((v:any)=>({id:String(v.id),name:v.name||'',shortName:v.shortName||v.name||'',address:v.address||'',eircode:v.eircode||'',mapUrl:v.mapUrl||''}));
  const beginnerSet=new Set((config?.beginner_session_keys||[]).map(String));
  // Experienced guests may REQUEST every guest-enabled session; the club host
  // decides appropriateness at approval. Do not use the former experienced_venue_keys
  // restriction (which accidentally exposed only Doora-Barefield).
  const sessions=(directory.sessions||[]).filter((s:any)=>s?.guestEligible!==false).map((s:any)=>{
    const venue=venues.find((v:any)=>v.id===String(s.venueId));
    const isDooraBarefield=String(s.venueId)==='doora-barefield'||/doora\s*[-–]?\s*barefield|st\.?\s*joseph'?s/i.test(String(venue?.name||''));
    return {id:String(s.id),venueId:String(s.venueId),venueName:venue?.name||'',day:s.day||'',start:s.start||'',end:s.end||'',level:s.level||'',price:Number(s.price||0),paymentMethod:s.paymentMethod||'',capacity:Number(s.capacity||0)||null,beginnerEligible:!isDooraBarefield&&(beginnerSet.size?beginnerSet.has(String(s.id)):s.beginnerGuestEligible===true),experiencedEligible:true};
  });
  return {venues,sessions};
}

function nextDateForDay(day:string,start='23:59',end=''){
  const names=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const parts=new Intl.DateTimeFormat('en-IE',{timeZone:'Europe/Dublin',weekday:'long',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date());
  const get=(type:string)=>parts.find(p=>p.type===type)?.value||'';
  const target=names.indexOf(day),todayIndex=names.indexOf(get('weekday'));
  if(target<0||todayIndex<0)return '';
  let diff=(target-todayIndex+7)%7;
  const nowMinutes=Number(get('hour')||0)*60+Number(get('minute')||0);
  const [sh,sm]=String(start||'23:59').split(':').map(Number);
  const startMinutes=(Number.isFinite(sh)?sh:23)*60+(Number.isFinite(sm)?sm:59);
  const [eh,em]=String(end||'').split(':').map(Number);
  const endMinutes=Number.isFinite(eh)&&Number.isFinite(em)?eh*60+em:startMinutes;
  if(diff===0&&nowMinutes>=endMinutes)diff=7;
  const today=new Date(`${get('year')}-${get('month')}-${get('day')}T12:00:00Z`);
  today.setUTCDate(today.getUTCDate()+diff);
  return today.toISOString().slice(0,10);
}

async function sessionFromDirectory(base44:any,club:any,sessionId:string){
  const directory=await loadDirectory(base44,club.slug);
  const session=(directory.sessions||[]).find((s:any)=>String(s.id)===String(sessionId));
  if(!session)throw Object.assign(new Error('That club session is no longer available.'),{status:409});
  const venue=(directory.venues||[]).find((v:any)=>String(v.id)===String(session.venueId));
  if(!venue)throw Object.assign(new Error('The venue for that session is unavailable.'),{status:409});
  return {session,venue};
}

Deno.serve(async(req)=>{
  let action='';
  let approvalPhase='authorisation';
  try{
    const base44=createClientFromRequest(req);
    const body=await req.json().catch(()=>({}));
    action=clean(body.action||'public_get',50);

    if(action==='public_get'){
      const clubSlug=clean(body.clubSlug,120);
      const club=await loadClub(base44,clubSlug);
      const [directory,config]=await Promise.all([loadDirectory(base44,clubSlug),loadConfig(base44,club.tenant_id,club.id)]);
      if(!config)return Response.json({error:'Guest requests are not currently enabled for this club.'},{status:404});
      const options=publicOptions(directory,config);
      options.sessions=await applySpondAvailability(base44,club,options.sessions);
      return Response.json({success:true,club:{id:club.id,name:club.name,slug:club.slug,logo_url:club.logo_url||'',primary_colour:club.primary_colour||'',secondary_colour:club.secondary_colour||''},minimumAge:Number(config.minimum_age||18),adultsOnly:config.adults_only!==false,requireDuprForExperienced:config.require_dupr_for_experienced===true,requireHomeClubForExperienced:config.require_home_club_for_experienced===true,...options});
    }

    if(action==='public_submit'){
      const clubSlug=clean(body.clubSlug,120);
      const club=await loadClub(base44,clubSlug);
      const [directory,config]=await Promise.all([loadDirectory(base44,clubSlug),loadConfig(base44,club.tenant_id,club.id)]);
      if(!config)return Response.json({error:'Guest requests are not currently enabled for this club.'},{status:404});
      const options=publicOptions(directory,config);
      options.sessions=await applySpondAvailability(base44,club,options.sessions);
      const fullName=clean(body.fullName,120);
      const email=emailKey(body.email);
      const mobile=clean(body.mobile,50);
      const restriction=await clubRestrictionCheck(base44,club.tenant_id,club.id,{fullName,email,mobile});
      if(restriction!=='clear')return clubRestrictionResponse(restriction);
      const experience=clean(body.experienceLevel,30).toLowerCase();
      const sessionId=clean(body.sessionId,120);
      const duprId=clean(body.duprId,120);
      const homeClub=clean(body.homeClub,160);
      const sports=experience==='beginner'?previousSports(body.previousSports):[];
      const sportingBackgroundNote=experience==='beginner'?clean(body.sportingBackgroundNote,1200):'';
      const healthAnswered=typeof body.healthDeclarationApplies==='boolean';
      const healthDeclarationApplies=body.healthDeclarationApplies===true;
      const medicalNote=clean(body.medicalNote,1600);
      if(!fullName||fullName.split(/\s+/).length<2)return Response.json({error:'Please enter your full name.'},{status:400});
      if(!email||!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))return Response.json({error:'Please enter a valid email address.'},{status:400});
      if(mobileKey(mobile).length<8)return Response.json({error:'Please enter a valid mobile number.'},{status:400});
      if(config.adults_only!==false&&body.ageConfirmed!==true)return Response.json({error:`Guest participation is currently for adults aged ${Number(config.minimum_age||18)} or over.`},{status:400});
      if(!['beginner','experienced'].includes(experience))return Response.json({error:'Please tell us whether you are a beginner or an experienced pickleball player.'},{status:400});
      const selected=options.sessions.find((s:any)=>s.id===sessionId);
      if(!selected)return Response.json({error:'Please choose a current Clare Pickleball session.'},{status:400});
      if(experience==='beginner'&&!selected.beginnerEligible)return Response.json({error:'That session is not available to beginner guests. Please choose one of the beginner options shown.'},{status:400});
      if(experience==='experienced'&&!selected.experiencedEligible)return Response.json({error:'That session is not available for guest requests.'},{status:400});
      if(selected.full){
        const alternative=options.sessions.find((s:any)=>s.id!==selected.id&&s.venueId===selected.venueId&&s.day===selected.day&&!s.full&&((experience==='beginner'&&s.beginnerEligible)||(experience==='experienced'&&s.experiencedEligible)));
        const status=selected.spondStatus==='waiting_list'?'full and Spond is taking a waiting list':'full';
        const suggestion=alternative?` The ${alternative.start}${alternative.end?`–${alternative.end}`:''} session at ${alternative.venueName} is currently available.`:'';
        return Response.json({error:`The ${selected.start}${selected.end?`–${selected.end}`:''} session at ${selected.venueName} is ${status}.${suggestion}`,code:'SESSION_FULL',alternativeSessionId:alternative?.id||''},{status:409});
      }
      if(experience==='experienced'&&config.require_home_club_for_experienced===true&&!homeClub)return Response.json({error:'Please enter the club you normally play with.'},{status:400});
      if(experience==='experienced'&&config.require_dupr_for_experienced===true&&!duprId)return Response.json({error:'Please enter your DUPR details, or enter “No DUPR” if you do not have one.'},{status:400});
      if(experience==='beginner'&&!sports.length)return Response.json({error:'Please tell us whether you have previously played any of the listed sports. You can choose more than one, or choose “None of these”.'},{status:400});
      if(!healthAnswered)return Response.json({error:'Please answer the guest health and medical screening question.'},{status:400});
      if(healthDeclarationApplies&&!medicalNote)return Response.json({error:'Please give brief details of the health, treatment, surgery, injury or other issue that may be relevant to the session host.'},{status:400});

      // Prevent duplicate applications by the same guest/session even when
      // they use another email address. Never treat a changed email as a new place.
      const priorSessionRequests=await base44.asServiceRole.entities.GuestBookingRequest.filter({tenant_id:club.tenant_id,club_id:club.id,preferred_session_key:sessionId},'-submitted_at',300);
      const duplicateIdentity=(priorSessionRequests||[]).find((r:any)=>['pending_approval','approved'].includes(String(r.status||''))
        &&nameKey(r.full_name||'')===nameKey(fullName)
        &&mobileKey(r.mobile||'')===mobileKey(mobile));
      if(duplicateIdentity)return Response.json({success:true,pending:true,message:'We already have a guest request for you at this session. Please contact the session host if you need to change your details. No new request was created.'});
      const existing=await base44.asServiceRole.entities.GuestBookingRequest.filter({tenant_id:club.tenant_id,club_id:club.id,email,status:'pending_approval',preferred_session_key:sessionId},'-submitted_at',10);
      if(existing?.[0])return Response.json({success:true,pending:true,requestToken:existing[0].request_token,message:'Your guest request is already awaiting club approval.'});

      const row=await base44.asServiceRole.entities.GuestBookingRequest.create({
        tenant_id:club.tenant_id,club_id:club.id,request_token:requestToken(),status:'pending_approval',source:'public_link',
        full_name:fullName,email,mobile,experience_level:experience,previous_sports:sports,sporting_background_note:sportingBackgroundNote||undefined,
        health_declaration_applies:healthDeclarationApplies,medical_note:medicalNote||undefined,
        preferred_venue_key:selected.venueId,preferred_session_key:selected.id,
        dupr_id:duprId,home_club:homeClub,submitted_at:new Date().toISOString(),admin_notes:`Requested ${selected.day} ${selected.start}${selected.end?'–'+selected.end:''} · ${selected.venueName}`,
      });
      try{await sendPendingApprovalEmail(base44,club,row,selected)}catch(error){console.error('guest approval email failed',error?.message||error)}
      try{await sendGuestRequestAcknowledgement(base44,club,row,selected)}catch(error){console.error('guest acknowledgement email failed',error?.message||error)}
      return Response.json({success:true,pending:true,requestToken:row.request_token,message:'Thanks. Your guest request has been sent to Clare Pickleball for approval. No payment has been taken. If approved, you will receive a private booking/payment link.'});
    }

    const user=await base44.auth.me();
    if(!user)return Response.json({error:'Unauthorized'},{status:401});
    const tenantId=clean(user.active_tenant_id,100),clubId=clean(user.active_club_id,100);
    if(!tenantId||!clubId)return Response.json({error:'Choose an active RallyHub club first.'},{status:400});
    if(user.role!=='admin'){
      if(user.approval_status!=='approved')return Response.json({error:'Club administrator approval required.'},{status:403});
      const grants=await base44.asServiceRole.entities.ClubUserAccess.filter({tenant_id:tenantId,club_id:clubId,user_id:user.id,status:'active',permission_bundle:'club_admin'},'-updated_date',20);
      const now=Date.now();
      if(!(grants||[]).some((g:any)=>(!g.starts_at||Date.parse(g.starts_at)<=now)&&(!g.ends_at||Date.parse(g.ends_at)>=now)))return Response.json({error:'Club administrator access required.'},{status:403});
    }
    const scope={tenant_id:tenantId,club_id:clubId};
    const approvalAction=action==='admin_approve'||action==='admin_approval_status';
    const club=approvalAction
      ? await scopedBookingRecord(base44.asServiceRole.entities.Club,clubId,{tenant_id:tenantId})
      : (await base44.asServiceRole.entities.Club.filter({id:clubId,tenant_id:tenantId},'-updated_date',5))?.[0];
    if(!club)return Response.json({error:'Active club not found.'},{status:404});

    if(action==='admin_spond_bindings'){
      const directory=await loadDirectory(base44,club.slug);
      const options=publicOptions(directory,await loadConfig(base44,tenantId,clubId));
      const sessions=options.sessions;
      const bindings=await base44.asServiceRole.entities.SpondSessionBinding.filter({tenant_id:tenantId,club_id:clubId,listing_slug:club.slug},'directory_session_key',100);
      return Response.json({success:true,listingSlug:club.slug,sessions,bindings:(bindings||[]).filter((b:any)=>sessions.some((s:any)=>s.id===b.directory_session_key))});
    }
    if(action==='admin_spond_bind'){
      const directory=await loadDirectory(base44,club.slug);
      const options=publicOptions(directory,await loadConfig(base44,tenantId,clubId));
      const session=options.sessions.find((s:any)=>s.id===clean(body.sessionId,150));
      if(!session)return Response.json({error:'Choose a valid configured club session.'},{status:400});
      const groupId=clean(body.groupId,150),eventId=clean(body.eventId,150);
      if(!groupId||!eventId)return Response.json({error:'Select the Spond group and event first.'},{status:400});
      const token=clean(body.spondToken,5000)||await spondLogin();
      if(!token)return Response.json({error:'Spond login required. Connect the authorised account first.'},{status:503});
      const q=new URLSearchParams({groupId,minStartTimestamp:new Date(Date.now()-86400000).toISOString(),maxStartTimestamp:new Date(Date.now()+60*86400000).toISOString(),max:'500',scheduled:'true'});
      const events=await spondGet(`/sponds?${q.toString()}`,token);
      const event=(Array.isArray(events)?events:[]).find((e:any)=>String(e.id)===eventId);
      if(!event||!event.startTimestamp)return Response.json({error:'Selected event is not accessible from the connected Spond group.'},{status:409});
      const localTime=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Dublin',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(event.startTimestamp));
      const localDay=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Dublin',weekday:'long'}).format(new Date(event.startTimestamp));
      if(localTime!==session.start||localDay!==session.day)return Response.json({error:'Selected Spond event does not match this RallyHub session weekday and time.'},{status:409});
      const existing=await base44.asServiceRole.entities.SpondSessionBinding.filter({tenant_id:tenantId,club_id:clubId,listing_slug:club.slug,directory_session_key:session.id},'-created_date',10);
      const payload={tenant_id:tenantId,club_id:clubId,listing_slug:club.slug,directory_session_key:session.id,spond_group_id:groupId,spond_event_id:eventId,spond_heading:clean(event.heading,200),active:true,last_verified_at:new Date().toISOString(),notes:'Guest Booking session binding; group, weekday, time and event heading verified.'};
      const saved=existing?.[0]?await base44.asServiceRole.entities.SpondSessionBinding.update(existing[0].id,payload):await base44.asServiceRole.entities.SpondSessionBinding.create(payload);
      return Response.json({success:true,binding:saved});
    }
    if(action==='admin_pending_count'){
      const pending=await base44.asServiceRole.entities.GuestBookingRequest.filter({tenant_id:tenantId,club_id:clubId,status:'pending_approval'},'-submitted_at',200);
      return Response.json({success:true,pendingCount:(pending||[]).length});
    }

    if(action==='admin_lifecycle'){
      // Read-only, club-scoped lifecycle inspection; no identity inference by name alone.
      const requestId=clean(body.requestId,100);
      if(!requestId)return Response.json({error:'Guest request ID required'},{status:400});
      const request=(await base44.asServiceRole.entities.GuestBookingRequest.filter({id:requestId,tenant_id:tenantId,club_id:clubId},'-submitted_at',1))?.[0];
      if(!request)return Response.json({error:'Guest request not found'},{status:404});
      const email=emailKey(request.email||''),phone=mobileKey(request.mobile||'');
      const bookingRows=request.approved_session_link_id?await base44.asServiceRole.entities.GuestSessionBooking.filter({tenant_id:tenantId,club_id:clubId,session_link_id:request.approved_session_link_id},'-registered_at',200):[];
      const booking=(bookingRows||[]).find((b:any)=>email&&emailKey(b.email||'')===email)||(bookingRows||[]).find((b:any)=>phone&&mobileKey(b.mobile||'')===phone);
      const personId=String(booking?.person_id||'');
      const [consents,memberships,attendance,payments,applications]=await Promise.all([
        personId?base44.asServiceRole.entities.ConsentRecord.filter({tenant_id:tenantId,club_id:clubId,person_id:personId},'-recorded_at',100):Promise.resolve([]),
        personId?base44.asServiceRole.entities.ClubMembership.filter({tenant_id:tenantId,club_id:clubId,person_id:personId},'-updated_date',30):Promise.resolve([]),
        booking?base44.asServiceRole.entities.GuestSessionAttendance.filter({tenant_id:tenantId,club_id:clubId,booking_id:booking.id},'-marked_at',20):Promise.resolve([]),
        booking?base44.asServiceRole.entities.PaymentRecord.filter({tenant_id:tenantId,club_id:clubId,purpose_type:'booking',purpose_id:booking.id},'-created_date',30):Promise.resolve([]),
        personId?base44.asServiceRole.entities.MembershipApplication.filter({tenant_id:tenantId,club_id:clubId,person_id:personId},'-submitted_at',30):Promise.resolve([])
      ]);
      return Response.json({success:true,requestId,booking:booking?{id:booking.id,status:booking.booking_status,paymentStatus:booking.payment_status,amount:booking.amount,paidAt:booking.paid_at||'',registeredAt:booking.registered_at||'',sessionId:booking.session_link_id}:null,consents:(consents||[]).filter((c:any)=>!c.guest_session_booking_id||c.guest_session_booking_id===booking?.id).map((c:any)=>({type:c.consent_type||c.document_type||'',accepted:c.accepted===true||c.consent_given===true||c.granted===true,version:c.document_version||c.consent_version||c.version||'',recordedAt:c.recorded_at||c.created_date||''})),attendance:(attendance||[]).map((a:any)=>({status:a.status,markedAt:a.marked_at||''})),payments:(payments||[]).map((p:any)=>({status:p.payment_status,amount:p.amount,refunded:p.amount_refunded||0,date:p.payment_date||'',provider:p.provider||''})),memberships:(memberships||[]).map((m:any)=>({status:m.membership_status,paymentStatus:m.payment_status,season:m.membership_season,memberId:m.member_id||''})),membershipApplications:(applications||[]).map((a:any)=>({status:a.status,paymentStatus:a.payment_status,submittedAt:a.submitted_at||''})),identityLinked:!!personId});
    }

    if(action==='admin_list'){
      const [requests,directory,sessionLinks,invites,bookings,membershipApps]=await Promise.all([
        base44.asServiceRole.entities.GuestBookingRequest.filter({tenant_id:tenantId,club_id:clubId},'-submitted_at',200),
        loadDirectory(base44,club.slug),
        base44.asServiceRole.entities.GuestSessionLink.filter({tenant_id:tenantId,club_id:clubId},'-created_at',300),
        base44.asServiceRole.entities.AccessInviteToken.filter({tenant_id:tenantId,club_id:clubId,purpose:'guest_booking'},'-created_at',500),
        base44.asServiceRole.entities.GuestSessionBooking.filter({tenant_id:tenantId,club_id:clubId},'-registered_at',500),
        base44.asServiceRole.entities.MembershipApplication.filter({tenant_id:tenantId,club_id:clubId},'-submitted_at',300),
      ]);
      const options=publicOptions(directory,await loadConfig(base44,tenantId,clubId));
      const sessionLinkById=new Map((sessionLinks||[]).map((s:any)=>[String(s.id),s]));
      const inviteByRequestId=new Map<string,any>();
      const nowMs=Date.now();
      for(const invite of invites||[]){
        const key=String(invite.access_request_id||'');
        if(key&&!inviteByRequestId.has(key)&&invite.status==='active'&&(!invite.expires_at||Date.parse(invite.expires_at)>nowMs))inviteByRequestId.set(key,invite);
      }
      const bookingBySessionAndEmail=new Map<string,any>();
      const bookingBySessionAndMobile=new Map<string,any>();
      for(const booking of bookings||[]){
        const sessionKey=String(booking.session_link_id||'');
        const email=emailKey(booking.email||''),mobile=mobileKey(booking.mobile||'');
        if(email&&!bookingBySessionAndEmail.has(sessionKey+':'+email))bookingBySessionAndEmail.set(sessionKey+':'+email,booking);
        if(mobile&&!bookingBySessionAndMobile.has(sessionKey+':'+mobile))bookingBySessionAndMobile.set(sessionKey+':'+mobile,booking);
      }
      const activeVenueByEmail=new Map((membershipApps||[]).filter((a:any)=>['paid','not_required'].includes(a.payment_status)&&a.primary_venue&&a.email).map((a:any)=>[emailKey(a.email),a.primary_venue]));
      return Response.json({success:true,requests:(requests||[]).map((r:any)=>{
        const s=options.sessions.find((x:any)=>x.id===r.preferred_session_key);
        const sessionKey=String(r.approved_session_link_id||'');
        const link=sessionLinkById.get(sessionKey);
        const booking=bookingBySessionAndEmail.get(sessionKey+':'+emailKey(r.email||''))||bookingBySessionAndMobile.get(sessionKey+':'+mobileKey(r.mobile||''));
        const invite=inviteByRequestId.get(String(r.id));
        return {id:r.id,status:r.status,fullName:r.full_name,email:r.email,mobile:r.mobile,experienceLevel:r.experience_level,previousSports:r.previous_sports||[],sportingBackgroundNote:r.sporting_background_note||'',healthDeclarationApplies:r.health_declaration_applies===true,medicalNote:r.medical_note||'',duprId:r.dupr_id||'',homeClub:r.home_club||'',sessionId:r.preferred_session_key,venueName:link?.venue_name||s?.venueName||r.preferred_venue_key,memberPrimaryVenue:activeVenueByEmail.get(emailKey(r.email||''))||'',day:link?.weekday||s?.day||'',start:link?.start_time||s?.start||'',end:link?.end_time||s?.end||'',nextDate:s?nextDateForDay(s.day,s.start,s.end):'',submittedAt:r.submitted_at,approvedAt:r.approved_at||'',approvedSessionLinkId:r.approved_session_link_id||'',approvedSessionDate:link?.session_date||'',privateInviteUrl:invite&&link?`https://rallyhub.ie/book/${encodeURIComponent(link.token)}?invite=${encodeURIComponent(invite.token)}`:'',inviteExpiresAt:invite?.expires_at||'',bookingId:booking?.id||'',bookingStatus:booking?.booking_status||'',paymentStatus:booking?.payment_status||'',amount:booking?.amount??link?.fee_amount??null,paymentMethod:booking?.payment_method||link?.payment_method||'',sumupCheckoutUrl:booking?.sumup_checkout_url||''};
      })});
    }

    if(action==='admin_edit_request'){
      const id=clean(body.requestId,100);
      const row=(await base44.asServiceRole.entities.GuestBookingRequest.filter({id,tenant_id:tenantId,club_id:clubId},'-submitted_at',5))?.[0];
      if(!row)return Response.json({error:'Guest request not found.'},{status:404});
      if(!['pending_approval','approved'].includes(row.status))return Response.json({error:'Only pending or approved guest requests can be edited.'},{status:409});
      const fields=body.fields||{};
      const allowed=['fullName','email','mobile','homeClub','duprId','sportingBackgroundNote'];
      if(Object.keys(fields).some(key=>!allowed.includes(key)))return Response.json({error:'Unsupported guest detail field.'},{status:400});
      const fullName=clean(fields.fullName??row.full_name,120);
      const email=emailKey(fields.email??row.email);
      const mobile=clean(fields.mobile??row.mobile,50);
      if(fullName.split(/\s+/).length<2)return Response.json({error:'Enter the guest full name.'},{status:400});
      if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))return Response.json({error:'Enter a valid email address.'},{status:400});
      if(mobileKey(mobile).length<8)return Response.json({error:'Enter a valid mobile number.'},{status:400});
      const restriction=await clubRestrictionCheck(base44,tenantId,clubId,{fullName,email,mobile});
      if(restriction!=='clear')return clubRestrictionResponse(restriction);
      const identityChanged=email!==emailKey(row.email)||mobile!==row.mobile||fullName!==row.full_name;
      if(row.status==='approved'&&identityChanged){
        const bookings=await base44.asServiceRole.entities.GuestSessionBooking.filter({tenant_id:tenantId,club_id:clubId,session_link_id:row.approved_session_link_id},'-registered_at',100);
        if((bookings||[]).some((b:any)=>emailKey(b.email||'')===emailKey(row.email)||mobileKey(b.mobile||'')===mobileKey(row.mobile))){
          return Response.json({error:'This guest has already completed a booking. Edit the booking record through the attendee workflow instead.'},{status:409});
        }
        const invites=await base44.asServiceRole.entities.AccessInviteToken.filter({tenant_id:tenantId,club_id:clubId,purpose:'guest_booking',access_request_id:row.id},'-created_at',100);
        for(const invite of invites||[]){
          if(invite.status==='active')await base44.asServiceRole.entities.AccessInviteToken.update(invite.id,{status:'revoked',revoked_at:new Date().toISOString(),notes:clean((invite.notes||'')+' · Revoked after guest identity correction',950)});
        }
      }
      const changes:any={};
      const updated={full_name:fullName,email,mobile,home_club:clean(fields.homeClub??row.home_club,180),dupr_id:clean(fields.duprId??row.dupr_id,100),sporting_background_note:clean(fields.sportingBackgroundNote??row.sporting_background_note,900)};
      for(const [key,value] of Object.entries(updated))if(String(row[key]||'')!==value)changes[key]={from:String(row[key]||''),to:value};
      if(!Object.keys(changes).length)return Response.json({success:true,unchanged:true});
      const audit={at:new Date().toISOString(),by:user.id,fields:Object.keys(changes)};
      await base44.asServiceRole.entities.GuestBookingRequest.update(row.id,{...updated,admin_notes:clean((row.admin_notes||'')+' | Admin edit '+JSON.stringify(audit),1900)});
      console.info('Guest request edited',{requestId:row.id,adminUserId:user.id,fields:Object.keys(changes),identityChanged});
      return Response.json({success:true,identityChanged,requiresResend:row.status==='approved'&&identityChanged});
    }

    if(action==='admin_private_link'){
      const id=clean(body.requestId,100);
      const sendEmail=body.sendEmail===true;
      const row=(await base44.asServiceRole.entities.GuestBookingRequest.filter({id,tenant_id:tenantId,club_id:clubId},'-submitted_at',5))?.[0];
      if(!row)return Response.json({error:'Guest request not found.'},{status:404});
      if(row.status!=='approved')return Response.json({error:'This guest request is not currently approved.'},{status:409});
      const restriction=await clubRestrictionCheck(base44,tenantId,clubId,{fullName:row.full_name,email:row.email,mobile:row.mobile});
      if(restriction!=='clear')return clubRestrictionResponse(restriction);
      const sessionLink=(await base44.asServiceRole.entities.GuestSessionLink.filter({id:row.approved_session_link_id,tenant_id:tenantId,club_id:clubId},'-created_at',5))?.[0];
      if(!sessionLink)return Response.json({error:'The approved session link is unavailable.'},{status:404});
      const currentInvites=await base44.asServiceRole.entities.AccessInviteToken.filter({tenant_id:tenantId,club_id:clubId,purpose:'guest_booking',access_request_id:row.id},'-created_at',20);
      const now=new Date();
      let invite=(currentInvites||[]).find((i:any)=>i.status==='active'&&emailKey(i.intended_email||'')===emailKey(row.email)&&mobileKey(i.intended_mobile||'')===mobileKey(row.mobile)&&(!i.expires_at||Date.parse(i.expires_at)>now.getTime()));
      if(!invite){
        invite=await base44.asServiceRole.entities.AccessInviteToken.create({tenant_id:tenantId,club_id:clubId,purpose:'guest_booking',token:inviteToken(),status:'active',session_link_id:sessionLink.id,access_request_id:row.id,intended_email:row.email,intended_mobile:row.mobile||'',intended_name:row.full_name,expires_at:new Date(now.getTime()+7*24*60*60*1000).toISOString(),created_by_user_id:user.id,created_at:now.toISOString(),notes:`Replacement private invite for approved guest request ${row.id}`});
      }
      const magicInviteUrl=`https://rallyhub.ie/book/${encodeURIComponent(sessionLink.token)}?invite=${encodeURIComponent(invite.token)}`;
      let emailSent=false;
      if(sendEmail){
        const {session,venue}=await sessionFromDirectory(base44,club,row.preferred_session_key);
        try{await sendApprovedGuestInvite(base44,club,row,session,venue,sessionLink.session_date,magicInviteUrl);emailSent=true}catch(e){console.error('approved guest resend email failed',e?.message||e)}
      }
      return Response.json({success:true,magicInviteUrl,emailSent,expiresAt:invite.expires_at,sessionDate:sessionLink.session_date,session:{day:sessionLink.weekday,start:sessionLink.start_time,end:sessionLink.end_time,venueName:sessionLink.venue_name}});
    }

    if(action==='admin_retract'){
      const id=clean(body.requestId,100);
      const reason=clean(body.reason||'Approval retracted by club.',500);
      const row=(await base44.asServiceRole.entities.GuestBookingRequest.filter({id,tenant_id:tenantId,club_id:clubId},'-submitted_at',5))?.[0];
      if(!row)return Response.json({error:'Guest request not found.'},{status:404});
      if(row.status!=='approved')return Response.json({error:'Only an approved guest request can be retracted.'},{status:409});
      const bookings=await base44.asServiceRole.entities.GuestSessionBooking.filter({tenant_id:tenantId,club_id:clubId,session_link_id:row.approved_session_link_id},'-registered_at',250);
      const booking=(bookings||[]).find((b:any)=>emailKey(b.email||'')===emailKey(row.email||'')||mobileKey(b.mobile||'')===mobileKey(row.mobile||''));
      if(booking&&['paid','partially_refunded','refunded'].includes(String(booking.payment_status||'').toLowerCase()))return Response.json({error:'This booking has financial history. Refund/cancel the payment before retracting the approval.'},{status:409});
      if(booking)await base44.asServiceRole.entities.GuestSessionBooking.update(booking.id,{booking_status:'cancelled',cancelled_at:new Date().toISOString(),admin_notes:`Approval retracted: ${reason}`});
      const invites=await base44.asServiceRole.entities.AccessInviteToken.filter({tenant_id:tenantId,club_id:clubId,purpose:'guest_booking',access_request_id:row.id},'-created_at',100);
      for(const invite of (invites||[]))if(invite.status==='active')await base44.asServiceRole.entities.AccessInviteToken.update(invite.id,{status:'revoked',revoked_at:new Date().toISOString(),notes:`${invite.notes||''} · Retracted: ${reason}`.slice(0,1000)});
      await base44.asServiceRole.entities.GuestBookingRequest.update(row.id,{status:'pending_approval',approved_session_link_id:'',approved_at:'',admin_notes:`Approval retracted ${new Date().toISOString()} · ${reason}`});
      return Response.json({success:true,retracted:true,bookingCancelled:!!booking,invitesRevoked:(invites||[]).filter((i:any)=>i.status==='active').length});
    }

    if(action==='admin_withdraw'){
      const id=clean(body.requestId,100);
      const row=(await base44.asServiceRole.entities.GuestBookingRequest.filter({id,tenant_id:tenantId,club_id:clubId},'-submitted_at',5))?.[0];
      if(!row)return Response.json({error:'Guest request not found.'},{status:404});
      if(row.status!=='pending_approval')return Response.json({error:'Only pending requests can be withdrawn.'},{status:409});
      const reason=clean(body.reason||'Guest no longer wishes to attend.',500);
      await base44.asServiceRole.entities.GuestBookingRequest.update(row.id,{
        status:'withdrawn',admin_notes:`Withdrawn by club ${new Date().toISOString()} · ${reason}`
      });
      return Response.json({success:true,withdrawn:true});
    }

    if(action==='admin_reject'){
      const id=clean(body.requestId,100);
      const row=(await base44.asServiceRole.entities.GuestBookingRequest.filter({id,tenant_id:tenantId,club_id:clubId},'-submitted_at',5))?.[0];
      if(!row)return Response.json({error:'Guest request not found.'},{status:404});
      await base44.asServiceRole.entities.GuestBookingRequest.update(row.id,{status:'rejected',rejected_at:new Date().toISOString(),admin_notes:clean(body.reason||'Guest request declined by club.',500)});
      return Response.json({success:true});
    }

    if(action==='admin_approval_status'){
      const id=clean(body.requestId,100);
      if(!id)return Response.json({error:'Guest request ID required.'},{status:400});
      const row=await scopedBookingRecord(base44.asServiceRole.entities.GuestBookingRequest,id,scope);
      if(!row)return Response.json({error:'Guest request not found.'},{status:404});
      const link=row.approved_session_link_id
        ? await scopedBookingRecord(base44.asServiceRole.entities.GuestSessionLink,row.approved_session_link_id,scope)
        : null;
      return Response.json({success:true,request:bookingApprovalProjection(row,link)},{headers:{'Cache-Control':'no-store'}});
    }

    if(action==='admin_approve'){
      approvalPhase='request';
      const id=clean(body.requestId,100);
      if(!id)return Response.json({error:'Guest request ID required.'},{status:400});
      const row=await scopedBookingRecord(base44.asServiceRole.entities.GuestBookingRequest,id,scope);
      if(!row)return Response.json({error:'Guest request not found.'},{status:404});
      if(row.status!=='pending_approval')return Response.json({error:'This guest request has already been decided.',code:'BOOKING_APPROVAL_DECIDED'},{status:409});
      approvalPhase='eligibility';
      const restriction=await clubRestrictionCheck(base44,tenantId,clubId,{fullName:row.full_name,email:row.email,mobile:row.mobile});
      if(restriction!=='clear')return clubRestrictionResponse(restriction);
      const approvedSessionKey=clean(body.sessionId||row.preferred_session_key,160);
      const {session,venue}=await sessionFromDirectory(base44,club,approvedSessionKey);
      const date=clean(body.sessionDate,20)||nextDateForDay(String(session.day||''),String(session.start||''),String(session.end||''));
      if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return Response.json({error:'RallyHub could not determine the next session date.'},{status:400});
      if(weekday(date)!==String(session.day||''))return Response.json({error:`That date is not a ${session.day}.`},{status:400});
      const todayIreland=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Dublin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
      if(date<todayIreland)return Response.json({error:'Choose today or a future session date.'},{status:400});
      // Doora-Barefield evenings are host-approved for experienced guests only.
      // They do not use the automated guest-release window used by daytime venues.
      const isDooraBarefield=/doora\s*[-–]?\s*barefield|st\.?\s*joseph'?s/i.test(String(venue.name||'')) || /\bdb-(?:mon|thu)-/i.test(String(session.id||''));
      const guestExperience=String(row.experience_level||'').toLowerCase();
      if(isDooraBarefield && guestExperience!=='experienced') return Response.json({error:'Doora-Barefield evening guest sessions are for experienced players only, subject to host approval.'},{status:409});
      // Recheck the current directory session rather than trusting an old request or
      // allowing a host to approve a session which is no longer guest-eligible.
      if(session.guestEligible===false)return Response.json({error:'This session is no longer accepting guest requests.'},{status:409});
      const allocationOpens=priorityOpening({...session,venueName:venue.name},date);
      if(!allocationOpens&&!isDooraBarefield)return Response.json({error:'Guest allocation schedule has not been configured for this venue.'},{status:409});
      if(allocationOpens && Date.now()<allocationOpens.getTime()){
        const warning=`Members have priority. Guest allocation opens ${allocationOpens.toLocaleString('en-IE',{timeZone:'Europe/Dublin',weekday:'long',hour:'2-digit',minute:'2-digit'})}.`;
        // An admin may explicitly override the timing gate for an individual guest.
        // The request must be repeated with an affirmative override; no silent bypass.
        if(body.overrideMemberPriority!==true)return Response.json({error:warning,overrideAvailable:true,warning},{status:409});
        console.info('Guest allocation priority override',{requestId:id,adminUserId:user.id,clubId,sessionKey:approvedSessionKey,date});
      }
      // Guest allocations are checked manually by the Clare club approver.
      // Do not require Spond event bindings or API availability for guest approval.
      // Member-priority timing and the other approval safeguards above remain enforced.
      const payment=/cash/i.test(String(session.paymentMethod||''))?'cash':'sumup';
      const price=Number(session.price||0)||(payment==='cash'?5:5.5);
      approvalPhase='session';
      let guestSession=(await base44.asServiceRole.entities.GuestSessionLink.filter({tenant_id:tenantId,club_id:clubId,session_date:date,start_time:String(session.start||''),venue_key:String(venue.id),active:true},'-created_at',10))?.[0];
      if(!guestSession){
        guestSession=await base44.asServiceRole.entities.GuestSessionLink.create({tenant_id:tenantId,club_id:clubId,token:sessionToken(),active:true,session_date:date,weekday:String(session.day||''),start_time:String(session.start||''),end_time:String(session.end||''),venue_key:String(venue.id),venue_name:String(venue.name||''),venue_address:String(venue.address||''),venue_eircode:String(venue.eircode||''),google_maps_url:String(venue.mapUrl||''),session_label:String(session.id),capacity:Number(session.capacity||0)||undefined,fee_amount:price,currency:'EUR',payment_method:payment,notification_email:emailKey(user.email||''),notification_name:clean(user.full_name||user.email||'',120),created_by_user_id:user.id,created_at:new Date().toISOString()});
      }
      const now=new Date();
      // Reuse a valid invite if an earlier attempt created it but failed before updating the request.
      approvalPhase='invite';
      const priorInvites=await base44.asServiceRole.entities.AccessInviteToken.filter({tenant_id:tenantId,club_id:clubId,purpose:'guest_booking',access_request_id:row.id,session_link_id:guestSession.id,status:'active'},'-created_at',20);
      const priorInvite=(priorInvites||[]).find((i:any)=>Date.parse(i.expires_at)>now.getTime()&&emailKey(i.intended_email)===emailKey(row.email)&&mobileKey(i.intended_mobile)===mobileKey(row.mobile));
      const invite=priorInvite||await base44.asServiceRole.entities.AccessInviteToken.create({tenant_id:tenantId,club_id:clubId,purpose:'guest_booking',token:inviteToken(),status:'active',session_link_id:guestSession.id,access_request_id:row.id,intended_email:row.email,intended_mobile:row.mobile||'',intended_name:row.full_name,expires_at:new Date(now.getTime()+7*24*60*60*1000).toISOString(),created_by_user_id:user.id,created_at:now.toISOString(),notes:`Approved guest request ${row.id} · bound to email and mobile where available`});
      approvalPhase='save';
      const patch={status:'approved',approved_at:now.toISOString(),approved_session_link_id:guestSession.id,preferred_session_key:String(session.id),preferred_venue_key:String(venue.id),admin_notes:`Approved for ${date} · ${session.day} ${session.start} · ${venue.name}`};
      const saved=await base44.asServiceRole.entities.GuestBookingRequest.updateMany(
        {...scope,id:row.id,status:'pending_approval',...(row.updated_date?{updated_date:row.updated_date}:{})},{$set:patch});
      if(saved?.updated!==1){
        // A concurrent decision may have won. Only revoke our newly created
        // invite, never one reused from a previous attempt.
        if(!priorInvite)await base44.asServiceRole.entities.AccessInviteToken.update(invite.id,{status:'revoked',revoked_at:new Date().toISOString()}).catch(()=>{});
        return Response.json({error:'The guest request changed before approval was saved.',code:'BOOKING_APPROVAL_DECIDED'},{status:409});
      }
      const magicInviteUrl=`https://rallyhub.ie/book/${encodeURIComponent(guestSession.token)}?invite=${encodeURIComponent(invite.token)}`;
      let emailSent=false;
      try{await sendApprovedGuestInvite(base44,club,row,session,venue,date,magicInviteUrl);emailSent=true}catch(e){console.error('approved guest invitation email failed',e?.message||e)}
      return Response.json({success:true,magicInviteUrl,expiresAt:invite.expires_at,sessionDate:date,emailSent,request:bookingApprovalProjection({...row,...patch},guestSession)});
    }

    return Response.json({error:'Invalid guest request action.'},{status:400});
  }catch(error){
    const retry=bookingApprovalRateLimitResponse(error);
    if(retry){
      console.warn('guestAccessJourney rate limited',{action,stage:action==='admin_approve'?approvalPhase:'read',retryAfter:retry.headers.get('Retry-After')});
      return retry;
    }
    console.error('guestAccessJourney failed',error?.message||error);
    const status=Number(error?.status||500);
    return Response.json({error:status===500?'Unable to process the guest request right now.':error?.message||'Unable to process the guest request.'},{status});
  }
});