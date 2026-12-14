import React from 'react';
import {Check} from 'lucide-react';
import {Button} from '@/components/ui/button';
import {cn} from '@/lib/utils';
import {tournivalJourneySteps} from '@/lib/tournivalHostJourney.mjs';

export default function TournivalHostJourney({current,viewing,finished,onVisit,children}){
 const reviewing=viewing!==current;
 return <section aria-label="Host journey" className="space-y-2 rounded-lg border bg-card px-3 py-2.5">
   <div className="flex flex-wrap items-baseline justify-between gap-x-3">
    <h3 className="text-sm font-bold">Host journey</h3>
    <p className="text-xs text-muted-foreground" aria-live="polite">
      {reviewing?'Reviewing step '+viewing+' · current step '+current:finished?'All four steps complete':'Step '+current+' of 4'}
    </p>
   </div>
   <ol className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
    {tournivalJourneySteps.map((title,i)=>{
      const number=i+1,done=number<current||(number===4&&finished),active=number===current&&!finished,selected=number===viewing;
      const status=done?'Complete':active?'Current':'Not ready';
      return <li key={title} className="min-w-0">
       <button type="button" disabled={number>current} aria-label={number+'. '+title+' · '+status}
         aria-current={active?'step':undefined} aria-pressed={selected}
         onClick={()=>onVisit(number)}
         className={cn('flex min-h-11 w-full items-center gap-1.5 rounded-md border px-2 py-1 text-left text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50 sm:text-sm',selected?'border-primary bg-primary/10':'border-border bg-background')}>
        <span aria-hidden="true" className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-muted text-[11px]">{number}</span>
        <span className="min-w-0 flex-1">{title}</span>
        {done&&<Check aria-hidden="true" size={14} className="shrink-0 text-emerald-700 dark:text-emerald-400"/>}
       </button>
      </li>;
    })}
   </ol>
   <div className="flex flex-wrap items-center justify-between gap-2">
    {reviewing?<p className="text-xs text-muted-foreground">Reviewing an earlier step doesn’t change your progress.</p>
      :<div className="min-w-0 max-w-full flex-1 basis-full sm:basis-auto">{children}</div>}
    <div className="flex min-w-0 flex-wrap gap-1">
     <Button type="button" size="sm" variant="ghost" className="min-h-11" disabled={viewing<=1} onClick={()=>onVisit(viewing-1)}>Back a step</Button>
     <Button type="button" size="sm" variant="ghost" className="min-h-11" disabled={!reviewing} onClick={()=>onVisit(viewing+1)}>Forward a step</Button>
     {reviewing&&<Button type="button" size="sm" variant="outline" className="min-h-11" onClick={()=>onVisit(current)}>Return to current step</Button>}
    </div>
   </div>
 </section>;
}
