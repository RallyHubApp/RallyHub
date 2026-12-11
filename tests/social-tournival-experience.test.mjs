import test from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_SOCIAL,makeSocialSetup,forecastSocial,startSocialWave,finishSocialWave,
 eligiblePilotHost,socialScore,socialPodium} from '../src/lib/socialTournivalExperience.mjs';

const make=(patch={})=>makeSocialSetup({...DEFAULT_SOCIAL,...patch},'fixture-social');
const results=(s,a=9,b=5)=>Object.fromEntries(s.waves[s.index].courts.map(m=>[m.id,{a,b}]));
test('five qualification and parallel semi and medal waves take 82 min or 92 with prep',()=>{
 for(const courts of [2,3]){
  const s=make({courts,prep:0});
  assert.equal(s.rounds.length,5);assert.equal(s.effectiveCourts,2);
  assert(s.rounds.every(w=>w.courts.length===2));
  assert.equal(forecastSocial(s).total,82);
  assert.equal(forecastSocial(make({courts})).total,92);
 }
 const none=forecastSocial(make({end:''}));
 assert.equal(none.headroom,null);assert.equal(none.finish,'15:32');
 const tight=forecastSocial(make({end:'14:30'}));
 assert.equal(tight.headroom,-62);
});
test('8 to 10 and 10 to 8 minutes affect only the next unstarted wave and its two courts',()=>{
 let s=make({minutes:8,prep:0});
 assert.equal(forecastSocial(s).total,68);
 s=startSocialWave(s,8,1_000);
 assert(s.current.matches.every(m=>m.endAt===481_000));
 assert.equal(forecastSocial(s,10).total,80);
 s=finishSocialWave(s,results(s));
 assert(s.waves[0].courts.every(m=>m.endAt===481_000));
 s=startSocialWave(s,10,600_000);
 assert(s.current.matches.every(m=>m.endAt===1_200_000));
 assert.equal(forecastSocial(s,8).total,70);
 s=finishSocialWave(s,results(s));
 s=startSocialWave(s,8,1_300_000);
 assert(s.current.matches.every(m=>m.endAt===1_780_000));
 assert(s.waves[1].courts.every(m=>m.endAt===1_200_000));
});
test('timed ties preserve the actual score and first-to-11 formats have no timer',()=>{
 assert.throws(()=>socialScore('timed',8,8),/who was serving/);
 assert.equal(socialScore('timed',8,8,'B').scoreB,8);
 assert.equal(socialScore('timed',8,8,'B').winner,'B');
 assert.equal(socialScore('first_11_by1',11,10).winner,'A');
 assert.throws(()=>socialScore('first_11_by2',11,10));
 assert.equal(socialScore('first_11_by2',12,10).winner,'A');
 for(const format of ['first_11_by1','first_11_by2'])
  assert.equal(startSocialWave(make({format}),8,10).current.endAt,null);
});
test('all seven waves advance to two parallel medal matches and a complete podium',()=>{
 let s=make();
 for(let i=0;i<7;i++){
  s=startSocialWave(s,10,i*620000);s=finishSocialWave(s,results(s));
  s=JSON.parse(JSON.stringify(s));
 }
 assert.equal(s.done,true);
 assert.deepEqual(s.waves[6].courts.map(m=>m.stage),['Final','3rd']);
 assert.deepEqual(socialPodium(s).map(x=>x.medal),['Gold','Silver','Bronze']);
 assert.equal(new Set(socialPodium(s).flatMap(x=>x.names)).size,6);
});
test('synthetic grant allows only the intended signed-in host, event and expiry',()=>{
 const g={eventId:'a',accountId:'host',role:'host',expiresAt:20};
 assert.equal(eligiblePilotHost('a',g,'host',19),true);
 assert.equal(eligiblePilotHost('b',g,'host',19),false);
 assert.equal(eligiblePilotHost('a',g,'other',19),false);
 assert.equal(eligiblePilotHost('a',g,'host',20),false);
 assert.equal(eligiblePilotHost('a',{...g,role:'player'},'host',19),false);
 const s=startSocialWave(make(),10,1);
 s.waves[0].courts[0].teamA[0]='foreign-event:guest-4';
 assert.throws(()=>finishSocialWave(s,results(s)),/not in this event/);
});
