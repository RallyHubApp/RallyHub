import React,{useEffect,useState} from 'react';
import PhotoMedal from './PhotoMedal';
import PodiumMedal from './PodiumMedal';
import {CLUB_AWARD_ASSETS} from '@/lib/clubAwardAssets';
const styles=[
 {label:'Gold',bg:'linear-gradient(115deg,#b77a12,#ffe69a 25%,#dba72c 52%,#fff2b6 75%,#b77a12)',edge:'#e9bd50',base:'#b98214',height:'min-h-[270px] sm:min-h-[420px]',title:'text-xl sm:text-5xl',medal:'w-[43%] max-w-[130px]'},
 {label:'Silver',bg:'linear-gradient(115deg,#8292a5,#f4f7fa 25%,#aebac8 52%,#eef2f6 75%,#8494a6)',edge:'#d8e0e8',base:'#8796a8',height:'min-h-[245px] sm:min-h-[370px]',title:'text-lg sm:text-4xl',medal:'w-[43%] max-w-[115px]'},
 {label:'Bronze',bg:'linear-gradient(115deg,#a65a32,#f4c39f 25%,#c47e50 52%,#f9d5b6 75%,#9a4f2b)',edge:'#e6b38d',base:'#b06b40',height:'min-h-[220px] sm:min-h-[330px]',title:'text-base sm:text-3xl',medal:'w-[43%] max-w-[100px]'}
];
export default function AwardsPodium({podium=[],clubId,title='Tournival',medalArtwork}){
 const asset=CLUB_AWARD_ASSETS[clubId];
 const [loaded,setLoaded]=useState(null);
 useEffect(()=>{
  if(!medalArtwork)return;
  let active=true; const image=new Image();
  image.onload=()=>{if(active)setLoaded(medalArtwork);};
  image.onerror=()=>{if(active)setLoaded(null);};
  image.src=medalArtwork;
  return ()=>{active=false;};
 },[medalArtwork]);
 const socialImage=medalArtwork&&loaded===medalArtwork;
 return <section className="rounded-2xl p-2 sm:p-6 text-center text-white overflow-hidden print:break-inside-avoid" style={{background:'radial-gradient(ellipse at top,#12566b,#061c35 65%)',printColorAdjust:'exact',WebkitPrintColorAdjust:'exact'}} aria-label="Final medal winners"><h2 className="text-xl sm:text-4xl font-black uppercase tracking-wide">{title}</h2><p className="inline-block bg-gradient-to-r from-yellow-600 via-yellow-200 to-yellow-600 text-slate-950 font-black uppercase px-3 sm:px-8 py-1 mt-2 mb-5 text-xs sm:text-xl">Final medal winners</p><div className="grid grid-cols-3 gap-1 sm:gap-3 items-end max-w-6xl mx-auto">{[1,0,2].map(i=>{const p=podium[i],s=styles[i];if(!p)return <div key={i}/>;const names=p.names||[p.name];return <article key={i} data-podium-rank={i+1} className={'min-w-0 flex flex-col rounded-t-xl border-2 overflow-hidden text-slate-950 shadow-xl '+s.height} style={{background:s.bg,borderColor:s.edge}}><div className="flex flex-col flex-1 items-center justify-center gap-2 sm:gap-4 p-1 sm:p-4"><div className="flex justify-center gap-1 w-full">{names.map((n,j)=><div key={j} className={s.medal}>{socialImage?<div aria-hidden="true" data-medal-art-rank={i+1} className="aspect-square w-full bg-no-repeat drop-shadow-md" style={{backgroundImage:'url("'+medalArtwork+'")',backgroundSize:'300% 100%',backgroundPositionX:[0,50,100][i]+'%',backgroundPositionY:'center'}}/>:asset?<PhotoMedal asset={asset} rank={i+1}/>:<PodiumMedal rank={i+1}/>}</div>)}</div><h3 className={'font-black uppercase tracking-tight px-1 sm:px-4 py-1 bg-white/40 rounded-sm '+s.title}>{s.label}</h3><div className="font-black leading-tight text-[clamp(10px,2.7vw,22px)] break-words w-full">{names.map((n,j)=><p key={j}>{n}</p>)}</div></div><div className="border-t-2 text-3xl sm:text-6xl font-black py-2 sm:py-3" style={{background:'linear-gradient(90deg,'+s.base+','+s.edge+','+s.base+')',borderColor:s.edge}}>{i+1}</div></article>})}</div></section>
}
