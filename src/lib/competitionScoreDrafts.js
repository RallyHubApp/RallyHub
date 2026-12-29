import {validateTournivalScore} from './tournivalEngine.js';
const snapshot=m=>JSON.stringify([m.id,m.round,m.team1_player_ids,m.team2_player_ids]);
const blank=()=>({a:'',b:'',serving:'',queued:false});
export function draftFor(drafts,m){const d=drafts[m.id];return d&&d.fixture===snapshot(m)?d:blank();}
export function editDraft(drafts,m,patch){
 const d=draftFor(drafts,m),next={...d,...patch,fixture:snapshot(m)};
 return {...drafts,[m.id]:next};
}
export function readyScores(drafts,state,{queuedOnly=false}={}){
 if(!state||state.sportingHold||state.status==='Completed')return [];
 return state.matches.filter(m=>m.status==='In Progress'&&state.wave?.matchIds.includes(m.id)).flatMap(m=>{
  const d=draftFor(drafts,m);
  if(queuedOnly&&!d.queued||d.a===''||d.b===''||!validateTournivalScore(d.a,d.b,state.matchFormat,d.serving).valid||Math.max(Number(d.a),Number(d.b))>99)return [];
  return [{matchId:m.id,a:Number(d.a),b:Number(d.b),...(Number(d.a)===Number(d.b)?{serving:d.serving}:{})}];
 });
}
export function pruneDrafts(drafts,state){
 const active=new Map((state?.matches??[]).filter(m=>m.status==='In Progress').map(m=>[m.id,m]));
 return Object.fromEntries(Object.entries(drafts).filter(([id,d])=>active.has(id)&&d.fixture===snapshot(active.get(id))));
}
export function scoreCommand(scores){if(scores.length===1)return {kind:'score',...scores[0]};if(scores.length>1)return {kind:'scoreWave',scores};return null;}
export function readDurable(storage,key,now=Date.now()){
 try{const o=JSON.parse(storage.getItem(key)||'null');if(o&&Number.isFinite(o.savedAt)&&now-o.savedAt<=86400000&&now>=o.savedAt&&o.value&&typeof o.value==='object')return o.value;storage.removeItem(key);}catch{}return null;
}
export function writeDurable(storage,key,value,now=Date.now()){
 if(value===null)storage.removeItem(key);else storage.setItem(key,JSON.stringify({savedAt:now,value}));
}
