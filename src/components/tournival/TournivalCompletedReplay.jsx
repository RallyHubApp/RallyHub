import React from 'react';
import {Button} from '@/components/ui/button';
import TournivalLeaderboard from './TournivalLeaderboard';
import TournivalKnockoutDraft from './TournivalKnockoutDraft';
import TournivalKnockout from './TournivalKnockout';
import {effectiveSeedOrder,resolveQualificationTies,reviewQualification} from '@/lib/tournivalQualificationReview';
import {buildKnockoutState,knockoutDraftErrors} from '@/lib/tournivalKnockoutDraft';
import {rearrangeUnstartedKnockoutCourts} from '@/lib/tournivalKnockoutCourts';
import {knockoutOperation} from '../../../base44/functions/tournivalHostAccess/knockoutOperation.ts';

// The completed event is a read-only input. All draft and score changes
// are retained only in this browser view. No entities or functions are called.
export default function TournivalCompletedReplay({archived,tournament,playerMap,onExit}){
 const review=React.useMemo(()=>reviewQualification(archived,playerMap),[archived,playerMap]);
 const seeds=React.useMemo(()=>effectiveSeedOrder(archived),[archived]);
 const [draft,setDraft]=React.useState(null),[state,setState]=React.useState(null);
 const ref=React.useRef(null);
 const put=next=>{ref.current=next;setState(next);};
 const proposed=preferences=>{
  const resolved=resolveQualificationTies(review,preferences);
  if(review.errors.length||resolved.ranked.slice(0,review.limit).length!==16)throw Error('This replay needs 16 validated quarter-final qualifiers.');
  setDraft({...resolved,proposalMode:'seed-and-standings',playoffFormat:archived.playoffFormat,numCourts:archived.numCourts});
 };
 const lock=async(pairs,placement)=>{
  const errors=knockoutDraftErrors(pairs,draft.ranked.slice(0,16),seeds);
  if(errors.length)throw Error(errors.join(' '));
  const next={numCourts:archived.numCourts,matchFormat:archived.matchFormat,knockoutMatchFormat:archived.knockoutMatchFormat,
   actualStartedAt:new Date().toISOString(),status:'Group Complete',rehearsal:true,duprEnabled:false,
   knockoutState:buildKnockoutState(pairs,draft.overrides,placement,archived.playoffFormat)};
  put(next);setDraft(null);
 };
 const run=body=>{if(!ref.current)throw Error('No replay draw has been locked.');put(knockoutOperation(ref.current,body,'local-standings-replay'));};
 const move=async(from,to)=>{
  const current=ref.current,k=current?.knockoutState;
  if(!k)throw Error('No replay draw has been locked.');
  const bracket=rearrangeUnstartedKnockoutCourts(k.bracket,k.currentStage,Number(current.numCourts),from,to);
  if(bracket===k.bracket)throw Error('Only unstarted matches on free courts can be moved.');
  put({...current,knockoutState:{...k,bracket}});
 };
 return <section className="space-y-4" aria-label="Private standings replay">
  <header className="rounded-xl border border-amber-400 bg-amber-100 p-3 text-amber-950">
   <h2 className="font-bold">Private standings replay</h2>
   <p>{tournament.name}</p>
   <p className="text-sm">The qualification results are real. Pairing changes and playoff scores stay in this browser and never change the completed event.</p>
   <div className="mt-2 flex flex-wrap gap-2">
    <Button type="button" variant="outline" onClick={onExit}>Back to completed tournament</Button>
    {state&&<Button type="button" variant="outline" onClick={()=>{put(null);setDraft(null);}}>Restart replay from saved standings</Button>}
   </div>
  </header>
  {!state&&<TournivalLeaderboard leaderboard={review.ranked} qualificationReview={review} groupStageComplete
    previewKnockout isAdmin onCreateKnockout={proposed}/>}
  {draft&&<TournivalKnockoutDraft review={draft} seeds={seeds} onConfirm={lock} onCancel={()=>setDraft(null)}
    onDraftChange={editorDraft=>setDraft(previous=>({...previous,editorDraft}))}/>}
  {state&&<TournivalKnockout tournament={{name:tournament.name+' · replay'}} knockoutState={state.knockoutState}
    recoveryState={state} isAdmin matchFormat={state.knockoutMatchFormat||state.matchFormat} allowCorrections={false}
    onArrangeCourts={move} onStartMatch={async(id,court)=>run({kind:'start',matchId:id,court})}
    onSaveResult={async(id,result)=>run({kind:'result',matchId:id,...result})}/>}
 </section>;
}
