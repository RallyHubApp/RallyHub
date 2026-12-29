// Device-only, opt-in. The browser requests short-lived audio priority;
// it cannot verify the external music application's actual volume.
export const KOTC_PRIORITY_KEY='rallyhub-kotc-announcement-priority-v1';
export function readKotcPriority(storage){try{return (storage??globalThis.localStorage)?.getItem(KOTC_PRIORITY_KEY)==='on'}catch{return false}}
export function writeKotcPriority(enabled,storage){try{(storage??globalThis.localStorage)?.setItem(KOTC_PRIORITY_KEY,enabled?'on':'off')}catch{}}

// Original non-musical paging cues. Each finite media clip is < 5 s; Android
// Chromium may assign a transient rather than a persistent audio focus.
// No Spotify/YouTube access, loop, microphone, volume writes or background media.
const patterns={
 start:{duration:2.5,tones:[[0,880,.18],[.22,1175,.22]]},
 round_start_three:{duration:2.5,tones:[0,.22,.44].map(t=>[t,880,.16])},
 countdown:{duration:4.7,tones:[0,1,2,3,4].map(t=>[t,740,.08])},
 end:{duration:3.5,tones:[[0,440,.22],[.28,440,.22],[.56,330,.35]]},
 warning:{duration:.3,tones:[[0,740,.14]]}
};
export function buildKotcPriorityCue(type,volume=1){
 const plan=patterns[type]||patterns.warning,rate=16000,samples=Math.round(rate*plan.duration),buf=new ArrayBuffer(44+samples*2),dv=new DataView(buf);
 const write=(off,s)=>[...s].forEach((ch,i)=>dv.setUint8(off+i,ch.charCodeAt(0)));
 write(0,'RIFF');dv.setUint32(4,36+samples*2,true);write(8,'WAVE');write(12,'fmt ');dv.setUint32(16,16,true);dv.setUint16(20,1,true);dv.setUint16(22,1,true);dv.setUint32(24,rate,true);dv.setUint32(28,rate*2,true);dv.setUint16(32,2,true);dv.setUint16(34,16,true);write(36,'data');dv.setUint32(40,samples*2,true);
 const v=Math.max(0,Math.min(1,Number(volume)||0))*(type==='countdown'?.12:.68);
 for(const [at,f,dur] of plan.tones){const count=Math.floor(rate*dur),base=Math.round(rate*at);for(let i=0;i<count;i++){const t=i/rate,envelope=Math.min(1,t/.01,(dur-t)/.025),wave=Math.sin(2*Math.PI*f*t)+.18*Math.sin(6*Math.PI*f*t);dv.setInt16(44+2*(base+i),Math.round(32767*v*envelope*wave/1.18),true);}}
 return buf;
}
const defaultMedia=(type,volume)=>{
 const url=URL.createObjectURL(new Blob([buildKotcPriorityCue(type,volume)],{type:'audio/wav'}));
 const el=new Audio(url);el.preload='auto';
 return {play:()=>el.play(),stop:()=>{el.pause();el.removeAttribute('src');el.load();URL.revokeObjectURL(url)},element:el};
};
export function createKotcAnnouncementPriority({getSession=()=>globalThis.navigator?.audioSession,createMedia=defaultMedia,schedule=setTimeout,unschedule=clearTimeout,onMode=()=>{}}={}){
 let generation=0,active=false,session=null,previous=null,mode='off',timeout=null,releaseTimer=null,media=null,mediaSeq=0;
 const stopMedia=()=>{mediaSeq++;try{media?.stop()}catch{}media=null};
 function release(){
  ++generation;active=false;if(timeout!==null)unschedule(timeout);if(releaseTimer!==null)unschedule(releaseTimer);timeout=releaseTimer=null;stopMedia();
  try{if(session&&session.type==='transient')session.type=previous}catch{}
  session=null;previous=null;mode='off';
 }
 function begin(){
  if(active)return generation;
  active=true;const ticket=++generation;
  try{const candidate=getSession();if(candidate&&typeof candidate.type==='string'){previous=candidate.type;candidate.type='transient';if(candidate.type==='transient'){session=candidate;mode='audio-session'}}}catch{}
  if(mode!=='audio-session')mode='short-media';
  timeout=schedule(()=>{if(ticket===generation)release()},12000);
  onMode(mode);return ticket;
 }
 function cue(type,volume,fallback=()=>{}){
  if(!active)return fallback();
  stopMedia();const seq=mediaSeq,ticket=generation;
  try{
   media=createMedia(type,volume);
   const p=media.play();
   Promise.resolve(p).catch(()=>{if(ticket!==generation||seq!==mediaSeq||!active)return;stopMedia();onMode('normal-fallback');fallback()});
  }catch{if(ticket===generation&&active){stopMedia();onMode('normal-fallback');fallback()}}
 }
 // Let the finite end cue finish before releasing focus, even if speech ends
 // sooner. An aborted/missing speech callback cannot hold priority indefinitely.
 function finish(ticket,delay=0){
  if(ticket!==generation||!active)return;
  if(releaseTimer!==null)unschedule(releaseTimer);
  releaseTimer=schedule(()=>{if(ticket===generation)release()},Math.max(0,Math.min(4000,delay)));
 }
 return {begin,cue,finish,release,get mode(){return mode},get ticket(){return generation},get active(){return active}};
}
