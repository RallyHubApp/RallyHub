import React from 'react';
import KotcPodium from '../kotc/KotcPodium';
export default function MedalPodium({bracket=[]}){
 const final=bracket.find(m=>m.stage==='Final'&&m.result),third=bracket.find(m=>m.stage==='3rd'&&m.result);
 if(!final||!third)return null;
 const pair=(m,win)=>((m.result.winner==='A')===win?m.pair1:m.pair2);
 const podium=[pair(final,true),pair(final,false),pair(third,true)].map((p,i)=>{const names=[p.player1.name,p.player2.name];return {id:i,name:names.join(' & '),names}});
 return <section data-testid="tournival-podium" className="rounded-2xl border bg-card p-3 sm:p-6 text-center break-inside-avoid"><h2 className="text-xl font-black mb-4">Final medal winners</h2><KotcPodium podium={podium} medalLabels large/></section>
}
