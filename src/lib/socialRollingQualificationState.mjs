import {startSocialWave,finishSocialWave,socialScore,prepareSocialKnockout} from './socialTournivalExperience.mjs';
import {buildSocialRollingQueue,assignSocialRollingCourts,acceptSocialRollingResult} from './socialRollingQualification.mjs';

export function startSocialRollingQualification(state,at) {
 if(state.rollingQualification||state.index>=state.rounds.length) throw Error('There is no new points qualification to start.');
 const queue=buildSocialRollingQueue(state);
 return {...state,rollingQualification:{openedAt:at,matches:assignSocialRollingCourts(queue,{courts:state.effectiveCourts,at}).matches}};
}

export function scoreSocialRollingQualification(state,expected,score,at) {
 if(!state.rollingQualification||state.settings.format==='timed') throw Error('There is no active points qualification.');
 const {matches}=acceptSocialRollingResult(state.rollingQualification.matches,{
  ...expected,score,courts:state.effectiveCourts,at,closing:!!state.rollingQualification.closing,validateScore:s=>socialScore(state.settings.format,s?.a,s?.b,s?.serving)
 });
 if(matches.some(m=>m.status!=='completed'))return {...state,rollingQualification:{...state.rollingQualification,matches}};
 // Fold against planned round/court, not the physical court, to retain the
 // standard standings and knockout rules. No partial qualifications escape.
 const {rollingQualification,...original}=state;
 let next=original;
 const byMatch=new Map(matches.map(m=>[m.id,m]));
 for(let i=state.index;i<state.rounds.length;i++){
  const scores=Object.fromEntries(next.waves[i].courts.map(m=>{
   const recorded=byMatch.get(m.id)?.result;
   if(!recorded)throw Error('Missing final score in the qualification queue.');
   return [m.id,{a:recorded.scoreA,b:recorded.scoreB}];
  }));
  next=finishSocialWave(startSocialWave(next,null,rollingQualification.openedAt),scores);
 }
 // History should show the physical court, while score keys and the
 // immutable qualification rounds above still use their planned courts.
 return {...next,waves:next.waves.map(w=>w.type==='qualification'?{...w,courts:w.courts.map(m=>{
  const completed=byMatch.get(m.id);
  return completed?{...m,court:completed.completedCourt}:m;
 })}:w)};
}

export function setSocialRollingClosing(state,closing,at) {
 const rolling=state?.rollingQualification;
 if(!rolling||state.pendingKnockout||state.done)throw Error('There is no rolling qualification to change.');
 const matches=closing?rolling.matches:assignSocialRollingCourts(rolling.matches,{courts:state.effectiveCourts,at}).matches;
 return {...state,rollingQualification:{...rolling,closing,matches}};
}

export function correctSocialRollingResult(state,{matchId,matchRevision,score}) {
 const rolling=state?.rollingQualification;
 const target=rolling?.matches.find(m=>m.id===matchId);
 if(!target||target.status!=='completed'||target.revision!==matchRevision||state.pendingKnockout)throw Error('The saved match changed. Review it before correcting the result.');
 const result=socialScore(state.settings.format,score?.a,score?.b,score?.serving);
 return {...state,rollingQualification:{...rolling,matches:rolling.matches.map(m=>m===target?{...m,revision:m.revision+1,result}:m)}};
}

export function finishSocialRollingEarly(state,confirmed) {
 const rolling=state?.rollingQualification;
 if(confirmed!==true||!rolling?.closing||rolling.matches.some(m=>m.status==='playing'))throw Error('Stop new matches and save all courts in play before ending qualification.');
 const scored=new Map(rolling.matches.filter(m=>m.status==='completed').map(m=>[m.id,m]));
 const results={...state.results};
 const waves=state.waves.slice(0,state.rounds.length).map(w=>{
  const courts=w.courts.flatMap(m=>{
   const recorded=scored.get(m.id);
   if(!recorded)return m.result?[m]:[];
   results[w.round]={...results[w.round],[recorded.plannedCourt]:recorded.result};
   return [{...m,court:recorded.completedCourt,result:recorded.result}];
  });
  return {...w,courts};
 }).filter(w=>w.courts.length>0);
 const {rollingQualification,...original}=state;
 return prepareSocialKnockout({...original,index:waves.length,waves,results,earlyQualification:true});
}
