import React,{useEffect,useState} from 'react';
import {useQuery} from '@tanstack/react-query';
import {base44} from '@/api/base44Client';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';

function planTitle(p){
 if(p.kind==='kotc')return 'Timed King of the Court';
 return p.playoffFormat==='compass'?'Tournival with full Compass':p.knockoutPairs===2?'Tournival with a final only':'Tournival with semi-finals';
}
function planFacts(p){
 if(p.kind==='kotc')return p.rounds+' rounds on '+p.courts+' courts · '+p.matchMinutes+' minutes each';
 return p.qualification+' qualification matches each · '+p.courts+' courts · '+p.matchMinutes+' minutes per match';
}
function participation(plan){
 const guaranteed=plan.qualification+(plan.outAfterQualification?0:plan.playoffFormat==='compass'?3:plan.knockoutPairs===2?1:2);
 const wait=Math.max(0,plan.qualificationWaves-plan.qualification);
 const waitingText=wait?' · '+wait+' qualifying sit-out'+(wait===1?'':'s')+' each':' · no scheduled qualifying sit-outs';
 return 'Everyone plays at least '+guaranteed+' games (about '+(guaranteed*plan.matchMinutes)+' minutes on court)'+waitingText+'.';
}
export default function TournivalHostGuide({tournamentId,rehearsal,playerCount,availableCourts,venueMinutes,changeoverMinutes,onUse}){
 const [planFor,setPlanFor]=useState(''),[request,setRequest]=useState(null),[applied,setApplied]=useState('');
 const planningPlayers=planFor===''?null:Number(planFor);
 const validPlan=planningPlayers===null||Number.isInteger(planningPlayers)&&planningPlayers>=4&&planningPlayers<=64;
 const params=JSON.stringify({tournamentId,rehearsal,availableCourts:Number(availableCourts),venueMinutes:Number(venueMinutes),changeoverMinutes:Number(changeoverMinutes),planningPlayers});
 useEffect(()=>{
   setApplied('');
   if(!tournamentId||!validPlan){setRequest(null);return;}
   const id=setTimeout(()=>setRequest(params),250);
   return ()=>clearTimeout(id);
 },[params,playerCount,tournamentId,validPlan]);
 const current=validPlan&&request===params;
 const {data,error,isFetching}=useQuery({queryKey:['tournival-host-guide',request,playerCount],enabled:!!current&&!!tournamentId,
   staleTime:45000,retry:false,refetchOnWindowFocus:false,
   queryFn:async()=>{
     const r=await base44.functions.invoke('legacyTournamentManager',{action:'tournival_setup_recommendation',...JSON.parse(request)});
     if(!r.data?.success||!r.data.recommendation)throw Error(r.data?.error||'Could not recommend a setup.');
     return r.data.recommendation;
   }});
 const estimate=current?data:null;
 const displayError=current&&error&&!isFetching?(error.response?.data?.error||error.message):'';
 const plan=estimate?.primary, mismatch=Number.isInteger(estimate?.actualPlayers)&&estimate.actualPlayers!==playerCount;
 const canApply=p=>p?.kind==='tournival'&&!estimate.hypothetical&&!mismatch&&!isFetching&&!!onUse;
 const apply=p=>{onUse(p);setApplied('Settings filled in. Review and save when ready. The draw has not started.');};
 return <section aria-label="Recommended setup" className="space-y-3 rounded-xl border border-primary/25 bg-primary/5 p-4">
  <div className="flex flex-wrap justify-between items-end gap-3">
   <div><h4 className="font-semibold">Recommended setup</h4>
    <p className="text-sm text-muted-foreground">{playerCount} players on the roster · {availableCourts} courts available · {venueMinutes} min booked</p></div>
   <div><Label htmlFor="tournival-plan-headcount">Plan for (optional)</Label>
    <Input id="tournival-plan-headcount" type="number" min={4} max={64} value={planFor} placeholder={String(playerCount)}
      onChange={e=>setPlanFor(e.target.value)} className="mt-1 w-32 bg-background" aria-describedby="tournival-plan-headcount-help"/></div>
  </div>
  <p id="tournival-plan-headcount-help" className="text-xs text-muted-foreground">Leave blank to use your roster. Trying a different number does not add players.</p>
  {!validPlan&&<p role="alert" className="text-sm">Enter a whole number from 4 to 64.</p>}
  {validPlan&&!estimate&&!displayError&&<p role="status" className="text-sm">Calculating what fits…</p>}
  {displayError&&<p role="alert" className="text-sm">Setup recommendation unavailable. {displayError}</p>}
  {estimate&&<div className="space-y-2">
    {estimate.hypothetical&&<p className="text-sm font-medium">Planning for {estimate.players}; the actual roster still has {estimate.actualPlayers}.</p>}
    {mismatch&&<p role="status" className="text-sm">The roster has changed. Reopen Setup to use the latest count.</p>}
    {plan?<><p className="font-semibold">{planTitle(plan)}</p>
      <p className="text-sm">{planFacts(plan)}.</p>
      <p className="text-sm">{estimate.reason}</p>
      <p className="text-sm font-medium">{participation(plan)}</p>
      <p className="text-xs text-muted-foreground">Estimated {plan.totalMinutes} min including {estimate.setupMinutes} min setup and {estimate.packMinutes} min pack-down{plan.kind==='tournival'?', plus '+estimate.standingsMinutes+' min to confirm standings':''}. {plan.spareMinutes} min spare.</p>
      {canApply(plan)&&<Button type="button" onClick={()=>apply(plan)}>Use this setup</Button>}
    </>:<><p className="font-semibold">No timed Tournival fits this booking</p><p className="text-sm">{estimate.reason}</p>
      {estimate.bench>0&&estimate.usableCourts>0&&<p className="text-sm">{estimate.usableCourts*4} can play at once; {estimate.bench} sit out in a full wave.</p>}
    </>}
    {estimate.fallback&&<details className="rounded border bg-background p-2 text-sm"><summary className="cursor-pointer">Fallback if Tournival cannot go ahead</summary>
      <p className="mt-2">Timed King of the Court: {planFacts(estimate.fallback)}. With an even rotation, {estimate.fallback.minGames===estimate.fallback.maxGames?estimate.fallback.minGames:estimate.fallback.minGames+'–'+estimate.fallback.maxGames} games each.</p>
    </details>}
    <p className="text-xs text-muted-foreground">Timed matches are easier to fit to a fixed finish. First to 11 has no fixed end time and is still available in Match Format.</p>
    {estimate.alternate&&<details className="rounded border bg-background p-2 text-sm"><summary className="cursor-pointer">Alternative: more qualification matches, shorter playoff</summary>
      <p className="mt-2">{planFacts(estimate.alternate)}. Four pairs play the semi-finals, gold and bronze; {estimate.alternate.outAfterQualification} players finish after qualification. Estimated {estimate.alternate.totalMinutes} min.</p>
      {canApply(estimate.alternate)&&<Button type="button" size="sm" variant="outline" className="mt-2" onClick={()=>apply(estimate.alternate)}>Use semi-finals setup</Button>}
    </details>}
  </div>}
  {applied&&<p role="status" className="text-sm">{applied}</p>}
 </section>;
}

