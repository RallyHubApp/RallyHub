const KIND='rallyhub_social_tournival', EVENT=/^[a-f0-9]{32}$/, PAGE=20;
const response=(status,body)=>({status,body});
const valid=(r,now)=>r?.trial_kind===KIND&&r.rehearsal===false&&r.revoked===false&&Number.isSafeInteger(r.expiration_ms)&&r.expiration_ms>now&&typeof r.host_user_id==='string'&&!!r.host_user_id&&EVENT.test(r.event_slug);
const safeText=(v,fallback='')=>typeof v==='string'?v.slice(0,100):fallback;
const score=r=>r&&Number.isFinite(r.scoreA)&&Number.isFinite(r.scoreB)?{a:r.scoreA,b:r.scoreB}:null;
function project(row,host,detail){
 let state=null, unreadable=false;
 try{state=row.state_json?JSON.parse(row.state_json):null;if(state&&(!Array.isArray(state.waves)||!Array.isArray(state.ids)))throw Error('Invalid state');}
 catch{unreadable=true;state=null;}
 const waves=state?.waves??[], index=Number.isInteger(state?.index)?state.index:0, active=state?.current, rolling=state?.rollingQualification;
 const rollingMatches=Array.isArray(rolling?.matches)?rolling.matches:[];
 const scoreMap=new Map(rollingMatches.filter(m=>m.status==='completed'&&score(m.result)).map(m=>[m.id,m]));
 const playing=new Map(rollingMatches.filter(m=>m.status==='playing').map(m=>[m.id,m]));
 const cards=waves.map((wave,i)=>({title:safeText(wave.title,'Round '+(i+1)),courts:(wave.courts??[]).map(m=>{
  const partial=i===index?score(active?.savedScores?.[m.id]):null;
  const completed=scoreMap.get(m.id), running=playing.get(m.id), final=score(m.result)||score(completed?.result);
  return {court:completed?.completedCourt??running?.court??m.court,score:final||partial,status:final?'Confirmed':partial?'Saved':running||active&&i===index?'In play':'Not started'};
 })}));
 const all=cards.flatMap(w=>w.courts), saved=all.filter(m=>m.score).length;
 const confirmed=all.filter(m=>m.status==='Confirmed').length;
 const wave=cards[index], activeSaved=active&&wave?wave.courts.filter(m=>m.score).length:0;
 const stage=unreadable?'Data unavailable':!state?'Setup not complete':state.done?'Completed':state.pendingKnockout?'Awaiting knockout review':rolling?(rolling.closing?'Rolling qualification paused':'Rolling qualification in progress'):active?(wave?.courts.length&&activeSaved===wave.courts.length?'Scores saved; awaiting wave confirmation':active.pausedRemainingMs!=null?'Wave paused':'Wave started'):index>0?'Between waves':'No round started';
 const summary={event:row.event_slug,title:safeText(state?.settings?.name||row.title,'Untitled tournament'),host:safeText(host,'Host unavailable'),status:stage,players:state?.ids.length??0,courts:Number.isInteger(state?.effectiveCourts)?state.effectiveCourts:0,saved,confirmed,planned:all.length,round:rolling?'Rolling qualification':state?.done?null:wave?.title??null,revision:row.revision,updated:safeText(row.updated_date)};
 return detail?{...summary,waves:cards}:summary;
}
export function makeMonitor({listRows,findRow,hostNames,clock=Date.now}){
 return async function handle({user,body}){
  if(!user?.id)return response(401,{error:'Sign in to RallyHub.'});
  if(user.role!=='admin')return response(403,{error:'Super Admin access required.'});
  if(!body||typeof body!=='object'||Array.isArray(body))return response(400,{error:'Invalid request.'});
  const now=clock();
  if(body.action==='list'){
   if(Object.keys(body).some(k=>!['action','page'].includes(k)))return response(400,{error:'Invalid request.'});
   const page=body.page??0;
   if(!Number.isSafeInteger(page)||page<0||page>500)return response(400,{error:'Invalid page.'});
   const rows=await listRows(now,PAGE+1,page*PAGE);
   if(!Array.isArray(rows))throw Error('Unavailable');
   const events=rows.slice(0,PAGE).filter(r=>valid(r,now));
   const names=await hostNames([...new Set(events.map(r=>r.host_user_id))]);
   return response(200,{events:events.map(r=>project(r,names.get(r.host_user_id),false)),next:rows.length>PAGE&&page<500});
  }
  if(body.action==='detail'){
   if(Object.keys(body).some(k=>!['action','event'].includes(k))||!EVENT.test(typeof body.event==='string'?body.event:''))return response(400,{error:'Invalid event.'});
   const row=await findRow(body.event,now);
   if(!valid(row,now)||row.event_slug!==body.event)return response(404,{error:'Tournament unavailable.'});
   const names=await hostNames([row.host_user_id]);
   return response(200,{event:project(row,names.get(row.host_user_id),true)});
  }
  return response(400,{error:'Read-only monitoring supports list and detail only.'});
 };
}

