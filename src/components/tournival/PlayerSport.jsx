import {personDisplayName,displayNameMap} from '@/lib/personDisplayName.mjs';
import React from 'react';
import MedalPodium from './MedalPodium';
import {qualificationQueue} from '@/lib/tournivalScheduler';
const labels={QF:'Quarter-final',SF:'Semi-final',Final:'Final','3rd':'Bronze playoff'};
export default function PlayerSport({data,tab,error}){
 const pid=data.player.id, names=displayNameMap(data.displayNames), all=data.allMatches||[], bracket=data.bracket||[];
 const norm=m=>m.pair1?{...m,teamA:[m.pair1.player1.id,m.pair1.player2.id],teamB:[m.pair2.player1.id,m.pair2.player2.id],status:m.result?'completed':m.actualMatchStartedAt?'playing':'called'}:m;
 const own=m=>[...m.teamA,...m.teamB].includes(pid);
 const title=m=>labels[m.stage]||'Round '+m.round;
 const team=ids=>ids.map(id=>names[id]||'Participant').join(' & ');
 const card=raw=>{
 const m=norm(raw),mine=own(m),a=m.teamA.includes(pid),r=m.result,flip=mine&&!a;
 const left=flip?m.teamB:m.teamA,right=flip?m.teamA:m.teamB;
 const status=r?(mine?((r.winner==='A')===a?'Won':'Lost'):'Confirmed'):m.actualMatchStartedAt?'In play':m.court?'Proceed to court':m.ready?'Up next':'Awaiting court';
 const tone=r?(mine&&((r.winner==='A')===a)?'bg-emerald-700':mine?'bg-slate-600':'bg-slate-700'):m.actualMatchStartedAt?'bg-emerald-700':m.court?'bg-blue-700':m.ready?'bg-amber-700':'bg-[#0c3769]';
 const side=(ids,highlight,label)=><div className={'min-w-0 rounded-lg p-2 '+(highlight?'bg-blue-100 text-blue-950':'bg-slate-50 text-slate-900')}><div className="text-[10px] uppercase tracking-wide font-bold mb-1">{label}</div>{[...ids].sort((x,y)=>Number(y===pid)-Number(x===pid)).map(id=><div key={id} className={'text-sm leading-snug break-words '+(id===pid?'font-extrabold':'font-medium')}>{names[id]||'Participant'}</div>)}</div>;
 return <article key={m.id} className="rounded-xl border border-slate-300 overflow-hidden bg-white text-slate-900 shadow-sm"><header className={'flex justify-between items-center gap-2 px-3 py-2 text-white '+tone}><span className="text-sm font-bold">{title(m)}{m.court?' · Court '+m.court:''}</span><span className="text-xs font-semibold">{status}</span></header><div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 p-2">{side(left,mine,mine?'Your team':'Team A')}<strong className={r?'text-xl tabular-nums':'text-xs text-slate-500'}>{r?(flip?r.scoreB+'–'+r.scoreA:r.scoreA+'–'+r.scoreB):'VS'}</strong>{side(right,false,mine?'Opponents':'Team B')}</div></article>;
 };
 const current=bracket.length?bracket.filter(m=>!m.result&&m.court&&m.pair1&&m.pair2).map(norm):all.filter(m=>!m.result&&m.court&&['called','playing'].includes(m.status));
 const queue=bracket.length?[]:qualificationQueue(all).filter(m=>m.ready);
 const personal=current.find(own),next=queue.find(own);
 const completed=[...all,...bracket.map(norm)].filter(m=>m.result);
 const history=[...(data.matches||[]),...(data.knockout||[]).map(norm)].filter(m=>m.result);
 const wins=history.filter(m=>(m.result.winner==='A')===m.teamA.includes(pid)).length;
 return <div className="space-y-4">{tab==='results'&&data.spotPrizeWinners?.length>0&&<section className="rounded-xl border p-4"><h2 className="font-bold text-xl">Spot prize winners</h2>{data.spotPrizeWinners.map((w,i)=><p key={w.playerId}>Prize {i+1}: {names[w.playerId]||'Player'}{w.playerId===pid?' — Congratulations!':''}</p>)}</section>}
 {tab==='live'&&<><section role="status" className={'rounded-xl p-4 '+(error?'bg-slate-700 text-white':personal?(personal.actualMatchStartedAt?'bg-emerald-700':'bg-blue-700')+' text-white':next?'bg-amber-200 text-slate-950':'bg-slate-700 text-white')}>
 <h2 className="text-lg font-bold">{error?'Updates delayed — follow host instructions':data.finalised?'Tournament completed':personal?personal.actualMatchStartedAt?'Your match is in play':'Proceed to court':next?'You are up next — be ready':'Waiting for your next match'}</h2>
 {personal&&!error&&<><div className="text-5xl font-black tabular-nums my-2">Court {personal.court}</div><div className="text-sm font-semibold">{title(personal)}</div><div className="mt-2 grid grid-cols-2 gap-3 text-sm"><div><div className="text-xs uppercase font-bold">Your partner</div>{team((personal.teamA.includes(pid)?personal.teamA:personal.teamB).filter(x=>x!==pid))}</div><div><div className="text-xs uppercase font-bold">Opponents</div>{(personal.teamA.includes(pid)?personal.teamB:personal.teamA).map(id=><div key={id}>{names[id]||'Participant'}</div>)}</div></div></>}
 </section><h2 className="font-black text-xl">Courts</h2><div className="grid md:grid-cols-2 gap-3">{Array.from({length:data.courts||4},(_,i)=>i+1).sort((a,b)=>Number(b===personal?.court)-Number(a===personal?.court)).map(court=>{const m=current.find(m=>m.court===court);return m?card(m):<div key={court} className="rounded-xl border p-3">Court {court} · Available</div>})}</div><h2 className="font-black text-xl">Up next</h2>{queue.length?queue.slice().sort((a,b)=>Number(own(b))-Number(own(a))).slice(0,4).map(card):<p>No eligible matches awaiting allocation.</p>}<h2 className="font-black text-xl">Latest results</h2>{completed.slice().sort((a,b)=>String(b.finishedAt||"").localeCompare(String(a.finishedAt||""))).slice(0,4).map(card)}</>}
 {tab==='fixtures'&&<><h2 className="font-black text-xl">My qualification fixtures</h2><p className="text-sm text-muted-foreground">{data.matches?.length||0} matches</p>{(data.matches||[]).map(card)}<section className="rounded-xl border p-4"><h3 className="font-bold">Important playing information</h3><p>Matches may not be played in round order. Courts are allocated when all four players and a court are available. Keep your Live tab open, remain near the courts and only proceed when your court is confirmed.</p></section></>}
 {tab==='knockout'&&<><h2 className="font-black text-xl">Your knockout journey</h2>{data.knockout?.length?data.knockout.map(card):<p>No personal knockout fixtures. You can follow the other matches in Live.</p>}</>}
 {tab==='results'&&<><MedalPodium bracket={bracket} tournament={{...data.event,host_club_id:data.event.host_club_id||data.event.organiser?.id}}/><h2 className="font-black text-xl">My tournament results</h2><p>{history.length} played · {wins} won · {history.length-wins} lost</p>{history.map(card)}<h2 className="font-black text-xl">All match results</h2>{completed.map(card)}</>}
 </div>
}
