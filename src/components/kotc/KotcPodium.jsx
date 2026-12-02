import React from 'react';
export default function KotcPodium({podium=[],large=false,medalLabels=false}){
 const ranked=podium.slice(0,3);
 const heights=large?[280,248,216]:[224,200,176];
 return <div className="grid grid-cols-3 gap-1.5 sm:gap-3 items-end mx-auto max-w-5xl" role="list" aria-label="Final podium">
 {[1,0,2].map(i=>{const p=ranked[i];if(!p)return <div key={i} aria-hidden="true"/>;const diff=p.differential??(p.pf-p.pa);return <div key={p.id??i} role="listitem" aria-label={`${['1st','2nd','3rd'][i]} place: ${p.name}`} data-podium-rank={i+1} style={{height:heights[i]}} className="min-w-0 rounded-xl border bg-card text-center flex flex-col items-center px-1 sm:px-3 py-2 justify-between"><div><div className={['text-4xl sm:text-5xl','text-3xl sm:text-4xl','text-2xl sm:text-3xl'][i]}>{Array.from({length:p.names?.length||1},(_,j)=><span key={j}>{['🥇','🥈','🥉'][i]}</span>)}</div><p className="text-[10px] sm:text-xs font-bold uppercase text-muted-foreground">{medalLabels?['Gold','Silver','Bronze'][i]:['1st','2nd','3rd'][i]}</p></div><p title={p.name} className="w-full font-bold leading-tight text-[clamp(10px,2.9vw,14px)] sm:text-base [overflow-wrap:anywhere]">{p.names?p.names.map((name,j)=><span key={j} className="block">{name}</span>):p.name}</p>{!p.names&&<p className="text-[10px] sm:text-xs text-muted-foreground">{p.wins??p.w}W · {p.losses??p.l}L · {diff>0?'+':''}{diff}</p>}</div>})}
 </div>;
}
