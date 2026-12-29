// Device-only Social host announcement controller. Never writes sporting state.
import {createKotcAnnouncementPriority} from './kotcAnnouncementPriority.mjs';
export const SOCIAL_PRIORITY_KEY='rallyhub-social-announcement-priority-v1';
let volatilePreference=null;
export function readSocialPriority(storage){
 if(storage==null&&volatilePreference!==null)return volatilePreference;
 try{return (storage??globalThis.localStorage)?.getItem(SOCIAL_PRIORITY_KEY)!=='off'}catch{return true}
}
export function writeSocialPriority(enabled,storage){
 try{
  const target=storage??globalThis.localStorage;if(!target)throw Error('Storage unavailable');
  target.setItem(SOCIAL_PRIORITY_KEY,enabled?'on':'off');if(storage==null)volatilePreference=null;
 }catch{if(storage==null)volatilePreference=!!enabled;}
}

// Preserve Social's existing three-beep start, five-second countdown and end cue.
// The already field-tested KOTC priority transport requests transient audio focus,
// uses finite clips and has its own hard release deadline. Off = existing audio.
export function createSocialAnnouncementChannel({
 priority=createKotcAnnouncementPriority(),enabled=readSocialPriority,
 speak=()=>false,signal=()=>{},cancelSpeech=()=>{},now=Date.now,
 schedule=setTimeout,unschedule=clearTimeout
}={}){
 let generation=0,startSpeech=null,ownedSpeech=false;
 function clearStart(){if(startSpeech!==null)unschedule(startSpeech);startSpeech=null;}
 function releasePriority(){priority.release();}
 function stop(){
  generation++;clearStart();releasePriority();
  if(ownedSpeech){ownedSpeech=false;try{cancelSpeech()}catch{}}
 }
 function say(text,options={}){
  ownedSpeech=true;
  const accepted=speak(text,options);
  if(!accepted)ownedSpeech=false;
  return accepted;
 }
 function phrase(text,kind,ctx,{delay=0,interrupt=false}={}){
  clearStart();
  const version=++generation,usingPriority=enabled(),started=now();
  if(kind==='round_start_three')priority.release();
  if(usingPriority){
   const ticket=priority.begin();
   priority.cue(kind,1,()=>signal(ctx,kind));
   const duration=kind==='end'?3500:2500;
   const finish=()=>{if(version!==generation)return;ownedSpeech=false;priority.finish(ticket,Math.max(0,duration-(now()-started)));};
   const announce=()=>{startSpeech=null;if(version!==generation)return;if(!say(text,{interrupt,onEnd:finish,onError:finish}))finish();};
   if(delay)startSpeech=schedule(announce,delay);else announce();
  }else{
   priority.release();signal(ctx,kind);
   const finish=()=>{if(version===generation)ownedSpeech=false;};
   const announce=()=>{startSpeech=null;if(version!==generation)return;if(!say(text,{interrupt,onEnd:finish,onError:finish}))finish();};
   if(delay)startSpeech=schedule(announce,delay);else announce();
  }
 }
 function start(ctx){phrase('Start round.','round_start_three',ctx,{delay:620,interrupt:true});}
 function countdown(n){
  if(!Number.isInteger(n)||n<1||n>5)return;
  // Do not repeatedly re-acquire focus or restart the clip for every digit.
  if(enabled()&&!priority.active){priority.begin();priority.cue('countdown',1);}
  else if(!enabled()&&priority.active)priority.release();
  say(String(n),{interrupt:false});
 }
 function end(ctx){phrase('Hand in your scores.','end',ctx);}
 return {start,countdown,end,stop,releasePriority,get active(){return priority.active;}};
}
