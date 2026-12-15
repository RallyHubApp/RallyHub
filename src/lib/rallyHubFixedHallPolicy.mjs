export const resolveHallVoiceSource = savedChoice => savedChoice === 'amplified' ? 'amplified' : 'browser';

/**
 * Synchronous, presenter-owned cue policy. Supplied prepared PCM is cache-only;
 * never wait for synthesis on the match clock. Timings and wording belong to caller.
 */
export function createFixedHallPolicy({ playPrepared, speakBrowser, playSignal, stopAudio, now=Date.now }={}){
 let armed=false, wave=null, seen=new Set();
 const safe=(fn,...args)=>{try{return fn?.(...args)===true;}catch{return false;}};
 return {
   arm({presenter=false,unlocked=false}={}){armed=presenter&&unlocked;return armed;},
   mute(){armed=false;safe(stopAudio);},
   setWave(id){if(wave!==id){wave=id;seen=new Set();}},
   cue({waveId,id,text,signal,until=Infinity,countdown=false,voiceMode='yellow_female_english'}={}){
     if(!armed||wave===null||waveId!==wave||!id||seen.has(id)||now()>until)return 'ignored';
     seen.add(id);
     const signalled=signal&&safe(playSignal,signal);
     if(!text)return signalled?'signal':'silent';
     const options={voiceMode,interrupt:!countdown,volume:1};
     if(!countdown&&safe(playPrepared,id,text,options))return 'amplified';
     if(safe(speakBrowser,text,options))return 'browser';
     return signalled?'signal':'silent';
   }
 };
}
