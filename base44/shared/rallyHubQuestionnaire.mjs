const token=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(v);
const text=(v,max)=>typeof v==='string'?v.trim().replace(/[\x00-\x09\x0B-\x1F\x7F]/g,'').slice(0,max):'';
const own=(o,k)=>Object.hasOwn(o,k)?o[k]:null;
const radio=new Set(['single_choice','multiple_choice']);
const types=new Set([...radio,'text']);
function questions(raw,kind){
 if(!Array.isArray(raw)||raw.length<1||raw.length>12)return null;
 const result=[];
 for(const [i,q] of raw.entries()){
  const label=text(q?.label,180);
  if(!label||!types.has(q.type)||(kind==='poll'&&q.type==='text'))return null;
  let options=[];
  if(radio.has(q.type)){
   if(!Array.isArray(q.options))return null;
   const cleaned=q.options.map(v=>text(v,100));
   if(cleaned.length<2||cleaned.length>12||cleaned.some(v=>!v)||new Set(cleaned.map(v=>v.normalize('NFKC').toLowerCase())).size!==cleaned.length)return null;
   options=cleaned.map((s,o)=>({id:'o'+(o+1),label:s}));
  }
  result.push({id:'q'+(i+1),label,type:q.type,required:q.required!==false,options});
 }
 return result;
}
const matches=(p,s)=>p.tenant_id===s.tenantId&&p.club_id===s.clubId;
const current=(p,now)=>p.status==='open'&&p.closes_at!=null&&now>=p.closes_at?'closed':p.status;
const canAnswer=(p,g)=>g.canVote&&g.eligible.has(g.personId)&&p.recipient_person_ids.includes(g.personId);
const ballotKey=id=>JSON.stringify([id]);
const questionnaireId=(kind,id)=>kind+':'+id;
function project(p,g,now){
 const ownBallot=g.personId?own(p.ballots,ballotKey(g.personId)):null;
 const status=current(p,now);
 const ballots=Object.values(p.ballots).filter(b=>b.active===true);
 const results=g.canManage||(p.results_visibility==='closed_only'&&status==='closed')||
  (p.poll_type==='poll'&&(p.results_visibility==='live'||
    (p.results_visibility==='after_vote'&&ownBallot?.active===true)));
 const percent=(n,total)=>total?Math.round(n*1000/total)/10:0;
 const metrics=results?{
  invited:p.recipient_person_ids.length,responses:ballots.length,
  completionRate:percent(ballots.length,p.recipient_person_ids.length),
  questions:p.questions.map(q=>{
   const answered=ballots.filter(b=>Object.hasOwn(b.answers,q.id));
   const summary={id:q.id,answered:answered.length,skipped:ballots.length-answered.length};
   if(q.type==='text')return {...summary,...(g.canManage?{
    written:answered.map(b=>b.answers[q.id]).sort((a,b)=>a.localeCompare(b)),
   }:{})};
   const counts=q.options.map(o=>{
    const votes=answered.filter(b=>b.answers[q.id].includes(o.id)).length;
    return {id:o.id,votes,percent:percent(votes,answered.length)};
   });
   return {...summary,counts};
  }),
 }:undefined;
 return {id:p.id,title:p.title,kind:p.poll_type,status,revision:p.revision,closesAt:p.closes_at,questions:p.questions,
  resultsVisibility:p.results_visibility,canManage:g.canManage,canAnswer:status==='open'&&canAnswer(p,g),
  submitted:ownBallot?.active===true,answers:ownBallot?.answers??{},ballotRevision:ownBallot?.revision??0,
  ...(metrics?{results:metrics}:{}),
 };
}
function validateAnswers(input,p){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).some(k=>!p.questions.some(q=>q.id===k)))return null;
 const result={};
 for(const q of p.questions){
  const v=own(input,q.id);
  if(q.type==='text'){
   if(v!=null&&typeof v!=='string')return null;
   const cleaned=text(v,750);
   if(q.required&&!cleaned)return null;
   if(cleaned)result[q.id]=cleaned;
  }else{
   if(v!=null&&(!Array.isArray(v)||v.length>q.options.length||v.some(x=>!q.options.some(o=>o.id===x))||new Set(v).size!==v.length||
      (q.type==='single_choice'&&v.length>1)))return null;
   if(q.required&&!v?.length)return null;
   if(v?.length)result[q.id]=[...v];
  }
 }
 return result;
}
/** Shared standalone poll/survey engine. Polls use choice questions only.
 * Surveys additionally accept text and expose aggregate response metrics. */
export function applyRallyHubQuestionnaire(items,{scope,gate,input,now,kind}){
 if(!['poll','survey'].includes(kind))return {status:'not_available'};
 if(![scope?.tenantId,scope?.clubId,gate?.accountId].every(token)||!Number.isSafeInteger(now)||
    !(gate.canManage||gate.canVote)||!(gate.eligible instanceof Set))return {status:'not_available'};
 const owned=Object.values(items).filter(p=>matches(p,scope)&&p.poll_type===kind);
 if(input.type==='list'){
  return {status:'ok',items:owned.filter(p=>gate.canManage||(p.status!=='draft'&&canAnswer(p,gate)))
   .map(p=>project(p,gate,now)).sort((a,b)=>a.title.localeCompare(b.title,'en-IE',{sensitivity:'base'}))};
 }
 if(!token(input.operationId))return {status:'not_available'};
 if(input.type==='create'){
  if(!gate.canManage)return {status:'not_available'};
  const previous=own(items,questionnaireId(kind,input.operationId));
  if(previous)return matches(previous,scope)&&previous.created_by_user_id===gate.accountId
   ?{status:'already_saved',item:project(previous,gate,now)}:{status:'not_available'};
  if(owned.length>=100)return {status:'limit_reached'};
  const all=questions(input.questions,kind), title=text(input.title,180);
  const vis=kind==='poll'?['admins_only','closed_only','after_vote','live']:['admins_only','closed_only'];
  if(!title||!all||!vis.includes(input.resultsVisibility)||
    (input.closesAt!=null&&(!Number.isSafeInteger(input.closesAt)||input.closesAt<=now)))return {status:'invalid_questions'};
  const next={id:questionnaireId(kind,input.operationId),tenant_id:scope.tenantId,club_id:scope.clubId,source_module:'Club',
   title,questions:all,created_by_user_id:gate.accountId,created_at:now,
   results_visibility:input.resultsVisibility,poll_type:kind,allow_multiple_submissions:false,closes_at:input.closesAt??null,
   status:'draft',revision:0,ballots:{},operations:[],recipient_person_ids:[]};
  return {status:'saved',next,item:project(next,gate,now)};
 }
 const p0=typeof input.itemId==='string'&&input.itemId.startsWith(kind+':')?own(items,input.itemId):null;
 if(!p0||!matches(p0,scope)||!(gate.canManage||canAnswer(p0,gate)))return {status:'not_available'};
 const p=structuredClone(p0), op=JSON.stringify([gate.accountId,input.type,input.operationId]);
 if(p.operations.includes(op))return {status:'already_saved',item:project(p,gate,now)};
 if(input.type==='open'||input.type==='close'){
  if(!gate.canManage)return {status:'not_available'};
  if(input.revision!==p.revision)return {status:'conflict'};
  if(input.type==='open'){
   if(p.status!=='draft'||current({...p,status:'open'},now)!=='open'||gate.eligible.size===0)return {status:'cannot_open'};
   p.recipient_person_ids=[...gate.eligible].filter(token).sort();p.opened_at=now;p.status='open';
  }else{
   if(p.status!=='open')return {status:'not_available'};
   p.status='closed';
  }
 }else if(input.type==='answer'||input.type==='withdraw'){
  if(!canAnswer(p,gate)||current(p,now)!=='open')return {status:'not_available'};
  const person=ballotKey(gate.personId), prior=own(p.ballots,person);
  if(input.ballotRevision!==(prior?.revision??0))return {status:'conflict'};
  const isAnswer=input.type==='answer', answers=isAnswer?validateAnswers(input.answers,p):{};
  if(!answers)return {status:'invalid_answers'};
  if(!isAnswer&&!prior?.active)return {status:'already_saved',item:project(p,gate,now)};
  p.ballots[person]={active:isAnswer,answers,revision:(prior?.revision??0)+1,submitted_at:now};
 }else return {status:'not_available'};
 p.operations.push(op);p.revision++;
 return {status:'saved',next:p,item:project(p,gate,now)};
}
