// Device-local, unsubmitted scores only. Never call the server or infer
// authorization from storage. Use a fresh authorized snapshot and exact
// occurrence/match identity; do not restore scores into a different fixture.
const accountId=/^[a-zA-Z0-9_-]{1,80}$/;
const eventId=/^[a-f0-9]{32}$/;
const ttl=30*24*60*60*1000;
const keyOf=s=>eventId.test(s?.event||'')&&accountId.test(s?.viewerAccountId||'')?'rh-social-score-draft-v1:'+s.viewerAccountId+':'+s.event:null;
function matches(s){
 const state=s?.state;
 if(!state||state.done||state.pendingKnockout)return new Map();
 if(state.rollingQualification)return new Map(state.rollingQualification.matches.filter(m=>m.status==='playing').map(m=>[m.id,JSON.stringify(['rolling',state.rollingQualification.openedAt,m.revision,m.startedAt,m.court,m.teamA,m.teamB])]));
 if(!state.current)return new Map();
 return new Map((state.waves[state.index]?.courts||[]).filter(m=>!state.current.savedScores?.[m.id]).map(m=>[m.id,JSON.stringify(['wave',state.index,state.current.startedAt,m.court,m.teamA,m.teamB])]));
}
const validScore=v=>typeof v==='string'&&/^\d{0,2}$/.test(v);
function values(raw){
 const clean={};
 if(validScore(raw?.a))clean.a=raw.a;
 if(validScore(raw?.b))clean.b=raw.b;
 if(['','A','B'].includes(raw?.serving))clean.serving=raw.serving;
 return clean;
}
function load(storage,s,now){
 const key=keyOf(s),eligible=matches(s);
 if(!key)return {key:null,entries:{}};
 const raw=storage.getItem(key);let parsed=null;
 try{parsed=raw&&raw.length<=18000?JSON.parse(raw):null;}catch{}
 const entries={};
 if(parsed?.version===1&&Number.isSafeInteger(parsed.updatedAt)&&parsed.updatedAt<=now&&now-parsed.updatedAt<ttl){
  for(const [id,fingerprint] of eligible){
   const row=Object.hasOwn(parsed.entries||{},id)?parsed.entries[id]:null;
   if(row?.fingerprint===fingerprint)entries[id]={fingerprint,values:values(row.values)};
  }
 }
 return {key,entries};
}
function write(storage,key,entries,now){
 if(!key)return false;
 if(Object.keys(entries).length)storage.setItem(key,JSON.stringify({version:1,updatedAt:now,entries}));
 else storage.removeItem(key);
 return true;
}
export function recoverSocialScoreDrafts(storage,snapshot,now=Date.now()){
 try{
  const {key,entries}=load(storage,snapshot,now);
  if(!key)return {inputs:{},available:false};
  // Remove stale/unconfirmed entries once the server's new snapshot confirms
  // a different wave, a saved score, or a completed event.
  write(storage,key,entries,now);
  return {inputs:Object.fromEntries(Object.entries(entries).map(([id,row])=>[id,row.values])),available:true};
 }catch{return {inputs:{},available:false};}
}
export function persistSocialScoreDraft(storage,snapshot,matchId,field,value,now=Date.now()){
 try{
  const {key,entries}=load(storage,snapshot,now),fingerprint=matches(snapshot).get(matchId);
  if(!key||!fingerprint||!['a','b','serving'].includes(field))return null;
  const filtered=values({[field]:String(value)});
  if(!Object.hasOwn(filtered,field))return null;
  const next={...(entries[matchId]?.values||{}),...filtered};
  if(Object.values(next).every(v=>v===''))delete entries[matchId];else entries[matchId]={fingerprint,values:next};
  return write(storage,key,entries,now);
 }catch{return false;}
}
export function removeSocialScoreDrafts(storage,snapshot){try{const key=keyOf(snapshot);if(key)storage.removeItem(key);}catch{}}
