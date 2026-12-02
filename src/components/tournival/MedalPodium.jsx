import React,{useId} from 'react';
const metals={
 Silver:{stops:['#f8fafc','#a5b4c5','#e2e8f0','#64748b'],height:76,rank:2},
 Gold:{stops:['#fff3b0','#d69e18','#ffe08a','#a16207'],height:112,rank:1},
 Bronze:{stops:['#ffe0bd','#b66b36','#e9ad78','#783b20'],height:52,rank:3}
};
function Cup({metal,label}){
 const id=useId().replace(/:/g,'');
 return <svg viewBox="0 0 100 100" className="w-16 h-16 sm:w-24 sm:h-24 mx-auto" aria-hidden="true"><defs><linearGradient id={id} x1="0" x2="1" y1="0" y2=".6">{metal.stops.map((c,i)=><stop key={i} offset={i/3} stopColor={c}/>)}</linearGradient></defs><g fill={'url(#'+id+')'} stroke={metal.stops[3]} strokeWidth="1.5"><path d="M27 17H10v11c0 18 11 25 24 26v-8C22 43 18 37 18 25h10zm46 0h17v11c0 18-11 25-24 26v-8c12-3 16-9 16-21H72z"/><path d="M25 10h50v19c0 22-10 33-21 36v13h14v8H32v-8h14V65C35 62 25 51 25 29z"/><rect x="25" y="86" width="50" height="8" rx="3"/></g><path d="M34 17v13c0 13 4 21 9 25" stroke="#fff" strokeOpacity=".65" strokeWidth="3" fill="none" strokeLinecap="round"/><text x="50" y="42" textAnchor="middle" fontSize="19" fontWeight="bold" fill="#573b1b">{metal.rank}</text></svg>
}
export default function MedalPodium({bracket=[]}){
 const final=bracket.find(m=>m.stage==='Final'&&m.result),third=bracket.find(m=>m.stage==='3rd'&&m.result);
 if(!final||!third)return null;
 const pair=(m,win)=>((m.result.winner==='A')===win?m.pair1:m.pair2);
 return <section data-testid="tournival-podium" className="rounded-2xl border bg-card p-3 sm:p-6 text-center break-inside-avoid"><p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Tournival · Medal winners</p><h2 className="text-2xl sm:text-3xl font-black mt-1 mb-5">Championship podium</h2><div className="grid grid-cols-3 items-end gap-2 sm:gap-4 max-w-3xl mx-auto">{[['Silver',pair(final,false)],['Gold',pair(final,true)],['Bronze',pair(third,true)]].map(([label,p])=>{const m=metals[label];return <div key={label} className="min-w-0"><Cup metal={m} label={label}/><p className="font-black text-sm sm:text-xl uppercase tracking-wide mt-2">{label}</p><div className="font-bold text-xs sm:text-lg leading-tight my-3 break-words"><p>{p?.player1?.name}</p><p>{p?.player2?.name}</p></div><div style={{height:m.height,background:'linear-gradient(115deg,'+m.stops.join(',')+')',borderColor:m.stops[3]}} className="rounded-t-xl border shadow-sm flex items-center justify-center text-slate-950 text-3xl sm:text-4xl font-black">{m.rank}</div></div>})}</div><div className="max-w-3xl mx-auto h-2 rounded-b-lg bg-slate-800"/></section>
}
