import React from 'react';
import RoundTimer from '@/components/kotc/RoundTimer';

export default function TournivalRoundClock({state,visible=true}){
 if(!state||!state.rounds?.length||['Completed','Cancelled'].includes(state.status))return null;
 const stage=state.knockoutState?.currentStage;
 const format=stage?(state.knockoutMatchFormat||state.matchFormat):state.matchFormat;
 const timed=/^timed_(\d+)$/.exec(format||'');
 if(!timed)return null;
 const round=Math.max(1,Math.min(state.currentRound||1,state.numRounds||1));
 const heading=stage==='QF'?'Quarter-finals':stage==='SF'?'Semi-finals':stage==='Final'?'Finals & playoffs':'Qualification · Round '+round;
 return <section hidden={!visible} aria-label="Tournival round timer">
  <p className="text-sm font-bold">{heading} · Round timer</p>
  <p className="mb-1 text-xs text-muted-foreground">Start on one speaker device when all courts are ready. The horn asks for scores; save them on the court cards as normal.</p>
  <RoundTimer key={stage||round} localClock adjustable playMinutes={Math.min(60,Math.max(1,Number(timed[1])))} restMinutes={0}/>
 </section>;
}
