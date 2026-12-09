import {PrizeNotice} from './PrizeDrum';
import {personDisplayName,displayNameMap} from '@/lib/personDisplayName.mjs';
import PrizeDrum from './PrizeDrum';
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
 useEffect(()=>{setPage(0);const t=setInterval(()=>setPage(p=>(p+1)%2),seconds*1000);return()=>clearInterval(t)},[seconds,scenario]);
 const prizes=state?.spotPrize?.winners||[],latestPrize=prizes.at(-1),prizeKey=latestPrize?.operationId||latestPrize?.playerId;
 const [prizePhase,setPrizePhase]=useState('podium');
 const seenPrize=useRef(null);
 useEffect(()=>{
  let timer,second;
  setPrizePhase('podium');
  if(!latestPrize){seenPrize.current=null;return;}
  if(state?.spotPrize?.live){
   if(seenPrize.current!==prizeKey){seenPrize.current=prizeKey;setPrizePhase('spin');timer=setTimeout(()=>{setPrizePhase('winner');second=setTimeout(()=>setPrizePhase('podium'),10000)},4000);}
  }else{
   seenPrize.current=prizeKey;
   const rotate=()=>{timer=setTimeout(()=>{setPrizePhase('history');second=setTimeout(()=>{setPrizePhase('podium');rotate()},10000)},30000)};
   rotate();
  }
  return()=>{clearTimeout(timer);clearTimeout(second)};
 },[prizeKey,state?.spotPrize?.live,scenario]);
 if(!state)return <p>Event has not started.</p>;
 const matches=state.matches||[],bracket=state.knockoutState?.bracket||[];
 const complete=!!bracket.find(m=>m.stage==='Final'&&m.result)&&!!bracket.find(m=>m.stage==='3rd'&&m.result);
 const stage=bracket.find(m=>!m.result)?.stage||(bracket.some(m=>m.stage==='Final')?'Final':undefined);
 playerMap=displayNameMap(playerMap);
 const names=ids=>(ids||[]).map(id=>playerMap[id]||'Player');
 const pair=p=>[p?.player1?.name,p?.player2?.name].filter(Boolean).map(personDisplayName);
 const active=matches.filter(m=>m.status==='playing');
 const queue=qualificationQueue(matches,{unavailable:state.withdrawnPlayerIds||[],restUntil:state.restUntil||{}});
 const stageNames={QF:'Quarter-finals',SF:'Semi-finals',Final:'Final','3rd':'Bronze play-off'};
 const stageColours={QF:'bg-blue-700',SF:'bg-violet-700',Final:'bg-yellow-700','3rd':'bg-amber-800'};
 const card=(title,a,b,m,colour,key=title)=> ['Final','3rd'].includes(m?.stage)?<article key={key} data-medal-match={m.stage} className="rounded-xl border bg-card overflow-hidden flex flex-col text-center"><header className={(m.stage==='Final'?'bg-yellow-700':'bg-amber-800')+' text-white p-3'}><h3 className="text-2xl font-black">{title}</h3><p>{m.result?'RESULT CONFIRMED':m.actualMatchStartedAt?'IN PLAY':'PROCEED TO COURT'}</p></header><div className="grid grid-cols-2 gap-3 flex-1 items-center p-3">{[a,b].map((ns,i)=><div key={i} className={"min-w-0 rounded-xl p-3 "+(m.result?.winner===(i?"B":"A")?"bg-green-100 text-green-900 border border-green-500":m.result?"bg-slate-100 text-slate-900":"")}>{m.result?.winner===(i?"B":"A")&&<p className="font-black text-xl">🏆 WINNERS</p>}{ns.map((n,j)=><p key={j} className="font-black break-words text-[clamp(16px,3vh,36px)]">{n}</p>)}<strong className="block font-black tabular-nums text-[clamp(48px,12vh,150px)] leading-none">{(m.result||m.liveScore||m.refereeScore)?.[i?'scoreB':'scoreA']??0}</strong></div>)}</div>{m.actualMatchStartedAt&&<div className="text-xl font-bold pb-3"><TournivalMatchClock startedAt={m.actualMatchStartedAt} finishedAt={m.finishedAt}/></div>}</article>:<article key={key} className="rounded-xl border bg-card overflow-hidden shadow-sm"><div className={colour+' text-white px-4 py-3 flex justify-between items-center gap-2'}><h3 className="text-2xl lg:text-3xl font-black">{title}</h3><span className="text-base lg:text-lg font-bold">{m?.result?'RESULT CONFIRMED':m?.actualMatchStartedAt?'IN PLAY':m?.court?'PROCEED TO COURT':m?'UP NEXT':'AVAILABLE'}</span></div><div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 p-5 lg:py-7 text-center"><p className={"text-2xl lg:text-3xl font-black rounded-lg p-2 "+(m?.result?.winner==="A"?"bg-green-100 text-green-900 border border-green-500":m?.result?"bg-slate-100 text-slate-900":"")}>{m?.result?.winner==="A"&&<span className="block text-lg">🏆 WINNERS</span>}{(a||[]).map((n,i)=><React.Fragment key={i}>{i>0&&<br/>}{n}</React.Fragment>)}</p><span className="text-4xl font-black">{m?.result?m.result.scoreA+' – '+m.result.scoreB:(m?.liveScore||m?.refereeScore)?(m?.liveScore||m?.refereeScore).scoreA+' – '+(m?.liveScore||m?.refereeScore).scoreB:'vs'}</span><p className={"text-2xl lg:text-3xl font-black rounded-lg p-2 "+(m?.result?.winner==="B"?"bg-green-100 text-green-900 border border-green-500":m?.result?"bg-slate-100 text-slate-900":"")}>{m?.result?.winner==="B"&&<span className="block text-lg">🏆 WINNERS</span>}{(b||[]).map((n,i)=><React.Fragment key={i}>{i>0&&<br/>}{n}</React.Fragment>)}</p></div>{m?.actualMatchStartedAt&&!m?.result&&<div className="text-center text-2xl lg:text-3xl pb-3"><TournivalMatchClock startedAt={m.actualMatchStartedAt} finishedAt={m.finishedAt}/></div>}</article>;
 return <section className={standalone?"hall-screen h-[100dvh] flex flex-col gap-2 p-3 overflow-hidden":"space-y-5 p-3 sm:p-5"}><TournivalBrand tournament={tournament} title="Live hall display"/>{state.rehearsal&&<p className="text-center bg-amber-100 text-amber-950 font-bold p-2">REHEARSAL — NOT OFFICIAL RESULTS</p>}
 {!complete&&<PrizeNotice draw={state.spotPrize} playerMap={playerMap}/>}
 {(scenario===0||(scenario===null&&/christmas/i.test(tournament.name)&&!matches.some(m=>m.court||m.result)&&!bracket.length))?<div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-2 text-center"><img src="https://media.base44.com/images/public/6a01dc00702b7dd2a2978c28/92502694adc15a05ed1ef658e753fc98_Clare_Pickleball_Christmas_Tournival.webp" alt="Clare Pickleball Christmas Tournival — Play. Compete. Celebrate." className="min-h-0 flex-1 w-full object-contain rounded-xl"/><p className="shrink-0 text-[clamp(18px,3vh,36px)] font-black">Welcome, players! Please check in with your host.</p><p className="shrink-0 text-[clamp(14px,2vh,24px)] font-semibold">{tournament.date||tournament.start_date} · {tournament.event_start_time||tournament.startTime||'19:00'}</p></div>:complete?<div className="hall-awards flex-1 min-h-0 flex flex-col justify-center">{prizePhase==='spin'||prizePhase==='winner'?<div className="hall-prize"><PrizeDrum spinning={prizePhase==='spin'} number={prizes.length} winner={playerMap[latestPrize?.playerId]||'Player'}/></div>:prizePhase==='history'?<div className="text-center"><h2 className="text-4xl font-black mb-6">Spot Prize Winners</h2><div className="grid grid-cols-3 gap-4 text-2xl font-bold">{prizes.map((w,i)=><p key={w.playerId}>Prize {i+1}: {playerMap[w.playerId]||'Player'}</p>)}</div></div>:<MedalPodium tournament={tournament} bracket={bracket}/>}</div>:<>
 {(()=>{
 const current=bracket.length?bracket.filter(m=>!m.result&&m.court&&m.pair1&&m.pair2):active.filter(m=>m.court);
 const ready=bracket.length?[]:queue.filter(m=>m.ready).filter((m,i,all)=>all.findIndex(x=>x.id===m.id||JSON.stringify([x.teamA,x.teamB])===JSON.stringify([m.teamA,m.teamB]))===i);
 const recent=(bracket.length?bracket:matches).filter(m=>m.result).slice().sort((a,b)=>Number(new Date(b.finishedAt||0))-Number(new Date(a.finishedAt||0))).slice(0,4);
 const showResults=recent.length>0&&(!ready.length||page===1);
 const lower=showResults?recent.slice(page===1&&recent.length>2?2:0,page===1&&recent.length>2?4:2):ready.slice(0,2);
 const label=current.length&&current.every(m=>!m.actualMatchStartedAt)?'Proceed to court':'Live courts';
 const courtCount=state.numCourts||4;
 const stageMatches=bracket.filter(m=>stage==='Final'||stage==='3rd'?['Final','3rd'].includes(m.stage):m.stage===stage);
 const slots=bracket.length&&stageMatches.length<=2?[...new Set(stageMatches.map(m=>m.court).filter(Boolean))].sort((a,b)=>a-b):Array.from({length:courtCount},(_,i)=>i+1);
 const medals=stageMatches.some(m=>['Final','3rd'].includes(m.stage));
 const rows=medals?stageMatches.slice().sort((a,b)=>Number(b.stage==='Final')-Number(a.stage==='Final')):(slots.length?slots:Array.from({length:courtCount},(_,i)=>i+1)).map(court=>current.find(m=>m.court===court)||{empty:true,court});
 const renderMatch=m=>card((m.court||m.completedCourt?'Court '+(m.court||m.completedCourt)+' · ':'')+(stageNames[m.stage]||'Round '+m.round),m.pair1?pair(m.pair1):names(m.teamA),m.pair2?pair(m.pair2):names(m.teamB),m,m.result?'bg-slate-700':m.court?'bg-[#15803D]':'bg-[#B45309]',m.id);
 return <><div className="flex justify-between"><h2 className="text-2xl font-black">{stage?stageNames[stage]:bracket.length?'Knockout':'Qualification'} · {label}</h2><select aria-label="Screen rotation seconds" value={seconds} onChange={e=>setSeconds(Number(e.target.value))}>{[5,10,15,20].map(n=><option key={n} value={n}>{n}s</option>)}</select></div>
 <div className={"grid gap-2 flex-1 min-h-0 hall-court-grid "+(medals&&rows.length===1?"grid-cols-1":"grid-cols-2")}>{rows.map(m=>m.empty?card('Court '+m.court,['Awaiting allocation'],[],null,'bg-slate-600','court-'+m.court):renderMatch(m))}</div>
 {!medals&&lower.length>0&&<div className="shrink-0 hall-lower"><h3 className="font-bold">{showResults?'Recent knockout results'.replace('knockout ',bracket.length?'knockout ':''):'Upcoming matches'}</h3><div className="grid grid-cols-2 gap-2 hall-upcoming">{lower.map(renderMatch)}</div></div>}</>
 })()}</>}

 <div className="mt-auto"><TournivalFooter/></div></section>
}
