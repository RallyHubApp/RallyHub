import React from 'react';
import MedalPodium from './MedalPodium';
import {qualificationQueue} from '@/lib/tournivalScheduler';
const labels={QF:'Quarter-final',SF:'Semi-final',Final:'Final','3rd':'Bronze playoff'};
export default function PlayerSport({data,tab,error}){
 const pid=data.player.id, names=data.displayNames||{}, all=data.allMatches||[], bracket=data.bracket||[];
 const norm=m=>m.pair1?{...m,teamA:[m.pair1.player1.id,m.pair1.player2.id],teamB:[m.pair2.player1.id,m.pair2.player2.id],status:m.result?'completed':m.actualMatchStartedAt?'playing':'called'}:m;
 const own=m=>[...m.teamA,...m.teamB].includes(pid);
 const title=m=>labels[m.stage]||'Round '+m.round;
 const team=ids=>ids.map(id=>names[id]||'Participant').join(' & ');
 const card=(raw)=>{const m=norm(raw),mine=own(m),a=m.teamA.includes(pid),r=m.result;return <article key={m.id} className={'rounded-xl border p-3 space-y-2 '+(mine?'border-blue-500 bg-blue-500/10':'bg-card')}><div className="flex justify-between gap-2 font-bold"><span>{title(m)}{m.court?' · Court '+m.court:''}</span><span>{r?(mine?((r.winner==='A')===a?'Won':'Lost'):'Confirmed'):m.actualMatchStartedAt?'In play':m.court?'Awaiting start':'Awaiting court'}</span></div>{mine&&<p className="text-sm font-bold">Your partner: {team((a?m.teamA:m.teamB).filter(x=>x!==pid))}</p>}<div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-center"><div className="font-semibold">{team(m.teamA)}</div><strong className="text-2xl tabular-nums">{r?r.scoreA+'–'+r.scoreB:'vs'}</strong><div className="font-semibold">{team(m.teamB)}</div></div>{mine&&r&&<p className="text-sm">Your score: {a?r.scoreA:r.scoreB}–{a?r.scoreB:r.scoreA}</p>}</article>};
 const current=bracket.length?bracket.filter(m=>!m.result).map(norm):all.filter(m=>m.status==='playing');
 const queue=bracket.length?[]:qualificationQueue(all).filter(m=>m.ready);
 const personal=current.find(own),next=queue.find(own);
 const completed=[...all,...bracket.map(norm)].filter(m=>m.result);
 const history=[...(data.matches||[]),...(data.knockout||[]).map(norm)].filter(m=>m.result);
 const wins=history.filter(m=>(m.result.winner==='A')===m.teamA.includes(pid)).length;
 return <div className="space-y-4">
 {tab==='live'&&<><section role="status" className={'rounded-xl p-4 font-bold '+(personal&&!error?'bg-green-700 text-white':next?'bg-amber-200 text-slate-950':'bg-slate-600 text-white')}><h2 className="text-2xl">{data.finalised?'Tournament completed':error?'Updates delayed — follow host instructions':personal?personal.actualMatchStartedAt?'Your match is in play':personal.court?'Proceed to Court '+personal.court:'Your knockout match is ready':next?'You are up next — be ready':'Waiting for your next match'}</h2>{personal&&<p>{title(personal)} · Partner: {team((personal.teamA.includes(pid)?personal.teamA:personal.teamB).filter(x=>x!==pid))} · Opponents: {team(personal.teamA.includes(pid)?personal.teamB:personal.teamA)}</p>}</section><h2 className="font-black text-xl">On court now</h2><div className="grid md:grid-cols-2 gap-3">{Array.from({length:data.courts||4},(_,i)=>{const m=current.find(m=>m.court===i+1);return m?card(m):<div key={i} className="rounded-xl border p-4">Court {i+1} · Available</div>})}</div><h2 className="font-black text-xl">Up next</h2>{queue.length?queue.slice(0,4).map(card):<p>No eligible matches awaiting allocation.</p>}<h2 className="font-black text-xl">Latest results</h2>{completed.slice().sort((a,b)=>(b.finishedAt||0)-(a.finishedAt||0)).slice(0,4).map(card)}</>}
 {tab==='fixtures'&&<><h2 className="font-black text-xl">Your qualification fixtures</h2>{(data.matches||[]).map(card)}<section className="rounded-xl border p-4"><h3 className="font-bold">Important playing information</h3><p>Matches may not be played in round order. Courts are allocated when all four players and a court are available. Keep your Live tab open, remain near the courts and only proceed when your court is confirmed.</p></section></>}
 {tab==='knockout'&&<><h2 className="font-black text-xl">Your knockout journey</h2>{data.knockout?.length?data.knockout.map(card):<p>No personal knockout fixtures. You can follow the other matches in Live.</p>}</>}
 {tab==='results'&&<><MedalPodium bracket={bracket} tournament={{...data.event,host_club_id:data.event.host_club_id||data.event.organiser?.id}}/><h2 className="font-black text-xl">My tournament results</h2><p>{history.length} played · {wins} won · {history.length-wins} lost</p>{history.map(card)}<h2 className="font-black text-xl">All match results</h2>{completed.map(card)}</>}
 </div>
}
