import {startSocialWave,finishSocialWave,socialScore} from './socialTournivalExperience.mjs';
import {buildSocialRollingQueue,assignSocialRollingCourts,acceptSocialRollingResult} from './socialRollingQualification.mjs';

export function startSocialRollingQualification(state,at) {
 if(state.rollingQualification||state.index>=state.rounds.length) throw Error('There is no new points qualification to start.');
 const queue=buildSocialRollingQueue(state);
 return {...state,rollingQualification:{openedAt:at,matches:assignSocialRollingCourts(queue,{courts:state.effectiveCourts,at}).matches}};
}

export function scoreSocialRollingQualification(state,expected,score,at) {
 if(!state.rollingQualification||state.settings.format==='timed') throw Error('There is no active points qualification.');
 const {matches}=acceptSocialRollingResult(state.rollingQualification.matches,{
  ...expected,score,courts:state.effectiveCourts,at,validateScore:s=>socialScore(state.settings.format,s?.a,s?.b,s?.serving)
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
 return next;
}
