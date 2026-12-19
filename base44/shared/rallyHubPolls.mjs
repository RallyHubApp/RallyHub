const token=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(v);
const text=(v,max)=>typeof v==='string'?v.trim().replace(/[\x00-\x1F\x7F]/g,'').slice(0,max):'';
const own=(o,k)=>Object.hasOwn(o,k)?o[k]:null;
const visibility=new Set(['admins_only','after_vote','live','closed_only']);
const sameScope=(p,s)=>p.tenant_id===s.tenantId&&p.club_id===s.clubId;
const samePlace=(p,place)=>p.source_module===place.type&&p.source_record_id===place.id;
const compatible=(p,gate)=>gate.canManage||gate.canVote&&gate.eligible.has(gate.personId)&&p.recipient_person_ids.includes(gate.personId);
const keyFor=personId=>JSON.stringify([personId]);
function viewStatus(p,now){
 return p.status==='open'&&p.closes_at!=null&&now>=p.closes_at?'closed':p.status;
}
const one=p=>p.questions[0];
function view(p,gate,now){
 const ownVote=gate.personId?own(p.ballots,keyFor(gate.personId)):null;
 const status=viewStatus(p,now);
 const results=gate.canManage||p.results_visibility==='live'||
  (p.results_visibility==='after_vote'&&ownVote?.answers?.length>0)||
  (p.results_visibility==='closed_only'&&status==='closed');
 const q=one(p), options=q.options.map(o=>({id:o.id,label:o.label}));
 const ballots=Object.values(p.ballots).filter(b=>b.answers.length>0);
 return {
  id:p.id,title:p.title,status,revision:p.revision,closesAt:p.closes_at,
  selectMultiple:q.type==='multiple_choice',resultsVisibility:p.results_visibility,options,
  selected:ownVote?.answers??[],ballotRevision:ownVote?.revision??0,
  canVote:status==='open'&&gate.canVote&&gate.eligible.has(gate.personId)&&p.recipient_person_ids.includes(gate.personId),
  canManage:gate.canManage,
  ...(results?{results:{voters:ballots.length,counts:options.map(o=>({id:o.id,votes:ballots.filter(b=>b.answers.includes(o.id)).length}))}}:{}),
 };
}
function draft(scope,place,input,gate,now){
 const title=text(input.title,180);
 const options=Array.isArray(input.options)?input.options.map(v=>text(v,100)):[];
 const distinct=new Set(options.map(v=>v.normalize('NFKC').toLocaleLowerCase('en')));
 if(!title||options.length<2||options.length>12||options.some(v=>!v)||distinct.size!==options.length||
    typeof input.multiple!=='boolean'||!visibility.has(input.resultsVisibility)||
    (input.closesAt!=null&&(!Number.isSafeInteger(input.closesAt)||input.closesAt<=now)))return null;
 return {id:input.operationId,tenant_id:scope.tenantId,club_id:scope.clubId,source_module:place.type,source_record_id:place.id,
  title,poll_type:'poll',questions:[{id:'q1',label:title,type:input.multiple?'multiple_choice':'single_choice',
   options:options.map((label,i)=>({id:'o'+(i+1),label}))}],results_visibility:input.resultsVisibility,
  allow_multiple_submissions:false,created_by_user_id:gate.accountId,status:'draft',closes_at:input.closesAt??null,
  created_at:now,opened_at:null,recipient_person_ids:[],revision:0,ballots:{},operations:[]};
}
/** Neutral Communications poll logic. Hosts/adapters resolve a non-public
 * tenant/club/source and a trusted current audience. No sport rules, public
 * token access, email, or writes to managed Base44 entities are embedded. */
export function applyRallyHubPollAction(polls,{scope,place,gate,input,now}){
 if(![scope?.tenantId,scope?.clubId,place?.type,place?.id,gate?.accountId].every(token)||
    !Number.isSafeInteger(now)||!(gate.canManage||gate.canVote)||!(gate.eligible instanceof Set))return {status:'not_available'};
 const owned=Object.values(polls).filter(p=>sameScope(p,scope)&&samePlace(p,place));
 if(input.type==='list'){
  return {status:'ok',polls:owned.filter(p=>compatible(p,gate)&&(gate.canManage||p.status!=='draft'))
   .map(p=>view(p,gate,now)).sort((a,b)=>a.title.localeCompare(b.title,'en-IE',{sensitivity:'base'}))};
 }
 if(!token(input.operationId))return {status:'not_available'};
 if(input.type==='create'){
  if(!gate.canManage)return {status:'not_available'};
  const previous=own(polls,input.operationId);
  if(previous)return sameScope(previous,scope)&&samePlace(previous,place)&&previous.created_by_user_id===gate.accountId
   ?{status:'already_saved',poll:view(previous,gate,now)}:{status:'not_available'};
  if(owned.length>=100)return {status:'limit_reached'};
  const p=draft(scope,place,input,gate,now);
  return p?{status:'saved',next:p,poll:view(p,gate,now)}:{status:'invalid_poll'};
 }
 const current=token(input.pollId)?own(polls,input.pollId):null;
 if(!current||!sameScope(current,scope)||!samePlace(current,place)||!compatible(current,gate))return {status:'not_available'};
 const p=structuredClone(current);
 const op=JSON.stringify([gate.accountId,input.type,input.operationId]);
 if(p.operations.includes(op))return {status:'already_saved',poll:view(p,gate,now)};
 if(input.type==='open'||input.type==='close'){
  if(!gate.canManage)return {status:'not_available'};
  if(input.revision!==p.revision)return {status:'conflict'};
  if(input.type==='open'){
   if(p.status!=='draft'||viewStatus({...p,status:'open'},now)!=='open'||gate.eligible.size===0)return {status:'cannot_open'};
   p.recipient_person_ids=[...gate.eligible].filter(token).sort();p.opened_at=now;p.status='open';
  }else{
   if(p.status!=='open')return {status:'not_available'};
   p.status='closed';
  }
 }else if(input.type==='vote'){
  if(!gate.canVote||!token(gate.personId)||!gate.eligible.has(gate.personId)||!p.recipient_person_ids.includes(gate.personId)||
     viewStatus(p,now)!=='open')return {status:'not_available'};
  const person=keyFor(gate.personId), prior=own(p.ballots,person);
  if(input.ballotRevision!==(prior?.revision??0))return {status:'conflict'};
  const q=one(p);
  const known=new Set(q.options.map(o=>o.id));
  const selected=input.selected;
  if(!Array.isArray(selected)||selected.length>q.options.length||selected.some(v=>!known.has(v))||
     new Set(selected).size!==selected.length||(q.type==='single_choice'&&selected.length>1))return {status:'invalid_vote'};
  if(!selected.length&&!prior?.answers.length)return {status:'already_saved',poll:view(p,gate,now)};
  p.ballots[person]={answers:[...selected],revision:(prior?.revision??0)+1,submitted_at:now};
 }else return {status:'not_available'};
 p.operations.push(op);p.revision++;
 return {status:'saved',next:p,poll:view(p,gate,now)};
}
