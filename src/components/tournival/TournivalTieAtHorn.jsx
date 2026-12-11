import React from 'react';
import {Button} from '@/components/ui/button';
import {hasTournivalTieDecision,isTournivalTimedMode} from '@/lib/tournivalEngine';

export function needsTournivalTieDecision(format,a,b){
 return isTournivalTimedMode(format)&&a!=null&&b!=null&&String(a).trim()!==''&&String(b).trim()!==''&&
  Number.isInteger(Number(a))&&Number(a)>=0&&Number(a)===Number(b);
}

export function TournivalTieAtHorn({selected,onSelect,disabled=false,names={}}){
 return <div role="group" aria-label="Tie at the horn — who was serving?" className="rounded-lg border border-amber-400/40 bg-amber-500/10 p-2">
  <p className="text-sm font-bold">Tie at the horn — who was serving?</p>
  <div className="mt-2 grid grid-cols-2 gap-2">{['A','B'].map(side=>
   <Button key={side} type="button" aria-pressed={selected===side} aria-label={'Team '+side+' serving at horn'}
    variant={selected===side?'default':'outline'} disabled={disabled}
    className="min-h-12 h-auto py-2 whitespace-normal text-xs sm:text-sm" onClick={()=>onSelect(side)}>
    {selected===side?'✓ ':''}Team {side}{names[side]?' · '+names[side]:''}
   </Button>)}</div>
 </div>;
}

export function TournivalTieDecision({result}){
 return hasTournivalTieDecision(result)?<p className="text-xs font-semibold">Team {result.winner} won by serving at the horn.</p>:null;
}
