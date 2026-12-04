import {personDisplayName,displayNameMap} from '@/lib/personDisplayName.mjs';
import PrizeDrum,{LivePrizeScreen} from './PrizeDrum';
import React,{useEffect,useState,useRef} from 'react';
import {base44} from '@/api/base44Client';
import {qualificationQueue} from '@/lib/tournivalScheduler';
import TournivalMatchClock from './TournivalMatchClock';
import {RALLYHUB_REVERSE_LOGO} from '@/components/sporting/BrandedHostFrame';
export function TournivalBrand({tournament,title}){
 const [loaded,setLoaded]=useState(null);
 useEffect(()=>{let alive=true;if(tournament.host_club_id&&!tournament.host_club&&!tournament.club_brand)base44.entities.Club.filter({id:tournament.host_club_id}).then(rows=>{if(alive)setLoaded(rows[0]||null)}).catch(()=>{});return()=>{alive=false}},[tournament.host_club_id,tournament.host_club,tournament.club_brand]);
 const club=tournament.host_club||tournament.club_brand||loaded;
 return <header className="flex items-center justify-center gap-5 border-b-4 pb-4" style={{borderColor:club?.primary_colour||'#0b914a'}}>{club?.logo_url&&<img src={club.logo_url} alt={club.name+' logo'} className="h-24 w-24 lg:h-28 lg:w-28 object-contain bg-white rounded-xl p-1"/>}<div><p className="text-lg font-bold">{club?.name||'Tournival'}</p><h1 className="text-2xl lg:text-4xl font-black">{/christmas/i.test(tournament.name)? "Christmas Tournival 🎄":tournament.name}</h1><p className="text-base font-semibold">{tournament.name} · {title} · {tournament.venue||tournament.location||''} {tournament.date||tournament.start_date||''}</p></div></header>
}
export function TournivalFooter(){return <footer className="flex justify-center items-center gap-2 text-sm text-white bg-[#053c56] rounded-xl py-2"><span>Powered by</span><img src={RALLYHUB_REVERSE_LOGO} alt="RallyHub" className="w-[145px] h-auto object-contain"/></footer>}
import MedalPodium from './MedalPodium';
export {MedalPodium};
export default function TournivalHall({tournament,state,playerMap={},standalone=false,scenario=null}){
 const [page,setPage]=useState(0),[seconds,setSeconds]=useState(15);
 useEffect(()=>{const t=setInterval(()=>setPage(p=>(p+1)%3),seconds*1000);return()=>clearInterval(t)},[seconds]);
 const prizes=state?.spotPrize?.winners||[],latestPrize=prizes.at(-1),prizeKey=latestPrize?.operationId||latestPrize?.playerId;
 const previousPrize=useRef(undefined),[prizeSpinning,setPrizeSpinning]=useState(false);
 useEffect(()=>{if(previousPrize.current===undefined){previousPrize.current=prizeKey||null;return;}if(!prizeKey||previousPrize.current===prizeKey)return;previousPrize.current=prizeKey;setPrizeSpinning(true);const t=setTimeout(()=>setPrizeSpinning(false),4000);return()=>clearTimeout(t)},[prizeKey]);
 if(!state)return <p>Event has not started.</p>;
 const matches=state.matches||[],bracket=state.knockoutState?.bracket||[];
 const complete=!!bracket.find(m=>m.stage==='Final'&&m.result)&&!!bracket.find(m=>m.stage==='3rd'&&m.result);
 const stage=bracket.find(m=>!m.result)?.stage;
 playerMap=displayNameMap(playerMap);
 const names=ids=>(ids||[]).map(id=>playerMap[id]||'Player').join(' & ');
 const pair=p=>[p?.player1?.name,p?.player2?.name].filter(Boolean).map(personDisplayName).join(' & ');
 const active=matches.filter(m=>m.status==='playing');
 const queue=qualificationQueue(matches,{unavailable:state.withdrawnPlayerIds||[],restUntil:state.restUntil||{}});
 const stageNames={QF:'Quarter-finals',SF:'Semi-finals',Final:'Final','3rd':'Bronze play-off'};
 const stageColours={QF:'bg-blue-700',SF:'bg-violet-700',Final:'bg-yellow-700','3rd':'bg-amber-800'};
 const card=(title,a,b,m,colour)=> <article key={title} className="rounded-xl border bg-card overflow-hidden shadow-sm"><div className={colour+' text-white px-4 py-3 flex justify-between items-center gap-2'}><h3 className="text-2xl lg:text-3xl font-black">{title}</h3><span className="text-base lg:text-lg font-bold">{m?.result?'RESULT CONFIRMED':m?.actualMatchStartedAt?'IN PLAY':m?.court?'PROCEED TO COURT':m?'UP NEXT':'AVAILABLE'}</span></div><div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 p-5 lg:py-7 text-center"><p className="text-2xl lg:text-3xl font-black">{a}</p><span className="text-4xl font-black">{m?.result?m.result.scoreA+' – '+m.result.scoreB:(m?.liveScore||m?.refereeScore)?(m?.liveScore||m?.refereeScore).scoreA+' – '+(m?.liveScore||m?.refereeScore).scoreB:'vs'}</span><p className="text-2xl lg:text-3xl font-black">{b}</p></div>{m?.actualMatchStartedAt&&!m?.result&&<div className="text-center text-2xl lg:text-3xl pb-3"><TournivalMatchClock startedAt={m.actualMatchStartedAt} finishedAt={m.finishedAt}/></div>}</article>;
 return <section className={standalone?"hall-screen h-[100dvh] flex flex-col gap-2 p-3 overflow-hidden":"space-y-5 p-3 sm:p-5"}><TournivalBrand tournament={tournament} title="Live hall display"/>{state.rehearsal&&<p className="text-center bg-amber-100 text-amber-950 font-bold p-2">REHEARSAL — NOT OFFICIAL RESULTS</p>}
 {(scenario===0||(scenario===null&&/christmas/i.test(tournament.name)&&!matches.some(m=>m.court||m.result)&&!bracket.length))?<div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-2 text-center"><img src="https://media.base44.com/images/public/6a01dc00702b7dd2a2978c28/92502694adc15a05ed1ef658e753fc98_Clare_Pickleball_Christmas_Tournival.webp" alt="Clare Pickleball Christmas Tournival — Play. Compete. Celebrate." className="min-h-0 flex-1 w-full object-contain rounded-xl"/><p className="shrink-0 text-[clamp(18px,3vh,36px)] font-black">Welcome, players! Please check in with your host.</p><p className="shrink-0 text-[clamp(14px,2vh,24px)] font-semibold">{tournament.date||tournament.start_date} · {tournament.event_start_time||tournament.startTime||'19:00'}</p></div>:complete&&state.spotPrize?.live?<LivePrizeScreen winners={prizes} names={playerMap} hall={standalone}/>:complete?<><MedalPodium tournament={tournament} bracket={bracket}/>{state.spotPrize?.winners?.length>0&&<PrizeDrum spinning={prizeSpinning} number={prizes.length} winner={playerMap[latestPrize.playerId]||"Player"}/>}</>:<>
 <div className="flex justify-between"><h2 className="text-2xl font-black">{stage?stageNames[stage]:bracket.length?'Knockout results':matches.length&&matches.every(m=>m.result)?'Qualification complete':'Qualification'} · {page===2?'Recent results':page===1&&!bracket.length&&queue.some(m=>m.ready)?'Next matches':'Live courts'}</h2><select aria-label="Screen rotation seconds" value={seconds} onChange={e=>setSeconds(Number(e.target.value))}>{[5,10,15,20].map(n=><option key={n} value={n}>{n}s</option>)}</select></div>
 {(()=>{const current=bracket.length?bracket.filter(m=>!m.result&&m.court&&m.pair1&&m.pair2):active.filter(m=>m.court);
 const ready=bracket.length?[]:queue.filter(m=>m.ready);
 const recent=bracket.some(m=>m.result)?bracket.filter(m=>m.result).slice(-4):matches.filter(m=>m.result).sort((a,b)=>Number(new Date(b.finishedAt||0))-Number(new Date(a.finishedAt||0))).slice(0,4);
 const rows=(page===2&&recent.length?recent:page===1&&ready.length?ready.slice(0,4):current.length?current.slice().sort((a,b)=>a.court-b.court):recent);
 return rows.length?<div className="grid lg:grid-cols-2 gap-3">{rows.map(m=>card((stageNames[m.stage]||'Round '+m.round)+(m.court?' · Court '+m.court:''),m.pair1?pair(m.pair1):names(m.teamA),m.pair2?pair(m.pair2):names(m.teamB),m,m.result?'bg-slate-700':m.actualMatchStartedAt?'bg-[#15803D]':m.court?'bg-[#0C3769]':'bg-[#B45309]'))}</div>:<p className="text-center text-2xl font-bold">{matches.length&&matches.every(m=>m.result)?'Qualification complete — awaiting knockout draw':'Awaiting court allocation'}</p>})()}</>}

 <div className="mt-auto"><TournivalFooter/></div></section>
}
