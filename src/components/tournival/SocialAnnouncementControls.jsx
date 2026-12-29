import React,{useEffect,useRef,useState} from 'react';
import {Volume2} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {createKotcAnnouncementPriority} from '@/lib/kotcAnnouncementPriority.mjs';
import {createSocialAnnouncementChannel,readSocialPriority,writeSocialPriority} from '@/lib/socialAnnouncementPriority.mjs';
import {NATIVE_HALL_VOICE_MODE,unlockRallyHubAudio,playRallyHubSignal,speakRallyHub} from '@/lib/rallyHubHallAudio.js';

export default function SocialAnnouncementControls({allowTest,onToggle}){
 const [enabled,setEnabled]=useState(readSocialPriority),[checking,setChecking]=useState(false),[message,setMessage]=useState('');
 const pending=useRef(null);
 const clean=()=>{const check=pending.current;pending.current=null;if(!check)return;check.timers.forEach(clearTimeout);check.channel.stop();};
 useEffect(()=>()=>clean(),[]);
 useEffect(()=>{if(!allowTest&&pending.current){clean();setChecking(false);setMessage('Sound check stopped. The live timer is unchanged.');}},[allowTest]);
 const toggle=e=>{const value=e.target.checked;writeSocialPriority(value);setEnabled(value);onToggle?.(value);setMessage('');};
 const test=async()=>{
  if(pending.current||!allowTest)return;
  const check={timers:[],channel:null};const alive=()=>pending.current===check;
  check.channel=createSocialAnnouncementChannel({
   priority:createKotcAnnouncementPriority({onMode:mode=>{if(alive())setMessage(mode==='normal-fallback'?'Priority was unavailable. Normal announcement may still play.':'Listen for music to lower and return to normal.');}}),
   speak:(text,options)=>speakRallyHub(text,{voiceMode:NATIVE_HALL_VOICE_MODE,...options}),signal:playRallyHubSignal,cancelSpeech:()=>window.speechSynthesis?.cancel?.()
  });
  pending.current=check;setChecking(true);setMessage('Testing the speaker. Play music first to check priority.');
  const finish=()=>{if(!alive())return;clean();setChecking(false);setMessage('Sound check complete. Did the music lower and return to normal?');};
  // This is the actual final five seconds and score instruction, with no server
  // request, no timer start, and no effect on a tournament's saved state.
  try{
   const unlocking=unlockRallyHubAudio().catch(()=>null);
   check.channel.countdown(5);
   for(let n=4;n>=1;n--)check.timers.push(setTimeout(()=>{if(alive())check.channel.countdown(n);},(5-n)*1000));
   let ctx=null;void unlocking.then(value=>{if(alive())ctx=value;});
   check.timers.push(setTimeout(()=>{if(alive())check.channel.end(ctx);},5000),setTimeout(finish,12500));
  }catch{finish();}
 };
 return <section aria-label="Social audio and announcements" className="rounded-xl border border-primary/25 bg-primary/5 p-3 space-y-2">
  <label className="flex items-center gap-3 min-h-12 cursor-pointer"><input data-testid="social-announcement-priority" type="checkbox" className="w-6 h-6 accent-primary" checked={enabled} disabled={checking} onChange={toggle}/><span><span className="block font-semibold text-sm">Announcement Priority</span><span className="block text-xs text-muted-foreground">Try to lower music during announcements on this device. Browser support varies.</span></span></label>
  <Button type="button" variant="outline" className="w-full min-h-12" disabled={!allowTest||checking} onClick={test}><Volume2 className="w-4 h-4 mr-2"/>{checking?'Playing…':'Test Full Announcement'}</Button>
  <p role="status" className="text-xs text-muted-foreground">{message||(!allowTest?'Sound check is available before the next wave.':'Play music first, then test. No match or score changes.')}</p>
 </section>;
}
