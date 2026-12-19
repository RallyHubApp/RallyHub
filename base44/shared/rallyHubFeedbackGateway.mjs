import {applyRallyHubPollAction} from './rallyHubPolls.mjs';
import {applyRallyHubSurveyAction} from './rallyHubSurvey.mjs';

const token=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,160}$/.test(v);
const res=(status,body)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});

/** Standalone Comms Centre service. Uses an independent storage namespace and
 * authoritative club membership resolver. No booking, payment, activity or
 * session roles, APIs, import dependencies, clock or database tables. */
export function createRallyHubFeedbackGateway({scope,authorize,backend,clock=Date.now}){
 if(scope?.mode!=='yellow'||![scope.tenantId,scope.clubId,scope.realm].every(token))
  throw Error('A private, server-owned communications scope is required.');
 const ref=JSON.stringify(['rallyhub-feedback',scope.tenantId,scope.clubId,scope.realm]);
 const place={type:'Club',id:scope.clubId};
 return async request=>{
  if(request.method!=='POST')return res(405,{success:false});
  try{
   const bodyText=await request.text();
   if(bodyText.length>12000)return res(413,{success:false});
   let body;
   try{body=JSON.parse(bodyText)}catch{return res(400,{success:false})}
   const [bucket,apply]=body?.action==='rallyhub_poll'?['polls',applyRallyHubPollAction]:
     body?.action==='rallyhub_survey'?['surveys',applyRallyHubSurveyAction]:[];
   if(!apply)return res(400,{success:false});
   const auth=await authorize(request,scope);
   if(auth?.authenticated!==true||auth.tenantId!==scope.tenantId||auth.clubId!==scope.clubId||!token(auth.accountId)||
      !Array.isArray(auth.audiencePersonIds))return res(403,{success:false,error:'Verified club access is required.'});
   const eligible=new Set(auth.audiencePersonIds.filter(token));
   const canVote=auth.canVote===true&&token(auth.personId)&&eligible.has(auth.personId);
   const gate={accountId:auth.accountId,personId:canVote?auth.personId:null,eligible,canManage:auth.canManageFeedback===true,canVote};
   const output=backend.transact(ref,state=>{
    const data=state??{polls:{},surveys:{}};
    const {next,...value}=apply(data[bucket],{scope,place,gate,input:body,now:clock()});
    return next?{next:{...data,[bucket]:{...data[bucket],[next.id]:next}},value}:{value};
   });
   if(output.status==='not_available')return res(404,{success:false,error:'This item is not available.'});
   if(output.status==='conflict')return res(409,{success:false,error:'This item changed. Check the latest details.'});
   return res(200,{success:true,...output});
  }catch{return res(503,{success:false,error:'Could not verify the saved response.'})}
 };
}
