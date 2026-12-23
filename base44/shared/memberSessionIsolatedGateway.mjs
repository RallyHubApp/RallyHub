import {createVerifiedMemberSessionAdapter} from './verifiedMemberSessionAdapter.mjs';

const token=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(v);
const result=(status,body)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

// No Base44 managed endpoint is mounted. A host must inject a platform-auth
// resolver and server-owned scope. There is no client-supplied role or realm.
export function createMemberSessionIsolatedGateway({scope,authenticate,store,startCheckout,clock=Date.now}){
 if(scope?.mode!=='yellow'||![scope.tenantId,scope.clubId,scope.rehearsalId,scope.season].every(token))
  throw Error('A server-owned Yellow scope is required.');
 return async(request)=>{
  if(request.method!=='POST')return result(405,{success:false});
  try{
   const who=await authenticate(request);
   if(who?.authenticated!==true||!token(who.accountId)||who.tenantId!==scope.tenantId||who.clubId!==scope.clubId)
    return result(403,{success:false,error:'Verified access is required.'});
   const text=await request.text();
   if(text.length>4000)return result(413,{success:false});
   let body;
   try{body=JSON.parse(text)}catch{return result(400,{success:false});}
   if(body?.action==='host_roster'&&token(body.activityId)){
    const roster=await store.readAssignedHost(scope,who.accountId,body.activityId);
    return roster?result(200,{success:true,roster}):result(404,{success:false,error:'Session is not available.'});
   }
   if(body?.action==='host_change_capacity'){
    const {sessionId,revision,operationId,capacity,reason}=body;
    const outcome=store.changeCapacity(scope,who.accountId,{sessionId,revision,operationId,capacity,reason});
    const status=outcome.status==='conflict'?409:outcome.status==='not_available'?404:200;
    return result(status,{success:status===200,...outcome});
   }
   if(body?.action==='host_invite_member'||body?.action==='host_attendance'){
    const {sessionId,personId,revision,operationId,attendanceStatus}=body;
    const outcome=store.changeHostRoster(scope,who.accountId,{sessionId,personId,revision,operationId,attendanceStatus,
     type:body.action==='host_invite_member'?'invite':'attendance'});
    if(outcome.status==='not_available')return result(404,{success:false,error:'Session action is not available.'});
    if(outcome.status==='conflict')return result(409,{success:false,error:'The booking has changed. Check its current status.'});
    return result(200,{success:true,...outcome});
   }
   if(['host_guest_requests','host_stage_guest','host_cancel_booking'].includes(body?.action)){
    const {sessionId,guestRequestId,revision,operationId,personId,confirmAtMemberRequest,reason}=body;
    const outcome=body.action==='host_cancel_booking'?store.hostCancelBooking(scope,who.accountId,{
     sessionId,revision,operationId,personId,confirmAtMemberRequest,reason,
    }):store.guestHandoff(scope,who.accountId,{sessionId,guestRequestId,revision,type:body.action==='host_guest_requests'?'read':'stage'});
    if(outcome.status==='not_available')return result(404,{success:false,error:'Session action is not available.'});
    if(outcome.status==='conflict')return result(409,{success:false,error:'The booking has changed. Check its current status.'});
    return result(200,{success:true,...outcome});
   }
   if(['session_tasks','session_change_task','sport_roster','sport_stage_roster'].includes(body?.action)){
    const {sessionId,revision,operationId,type,taskId,title,capacity}=body;
    const outcome=body.action.startsWith('sport_')?store.sportingRoster(scope,who.accountId,{
     sessionId,revision,type:body.action==='sport_roster'?'read':'stage',
    }):store.volunteerTasks(scope,who.accountId,{
     sessionId,revision,operationId,type:body.action==='session_tasks'?'read':type,taskId,title,capacity,
    });
    if(outcome.status==='not_available')return result(404,{success:false,error:'Session action is not available.'});
    if(outcome.status==='conflict')return result(409,{success:false,error:'The booking has changed. Check its current status.'});
    return result(200,{success:true,...outcome});
   }
   if(['host_queue_message','session_comments','session_post_comment'].includes(body?.action)){
    const {sessionId,revision,operationId,kind,audience,selected,messageText,text}=body;
    const outcome=body.action==='host_queue_message'?store.queueHostMessage(scope,who.accountId,{
     sessionId,revision,operationId,kind,audience,selected,messageText,
    }):store.discussion(scope,who.accountId,{sessionId,operationId,text,type:body.action==='session_comments'?'read':'post'});
    if(outcome.status==='not_available')return result(404,{success:false,error:'Session action is not available.'});
    if(outcome.status==='conflict')return result(409,{success:false,error:'The booking has changed. Check its current status.'});
    return result(200,{success:true,...outcome});
   }
   if(body?.action==='host_override_booking'){
    const {sessionId,personId,revision,operationId,decision,reason}=body;
    const outcome=store.overrideBooking(scope,who.accountId,{sessionId,personId,revision,operationId,decision,reason});
    const status=outcome.status==='conflict'?409:outcome.status==='not_available'?404:200;
    return result(status,{success:status===200,...outcome});
   }
   if(body?.action==='request_refund_review'){
    const {sessionId,personId,revision}=body;
    const review=store.queueRefundReview(scope,who.accountId,{sessionId,personId,revision});
    if(review.status==='not_available')return result(404,{success:false,error:'Session is not available.'});
    if(review.status==='conflict')return result(409,{success:false,error:'The booking has changed. Check its current status.'});
    return result(200,{success:true,...review});
   }
   const api=createVerifiedMemberSessionAdapter({ports:store.memberPorts(scope,who.accountId),clock,startCheckout});
   if(body?.action==='my_sessions'){
    const sessions=(await api.calendar()).map(s=>({...s,volunteerAvailable:!s.existingBookingOnly&&
     ['invited','confirmed','waiting','offered','payment_due','payment_review','declined'].includes(s.status),discussionAvailable:!s.existingBookingOnly&&
     ['invited','confirmed','waiting','offered','payment_due','payment_review','declined'].includes(s.status),checkoutAvailable:typeof startCheckout==='function'&&s.status==='payment_due'&&
     !s.existingBookingOnly&&!s.cancelRequested&&Number.isSafeInteger(s.paymentExpiresAt)}));
    return result(200,{success:true,sessions});
   }
   if(body?.action==='respond'){
    const {id,revision,type,operationId}=body;
    return result(200,{success:true,...await api.respond(undefined,{id,revision,type,operationId})});
   }
   if(body?.action==='checkout'){
    const {id,revision}=body;
    return result(200,{success:true,...await api.checkout(undefined,{id,revision})});
   }
   return result(400,{success:false});
  }catch(error){
   const status=[403,404,409].includes(error?.status)?error.status:503;
   return result(status,{success:false,error:{403:'Verified membership is required.',404:'Session is not available.',
    409:'The booking has changed. Check its current status.',503:'Booking status could not be verified.'}[status]});
  }
 };
}