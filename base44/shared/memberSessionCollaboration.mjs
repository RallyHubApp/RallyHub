const token=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(v);
const clean=(value,max)=>typeof value==='string'?value.trim().replace(/[\x00-\x09\x0B-\x1F\x7F]/g,'').slice(0,max):'';
const own=(o,k)=>Object.hasOwn(o,k)?o[k]:null;
const audienceStatus=Object.freeze({
 all:['invited','confirmed','waiting','offered','payment_due','payment_review','declined'],
 unanswered:['invited'],booked:['confirmed'],waiting:['waiting','offered'],unpaid:['payment_due','payment_review'],
});
export const HOST_NOTICE_AUDIENCES=Object.keys(audienceStatus);
export function hostNoticeTargets(session,audience,selected=[],now){
 const chosen=Array.isArray(selected)?[...new Set(selected.filter(token))]:[];
 const allowed=Object.hasOwn(audienceStatus,audience)?audienceStatus[audience]:audience==='selected'?audienceStatus.all:[];
 const eligible=new Set(session.eligiblePersonIds??[]);
 return Object.values(session.rows??{}).filter(r=>eligible.has(r.personId)&&allowed.includes(r.status)&&
  (audience!=='selected'||chosen.includes(r.personId))&&
  (r.status!=='offered'||r.expiresAt>now)).map(r=>r.personId).sort();
}
export function planHostSessionMessage(session,input,{accountId,now}){
 if(!session?.active||session.cancelled||!token(accountId)||!token(input?.operationId)||
    !Number.isSafeInteger(now)||now<session.updatedAt||now>=session.startsAt||
    !['announcement','reminder'].includes(input.kind))return {status:'not_available'};
 const op=JSON.stringify(['host-message',accountId,input.operationId]);
 if(session.processed.includes(op))return {status:'already_queued'};
 if(input.revision!==session.revision)return {status:'conflict'};
 const messageText=clean(input.messageText,750);
 if(!messageText)return {status:'message_required'};
 const recipients=hostNoticeTargets(session,input.audience,input.selected,now);
 if(!recipients.length)return {status:'no_recipients'};
 const noticeKind=input.kind==='reminder'?'host_targeted_reminder':'host_targeted_announcement';
 const next=structuredClone(session);
 const recipientKeys=new Set(next.outbox.map(n=>n.key));
 for(const personId of recipients){
  const key=JSON.stringify([session.id,personId,noticeKind,op]);
  if(!recipientKeys.has(key))next.outbox.push({key,personId,kind:noticeKind,sessionId:session.id,messageText,audience:input.audience,authoredBy:accountId});
 }
 next.updatedAt=now;next.processed.push(op);next.revision++;
 return {status:'queued',count:recipients.length,next};
}
export function discussionAvailable(session,personId){
 const r=personId&&own(session?.rows??{},personId);
 return r&&session.active&&!session.cancelled&&session.eligiblePersonIds?.includes(personId)&&
  audienceStatus.all.includes(r.status);
}
export function addSessionComment(session,input,{accountId,displayName,now}){
 if(!session?.active||session.cancelled||!token(accountId)||!token(input?.operationId)||
    !Number.isSafeInteger(now)||now>session.startsAt+7*86400000)return {status:'not_available'};
 const text=clean(input.text,500);
 if(!text)return {status:'message_required'};
 const entries=session.comments??[], key=JSON.stringify([accountId,input.operationId]);
 if(entries.some(c=>c.key===key))return {status:'already_saved'};
 if(entries.length>=250)return {status:'discussion_full'};
 if(entries.some(c=>c.authorId===accountId&&now-c.at<1500))return {status:'please_wait'};
 const next={...session,comments:[...entries,{key,authorId:accountId,displayName:clean(displayName,100)||'Club participant',text,at:now}],
  revision:session.revision+1,updatedAt:Math.max(now,session.updatedAt??0)};
 return {status:'saved',next};
}
