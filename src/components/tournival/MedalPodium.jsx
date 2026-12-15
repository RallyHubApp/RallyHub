import {personDisplayName,displayNameMap} from '@/lib/personDisplayName.mjs';
import React from 'react';
import AwardsPodium from '../kotc/AwardsPodium';
export default function MedalPodium({bracket=[],tournament,straightFinal=false,medalArtwork}){
 const final=bracket.find(m=>m.stage==='Final'&&m.result),third=bracket.find(m=>m.stage==='3rd'&&m.result);
 if(!final||(!third&&!straightFinal))return null;
 const pair=(m,win)=>((m.result.winner==='A')===win?m.pair1:m.pair2);
 const podium=[pair(final,true),pair(final,false),...(third?[pair(third,true)]:[])].map((p,i)=>{const names=[p.player1.name,p.player2.name].map(personDisplayName);return {id:i,name:names.join(' & '),names}});
 return <section data-testid="tournival-podium" className="rounded-2xl border bg-card p-3 sm:p-6 text-center break-inside-avoid"><AwardsPodium podium={podium} medalArtwork={medalArtwork} clubId={tournament?.host_club_id||tournament?.host_club?.id} title={tournament?.name||"Tournival"}/></section>
}
