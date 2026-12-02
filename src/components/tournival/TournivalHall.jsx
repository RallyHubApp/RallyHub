import React,{useEffect,useState} from 'react';
import {base44} from '@/api/base44Client';
import {computeLeaderboard} from '@/lib/tournivalEngine';
import {qualificationQueue} from '@/lib/tournivalScheduler';
import TournivalMatchClock from './TournivalMatchClock';
import logo from '@/assets/rallyhub-logo-approved.webp';
export function TournivalBrand({tournament,title}){
 const [loaded,setLoaded]=useState(null);
 useEffect(()=>{let alive=true;if(tournament.host_club_id&&!tournament.host_club&&!tournament.club_brand)base44.entities.Club.filter({id:tournament.host_club_id}).then(rows=>{if(alive)setLoaded(rows[0]||null)}).catch(()=>{});return()=>{alive=false}},[tournament.host_club_id,tournament.host_club,tournament.club_brand]);
 const club=tournament.host_club||tournament.club_brand||loaded;
 return <header className="flex items-center justify-center gap-5 border-b-4 pb-4" style={{borderColor:club?.primary_colour||'#0b914a'}}>{club?.logo_url&&<img src={club.logo_url} alt={club.name+' logo'} className="h-24 w-24 lg:h-28 lg:w-28 object-contain bg-white rounded-xl p-1"/>}<div><p className="text-lg font-bold">{club?.name||'Tournival'}</p><h1 className="text-2xl lg:text-4xl font-black">{tournament.name}</h1><p className="text-base font-semibold">{title} · {tournament.venue||tournament.location||''} {tournament.date||tournament.start_date||''}</p></div></header>
}
export function TournivalFooter(){return <footer className="flex justify-center items-center gap-2 text-xs text-muted-foreground py-3"><span>Powered by</span><img src={logo} alt="RallyHub" className="h-7 w-auto object-contain"/></footer>}
export function MedalPodium({bracket=[]}){
 const final=bracket.find(m=>m.stage==='Final'&&m.result),third=bracket.find(m=>m.stage==='3rd'&&m.result);
 if(!final||!third)return null;
 const pair=(m,win)=>((m.result.winner==='A')===win?m.pair1:m.pair2);
 return <section className="grid grid-cols-3 items-end gap-3 text-center">{[['Silver',pair(final,false),'bg-slate-300','min-h-28'],['Gold',pair(final,true),'bg-yellow-400','min-h-40'],['Bronze',pair(third,true),'bg-orange-300','min-h-20']].map(([label,p,colour,height])=><div key={label} className={colour+' '+height+' rounded-t-xl p-4 text-slate-950 flex flex-col justify-center'}><h3 className="text-2xl font-black">{label}</h3><p className="text-xl font-bold">{p?.player1?.name}<br/>{p?.player2?.name}</p></div>)}</section>
}
export default function TournivalHall({tournament,state,playerMap={}}){
 if(!state)return <p>Event has not started.</p>;
 const rounds=state.rounds||[],matches=state.matches||[],bracket=state.knockoutState?.bracket||[],standings=state.publicStandings?.map(p=>({...p,name:playerMap[p.id]||p.id}))||computeLeaderboard(state.playerIds||[],rounds,state.results||{},playerMap,state.seedOrder||state.playerIds);
 const names=ids=>(ids||[]).map(id=>playerMap[id]||'Player').join(' & ');
 const pair=p=>[p?.player1?.name,p?.player2?.name].filter(Boolean).join(' & ');
 const active=matches.filter(m=>m.status==='playing');
 const queue=qualificationQueue(matches,{unavailable:state.withdrawnPlayerIds||[],restUntil:state.restUntil||{}});
 const stageNames={QF:'Quarter-finals',SF:'Semi-finals',Final:'Final','3rd':'Bronze play-off'};
 const stageColours={QF:'bg-blue-700',SF:'bg-violet-700',Final:'bg-yellow-700','3rd':'bg-amber-800'};
 const card=(title,a,b,m,colour)=> <article key={title} className="rounded-xl border bg-card overflow-hidden shadow-sm"><div className={colour+' text-white px-4 py-3 flex justify-between items-center gap-2'}><h3 className="text-2xl lg:text-3xl font-black">{title}</h3><span className="text-base lg:text-lg font-bold">{m?.result?'RESULT CONFIRMED':m?.actualMatchStartedAt?'IN PLAY':m?'AWAITING START':'AVAILABLE'}</span></div><div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 p-5 lg:py-7 text-center"><p className="text-2xl lg:text-3xl font-black">{a}</p><span className="text-xl font-bold">{m?.result?m.result.scoreA+' – '+m.result.scoreB:'vs'}</span><p className="text-2xl lg:text-3xl font-black">{b}</p></div>{m?.actualMatchStartedAt&&<div className="text-center text-2xl lg:text-3xl pb-3"><TournivalMatchClock startedAt={m.actualMatchStartedAt} finishedAt={m.finishedAt}/></div>}</article>;
 return <section className="space-y-5 p-3 sm:p-5"><TournivalBrand tournament={tournament} title="Live hall display"/>{state.rehearsal&&<p className="text-center bg-amber-100 text-amber-950 font-bold p-2">REHEARSAL — NOT OFFICIAL RESULTS</p>}
 {bracket.length?<>{Object.keys(stageNames).map(stage=>{const ms=bracket.filter(m=>m.stage===stage);return ms.length>0&&<section key={stage}><h2 className="text-2xl font-black mb-2">{stageNames[stage]}</h2><div className="grid lg:grid-cols-2 gap-3">{ms.map((m,i)=>card(stageNames[stage]+' · Court '+(m.court||(stage==='3rd'?2:i+1)),pair(m.pair1),pair(m.pair2),m,stageColours[stage]))}</div></section>})}<MedalPodium bracket={bracket}/></>:<><h2 className="text-xl font-black">Qualification · {matches.filter(m=>m.status==='completed').length}/{matches.length} matches complete</h2><div className="grid lg:grid-cols-2 gap-3">{Array.from({length:state.numCourts||4},(_,i)=>{const m=active.find(m=>m.court===i+1);return card('Court '+(i+1),m?names(m.teamA):'Available',m?names(m.teamB):'Waiting for allocation',m,m?(m.actualMatchStartedAt?'bg-emerald-700':'bg-amber-700'):'bg-blue-700')})}</div><h2 className="text-xl font-black">Next eligible matches</h2><div className="grid lg:grid-cols-2 gap-2">{queue.filter(m=>m.ready).slice(0,4).map(m=><div key={m.id} className="border border-green-500 rounded-lg p-3 bg-green-500/10 text-lg font-bold">{names(m.teamA)} vs {names(m.teamB)}</div>)}</div></>}
 <h2 className="text-2xl font-black">Qualification standings</h2><div className="grid lg:grid-cols-2 gap-3">{[standings.slice(0,Math.ceil(standings.length/2)),standings.slice(Math.ceil(standings.length/2))].map((rows,j)=><table key={j} className="w-full text-base"><thead className="bg-blue-800 text-white"><tr>{['Rank','Player','W','Diff','Pts'].map(h=><th key={h} className="p-2 text-left">{h}</th>)}</tr></thead><tbody>{rows.map((p,i)=><tr key={p.id} className="border-b"><td>{i+1+(j?Math.ceil(standings.length/2):0)}</td><td className="font-bold py-1">{p.name}</td><td>{p.wins}</td><td>{p.diff}</td><td>{p.points}</td></tr>)}</tbody></table>)}</div><TournivalFooter/></section>
}
