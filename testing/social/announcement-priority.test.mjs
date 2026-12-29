import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createKotcAnnouncementPriority,buildKotcPriorityCue} from '../../src/lib/kotcAnnouncementPriority.mjs';
import {createSocialAnnouncementChannel,readSocialPriority,writeSocialPriority,SOCIAL_PRIORITY_KEY} from '../../src/lib/socialAnnouncementPriority.mjs';
function rig({native=true,reject=false,on=true,voice=true}={}){
 let time=0,id=0,enabled=on;
 const timers=new Map(),session=native?{type:'playback'}:null,media=[],speech=[],signals=[],callbacks=[];
 const schedule=(fn,delay)=>{const ticket=++id;timers.set(ticket,{fn,at:time+delay});return ticket;};
 const unschedule=ticket=>timers.delete(ticket);
 const tick=ms=>{const target=time+ms;while([...timers.values()].some(t=>t.at<=target)){const [k,t]=[...timers].sort((a,b)=>a[1].at-b[1].at||a[0]-b[0])[0];timers.delete(k);time=t.at;t.fn();}time=target;};
 const priority=createKotcAnnouncementPriority({getSession:()=>session,createMedia:type=>({play:()=>{media.push('play:'+type);return reject?Promise.reject(Error('not supported')):Promise.resolve();},stop:()=>media.push('stop:'+type)}),schedule,unschedule});
 const channel=createSocialAnnouncementChannel({priority,enabled:()=>enabled,now:()=>time,schedule,unschedule,speak:(text,options)=>{speech.push(text);callbacks.push(options);return voice;},signal:(_,type)=>signals.push(type),cancelSpeech:()=>speech.push('cancel')});
 return {channel,session,media,speech,signals,callbacks,tick,timers,enable:value=>{enabled=value;}};
}
test('Social default ON, visible switch persists separately; no storage failure blocks audio',()=>{
 const values=new Map(),store={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
 assert.equal(readSocialPriority(store),true);writeSocialPriority(false,store);assert.equal(readSocialPriority(store),false);assert.equal(values.get(SOCIAL_PRIORITY_KEY),'off');
 writeSocialPriority(true,store);assert.equal(readSocialPriority(store),true);assert.equal(values.size,1);
 assert.equal(readSocialPriority({getItem(){throw Error()}}),true);assert.doesNotThrow(()=>writeSocialPriority(false,{setItem(){throw Error()}}));
});
test('start retains three-tone start cue and restores prior state after finite audio',()=>{
 const r=rig();r.channel.start(null);assert.equal(r.session.type,'transient');assert.deepEqual(r.media,['play:round_start_three']);
 r.tick(619);assert.deepEqual(r.speech,[]);r.tick(1);assert.deepEqual(r.speech,['Start round.']);r.callbacks[0].onEnd();
 r.tick(1880);assert.equal(r.session.type,'playback');assert.deepEqual(r.media,['play:round_start_three','stop:round_start_three']);assert.equal(r.timers.size,0);
 const cue=buildKotcPriorityCue('round_start_three'),v=new DataView(cue);assert.equal(v.getUint32(40,true)/2/v.getUint32(24,true),2.5);
 const samples=new Int16Array(cue,44);for(const n of [0,.22,.44])assert.ok(samples.subarray(Math.round(n*16000),Math.round((n+.16)*16000)).some(x=>x!==0));
});
test('five digits reuse one focus request; exact end swaps cue and restores on completion',()=>{
 const r=rig();for(let n=5;n>=1;n--){r.channel.countdown(n);r.tick(1000);}
 assert.deepEqual(r.speech,['5','4','3','2','1']);assert.deepEqual(r.media,['play:countdown']);assert.equal(r.session.type,'transient');
 r.channel.end(null);assert.deepEqual(r.media,['play:countdown','stop:countdown','play:end']);assert.equal(r.speech.at(-1),'Hand in your scores.');
 r.callbacks.at(-1).onEnd();r.tick(3500);assert.equal(r.session.type,'playback');assert.equal(r.timers.size,0);
});
test('off preserves legacy normal cues and spoken sequence',()=>{
 const r=rig({on:false});r.channel.start(null);r.tick(620);for(let n=5;n>=1;n--)r.channel.countdown(n);r.channel.end(null);
 assert.deepEqual(r.signals,['round_start_three','end']);assert.deepEqual(r.speech,['Start round.','5','4','3','2','1','Hand in your scores.']);assert.deepEqual(r.media,[]);assert.equal(r.session.type,'playback');
});
test('unsupported/rejected media falls back to original signals, with normal speech',async()=>{
 const r=rig({native:false,reject:true});r.channel.start(null);await Promise.resolve();await Promise.resolve();assert.deepEqual(r.signals,['round_start_three']);r.tick(620);
 r.channel.end(null);await Promise.resolve();await Promise.resolve();assert.deepEqual(r.signals,['round_start_three','end']);assert.deepEqual(r.speech,['Start round.','Hand in your scores.']);
 r.tick(12000);assert.equal(r.channel.active,false);
});
test('early end, pause, opt out and navigation cancel without stale start or callbacks',()=>{
 const r=rig();r.channel.start(null);r.tick(200);r.channel.end(null);r.tick(500);assert.deepEqual(r.speech,['Hand in your scores.']);
 const old=r.callbacks[0].onEnd;r.channel.stop();assert.equal(r.session.type,'playback');r.channel.start(null);r.tick(620);old();r.tick(4000);assert.equal(r.channel.active,true);
 r.enable(false);r.channel.releasePriority();assert.equal(r.session.type,'playback');r.channel.countdown(1);assert.equal(r.speech.at(-1),'1');r.channel.stop();assert.equal(r.timers.size,0);
});
test('missing speech callbacks or unavailable voice cannot hold external focus indefinitely',()=>{
 for(const voice of [true,false]){
  const r=rig({voice});r.channel.end(null);r.tick(12000);assert.equal(r.session.type,'playback');assert.equal(r.channel.active,false);
 }
});
test('private browsing without storage still honours the current device toggle',()=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw Error('Denied')}});
 try{
  writeSocialPriority(false);assert.equal(readSocialPriority(),false);
  writeSocialPriority(true);assert.equal(readSocialPriority(),true);
 }finally{
  if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage;
  // Clear the document fallback for subsequent scenarios with usable storage.
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{setItem(){},getItem(){return 'on'}}});
  writeSocialPriority(true);if(old)Object.defineProperty(globalThis,'localStorage',old);else delete globalThis.localStorage;
 }
});
