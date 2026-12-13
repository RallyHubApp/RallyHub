/** Delegated hosts may arrange physical courts, never alter sporting paths. */
import {isTournivalKnockoutStageMatch} from './tournivalCompass.js';

export function isOnlyUnstartedKnockoutCourtMove(before,after){
 const current=before.knockoutState,next=after.knockoutState;
 if(!current||!next||before.status==='Completed'||before.status==='Cancelled')return false;
 const equal=(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null);
 const sameApart=(a,b,field)=>[...new Set([...Object.keys(a),...Object.keys(b)])].every(k=>k===field||equal(a[k],b[k]));
 if(!sameApart(before,after,'knockoutState')||!sameApart(current,next,'bracket')||
  !Array.isArray(current.bracket)||!Array.isArray(next.bracket)||current.bracket.length!==next.bracket.length)return false;
 const occupies=match=>!match.result&&match.actualMatchStartedAt!=null;
 const occupied=new Set(current.bracket.filter(occupies).map(m=>m.court));
 const stage=current.currentStage;
 if(!['QF','SF','Final'].includes(stage))return false;
 const relevant=m=>isTournivalKnockoutStageMatch(m,stage);
 let changed=false;
 for(let i=0;i<current.bracket.length;i++){
  const prior=current.bracket[i],updated=next.bracket[i];
  if(!prior||!updated||!sameApart(prior,updated,'court'))return false;
  if(!equal(prior.court,updated.court)){
   if(!relevant(prior)||prior.result||prior.refereeScore||prior.actualMatchStartedAt!=null||
    !Number.isInteger(updated.court)||updated.court<1||updated.court>before.numCourts)return false;
   changed=true;
  }
  if(relevant(updated)&&!updated.result&&updated.actualMatchStartedAt==null&&updated.court!=null){
   if(!Number.isInteger(updated.court)||updated.court<1||updated.court>before.numCourts||occupied.has(updated.court))return false;
   occupied.add(updated.court);
  }
 }
 return changed;
}
