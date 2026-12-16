import React from 'react';
import {Check} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {cn} from '@/lib/utils';
import {tournivalJourneySteps} from '@/lib/tournivalHostJourney.mjs';

export default function TournivalHostJourney({current,viewing,finished,onVisit,children,labels=tournivalJourneySteps,canVisit,isComplete,isSkipped,compact=false}){
 const reviewing=viewing!==current;
 const custom=labels!==tournivalJourneySteps;
 const visitable=canVisit||((n)=>n<=current);
 const complete=isComplete||((n)=>n<current||(n===labels.length&&finished));
 return <section aria-label="Host journey" className="space-y-2 rounded-lg border bg-card px-3 py-2.5">
   <div className="flex flex-wrap items-baseline justify-between gap-x-3">
    <h3 className="text-sm font-bold">Host journey</h3>
    <p className="text-xs text-muted-foreground" aria-live="polite">
      {reviewing?'Reviewing step '+viewing+' · current step '+current:finished?(custom?'All steps complete':'All four steps complete'):'Step '+current+' of '+labels.length}
    </p>
   </div>
   <ol className={cn("grid gap-1.5",compact?"grid-cols-3":"grid-cols-2",custom?"sm:grid-cols-3 lg:grid-cols-6":"sm:grid-cols-4")}>
    {labels.map((title,i)=>{
      const number=i+1,done=complete(number),active=number===current&&!finished,selected=number===viewing;
      const status=isSkipped?.(number)?'Optional · skipped':done?'Complete':active?'Current':custom&&visitable(number)?'Available':'Not ready';
      return <li key={title} className="min-w-0">
       <button type="button" disabled={!visitable(number)} aria-label={number+'. '+title+' · '+status}
         aria-current={active?'step':undefined} aria-pressed={selected}
         onClick={()=>onVisit(number)}
         className={cn('flex min-h-11 w-full items-center gap-1.5 rounded-md border px-2 py-1 text-left text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 sm:text-sm',selected?'border-primary bg-primary/10':'border-border bg-background')}>
        <span aria-hidden="true" className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-muted text-[11px]">{number}</span>
        <span className="min-w-0 flex-1 break-words">{title}</span>
        {done&&<Check aria-hidden="true" size={14} className={cn("shrink-0 text-emerald-700 dark:text-emerald-400",compact&&"hidden sm:block")}/>}
       </button>
      </li>;
    })}
   </ol>
   <div className="flex flex-wrap items-center justify-between gap-2">
    {reviewing?<p className="text-xs text-muted-foreground">{custom?'Opening a step doesn’t change your progress.':'Reviewing an earlier step doesn’t change your progress.'}</p>
      :<div className="min-w-0 max-w-full flex-1 basis-full sm:basis-auto">{children}</div>}
    <div className="flex min-w-0 flex-wrap gap-1">
     <Button type="button" size="sm" variant="ghost" className="min-h-11" disabled={!visitable(viewing-1)||viewing<=1} onClick={()=>onVisit(viewing-1)}>Back a step</Button>
     <Button type="button" size="sm" variant="ghost" className="min-h-11" disabled={custom?(viewing>=labels.length||!visitable(viewing+1)):!reviewing} onClick={()=>onVisit(viewing+1)}>Forward a step</Button>
     {reviewing&&<Button type="button" size="sm" variant="outline" className="min-h-11" onClick={()=>onVisit(current)}>Return to current step</Button>}
    </div>
   </div>
 </section>;
}
