import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createFixedHallPolicy,resolveHallVoiceSource} from './rallyHubFixedHallPolicy.mjs';
test('only manually armed presenter plays once and never after the cue expires',()=>{
 const played=[];let time=0;
 const x=createFixedHallPolicy({now:()=>time,playSignal:s=>{played.push(s);return true;}});
 x.setWave('q1');const cue={waveId:'q1',id:'start',signal:'round_start_three',until:10};
 x.arm({presenter:false,unlocked:true});assert.equal(x.cue(cue),'ignored');
 x.arm({presenter:true,unlocked:true});assert.equal(x.cue(cue),'signal');assert.equal(x.cue(cue),'ignored');
 time=11;assert.equal(x.cue({...cue,id:'late'}),'ignored');
 x.setWave('q2');assert.equal(x.cue(cue),'ignored');assert.deepEqual(played,['round_start_three']);
});
test('prebuffer uses actual phrase; offline/failed cache and rapid digits use browser without interruption',()=>{
 const call=[];
 const x=createFixedHallPolicy({playPrepared:(id,t)=>{call.push(['pcm',id,t]);if(id==='end')throw Error('offline');return true;},speakBrowser:(t,o)=>{call.push([t,o.interrupt,o.voiceMode]);return true;}});
 x.arm({presenter:true,unlocked:true});x.setWave('q1');
 assert.equal(x.cue({waveId:'q1',id:'start',text:'Start round.'}),'amplified');
 assert.equal(x.cue({waveId:'q1',id:'end',text:'Record your scores.'}),'browser');
 for(const id of ['3','2','1'])assert.equal(x.cue({waveId:'q1',id,text:id,countdown:true}),'browser');
 assert.deepEqual(call,[['pcm','start','Start round.'],['pcm','end','Record your scores.'],['Record your scores.',true,'yellow_female_english'],['3',false,'yellow_female_english'],['2',false,'yellow_female_english'],['1',false,'yellow_female_english']]);
 x.mute();assert.equal(x.cue({waveId:'q1',id:'new',text:'New round'}),'ignored');
});

test('new devices default to browser; explicit amplified or browser preferences persist',()=>{
 for(const val of [null,undefined,'','obsolete','browser'])assert.equal(resolveHallVoiceSource(val),'browser');
 assert.equal(resolveHallVoiceSource('amplified'),'amplified');
});
