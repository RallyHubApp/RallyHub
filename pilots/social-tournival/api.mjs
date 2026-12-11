import {DEFAULT_SOCIAL,makeSocialSetup,startSocialWave,finishSocialWave,socialTable,socialPodium} from '../../src/lib/socialTournivalExperience.mjs';

const actions=new Set(['load','setup','start','finish','issue_player','player']);
const spec=['name','names','courts','games','knockoutPairs','format','minutes','start','end','prep','changeover','pointWave','medalWave'];
const slugOK=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
const tokenOK=v=>typeof v==='string'&&/^[a-f0-9]{48}$/.test(v);
const hex=bytes=>Array.from(bytes,v=>v.toString(16).padStart(2,'0')).join('');
export const newPlayerToken=()=>hex(crypto.getRandomValues(new Uint8Array(24)));
export async function hashPlayerToken(token){
 return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))));
}
const reply=(status,data)=>Response.json(data,{status,headers:{
 'cache-control':'private, no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff'
}});
const missing=()=>reply(404,{error:'This rehearsal link is unavailable.'});
const changed=()=>reply(409,{error:'This event changed. Reload before trying again.'});
const active=(row,time,field)=>!row.revoked&&Number.isSafeInteger(row[field])&&row[field]>time;
const isRecord=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const parseState=(row)=>row.state_json?JSON.parse(row.state_json):null;

// Only what a player needs. No account IDs, event/record IDs, setup settings,
// token hashes, result audit metadata, write capability or payment data.
export function playerProjection(state,title='Social Tournival'){
 if(!state)return {title,currentIndex:null,players:[],waves:[],standings:[],medals:[]};
 const aliases=new Map(state.ids.map((id,i)=>[id,'p'+(i+1)]));
 return {
  title:state.settings.name,
  currentIndex:state.current?state.index:null,
  players:state.ids.map(id=>({id:aliases.get(id),name:state.guests[id]})),
  waves:state.waves.map(({title,courts})=>({title,courts:courts.map(m=>({
   id:m.id,court:m.court,stage:m.stage,
   players:[...m.teamA,...m.teamB].map(id=>aliases.get(id)),
   teams:[m.teamA,m.teamB].map(ids=>ids.map(id=>state.guests[id])),
   ...(m.result?{result:{scoreA:m.result.scoreA,scoreB:m.result.scoreB,winner:m.result.winner,
    method:m.result.method}}:{})
  }))})),
  standings:socialTable(state).map(x=>({id:aliases.get(x.id),name:x.name,wins:x.wins,played:x.played})),
  medals:state.done?socialPodium(state):[],
 };
}
async function smallJSON(req){
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||''))return null;
 const stream=req.body?.getReader();
 if(!stream)return null;
 const decoder=new TextDecoder();let size=0,body='';
 try{
  for(;;){
   const {done,value}=await stream.read();if(done)break;
   size+=value.byteLength;
   if(size>24000){await stream.cancel();return null;}
   body+=decoder.decode(value,{stream:true});
  }
  const value=JSON.parse(body+decoder.decode());
  return isRecord(value)?value:null;
 }catch{return null;}
}
function setupInput(input,title){
 if(!isRecord(input))throw Error('Provide event setup.');
 const raw={...DEFAULT_SOCIAL,name:title,names:''};
 for(const k of spec)if(Object.hasOwn(input,k)){
  const value=input[k];
  if(typeof value!=='string'&&typeof value!=='number')throw Error('Check the setup values.');
  raw[k]=value;
 }
 if(typeof raw.name!=='string'||raw.name.length>90||typeof raw.names!=='string'||raw.names.length>800)
  throw Error('Check the event title and guest names.');
 return raw;
}
function waveScores(state,raw){
 if(!isRecord(raw))throw Error('Enter scores for the current wave.');
 const courts=state.waves[state.index]?.courts||[];
 if(Object.keys(raw).length!==courts.length||!courts.every(m=>Object.hasOwn(raw,m.id)&&isRecord(raw[m.id])))
  throw Error('Enter scores for each court in this wave.');
 return Object.fromEntries(courts.map(m=>{
  const {a,b,serving}=raw[m.id];
  if(!['string','number'].includes(typeof a)||!['string','number'].includes(typeof b)||
     !(serving===undefined||serving===''||serving==='A'||serving==='B'))throw Error('Check the score values.');
  return [m.id,{a,b,serving}];
 }));
}

// Only the function gets a service-role repository. No generic list endpoint.
export function makeHandler({authenticate,findHostEvent,findPlayerEvent,writeHostEvent,now=Date.now}){
 return async function handle(request){
  if(request.method!=='POST')return reply(405,{error:'Use POST.'});
  const body=await smallJSON(request);
  if(!body||!actions.has(body.action))return reply(400,{error:'Invalid rehearsal request.'});
  try{
   if(body.action==='player'){
    if(!tokenOK(body.token))return missing();
    const hash=await hashPlayerToken(body.token);
    const row=await findPlayerEvent(hash);
    if(!row||row.player_hash!==hash||!active(row,now(),'player_expires_ms'))return missing();
    return reply(200,{board:playerProjection(parseState(row),row.title)});
   }
   const user=await authenticate(request);
   if(!user?.id)return reply(401,{error:'Sign in to the invited RallyHub account.'});
   if(!slugOK(body.event))return missing();
   const row=await findHostEvent(body.event);
   if(!row||row.event_slug!==body.event||row.host_user_id!==user.id||!active(row,now(),'host_expires_ms'))return missing();
   const state=parseState(row);
   const safe=()=>({title:row.title,revision:row.revision,state});
   if(body.action==='load')return reply(200,safe());
   if(!Number.isSafeInteger(body.revision)||body.revision!==row.revision)return changed();
   let patch,next=state,playerToken=null;
   try{
    if(body.action==='issue_player'){
     if(!state)return reply(409,{error:'Create the draw before issuing a player link.'});
     playerToken=newPlayerToken();
     patch={player_hash:await hashPlayerToken(playerToken),player_expires_ms:row.host_expires_ms};
    }else{
     if(body.action==='setup'){
      if(state)return changed();
      next=makeSocialSetup(setupInput(body.settings,row.title),row.event_slug);
     }else{
      if(!state)return changed();
      if(body.action==='start'){
       if(!['string','number'].includes(typeof body.minutes))throw Error('Choose a wave duration.');
       next=startSocialWave(state,body.minutes,now());
      }
      if(body.action==='finish')next=finishSocialWave(state,waveScores(state,body.scores));
     }
     patch={state_json:JSON.stringify(next)};
    }
   }catch(error){return reply(422,{error:String(error?.message||'Check the event input.').slice(0,200)});}
   const revision=row.revision+1;
   if(!(await writeHostEvent(row,user.id,now(),{...patch,revision})))return changed();
   return reply(200,{title:row.title,revision,state:next,...(playerToken?{playerToken}:{})});
  }catch{return reply(503,{error:'The rehearsal service is temporarily unavailable.'});}
 };
}
