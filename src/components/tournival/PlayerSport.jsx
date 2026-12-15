import {Trophy as WinnersTrophy} from 'lucide-react';
import {personDisplayName,displayNameMap} from '@/lib/personDisplayName.mjs';
import {COMPASS_PLACEMENT_STAGES} from '@/lib/tournivalCompass';
import React,{useState} from 'react';
import MedalPodium from './MedalPodium';
import {hasTournivalTieDecision} from '@/lib/tournivalEngine';
import {qualificationQueue} from '@/lib/tournivalScheduler';
const winnerSide=r=>r?.winner==='A'||r?.winner==='B'?r.winner:r&&Number.isFinite(Number(r.scoreA))&&Number.isFinite(Number(r.scoreB))&&Number(r.scoreA)!==Number(r.scoreB)?(Number(r.scoreA)>Number(r.scoreB)?'A':'B'):null;
const labels={QF:'Quarter-final',SF:'Semi-final',Final:'Gold Final','3rd':'Bronze playoff (3rd/4th)','5th':'5th/6th playoff','7th':'7th/8th playoff'};
export function TournivalMatchCard({match:m,names,pid,mine=false,heading,statusLabel}){
 const title=m.label||labels[m.stage]||'Round '+m.round;
 const team=ids=>ids.map(id=>names[id]||'Participant').join(' & ');
 const a=m.teamA.includes(pid),r=m.result,flip=mine&&!a;
 const left=flip?m.teamB:m.teamA,right=flip?m.teamA:m.teamB;
 const status=statusLabel??(r?(mine?((winnerSide(r)==='A')===a?'Won':'Lost'):'Confirmed'):m.actualMatchStartedAt?'In play':m.court?'Proceed to court':m.ready?'Up next':'Awaiting court');
 const tone=m.stage==='Final'?'bg-yellow-700':m.stage==='3rd'?'bg-amber-800':r?(mine&&((winnerSide(r)==='A')===a)?'bg-[#15803D]':mine?'bg-slate-600':'bg-slate-700'):m.actualMatchStartedAt?'bg-[#15803D]':m.court||m.stage?'bg-[#B45309]':m.ready?'bg-[#15803D]':'bg-slate-600';
 const side=(ids,highlight,label,score,winner)=><div className={'min-w-0 rounded-lg p-2 '+(winner?'bg-emerald-100 text-emerald-950 border-2 border-emerald-700 dark:bg-emerald-950 dark:text-emerald-50 dark:border-emerald-300':r?'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100':highlight?'bg-blue-100 text-blue-950':'bg-slate-50 text-slate-900')}><div className="text-[10px] uppercase tracking-wide font-bold mb-1">{label}</div>{winner&&<p className="flex items-center gap-1 font-bold text-sm"><WinnersTrophy size={14} aria-hidden="true"/> WINNERS</p>}{[...ids].sort((x,y)=>Number(y===pid)-Number(x===pid)).map(id=><div key={id} className={'text-sm leading-snug break-words '+(id===pid?'font-extrabold':'font-medium')}>{names[id]||'Participant'}</div>)}{score!==undefined&&<strong className="block text-5xl font-black tabular-nums text-center mt-2">{score}</strong>}</div>;
 return <article aria-label={heading} className="rounded-xl border border-slate-300 overflow-hidden bg-white text-slate-900 shadow-sm"><header className={'flex justify-between items-center gap-2 px-3 py-2 text-white '+tone}><span className="text-sm font-bold">{heading??(title+((m.completedCourt||m.court)?' · Court '+(m.completedCourt||m.court):''))}</span><span className="text-xs font-semibold">{status}</span></header>{hasTournivalTieDecision(r)&&<p className="p-2 text-center text-xs font-semibold">{team(r.winner==='A'?m.teamA:m.teamB)} won by serving at the horn.</p>}<div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 p-2">{side(left,mine,mine?'Your team':'Team A', ['Final','3rd'].includes(m.stage)?(r||m.liveScore)?.[flip?'scoreB':'scoreA']:undefined,winnerSide(r)===(flip?'B':'A'))}<strong className={r||m.liveScore?'text-xl tabular-nums':'text-xs text-slate-500'}>{['Final','3rd'].includes(m.stage)&&(r||m.liveScore)?'–':r?(flip?r.scoreB+'–'+r.scoreA:r.scoreA+'–'+r.scoreB):m.liveScore?(flip?m.liveScore.scoreB+'–'+m.liveScore.scoreA:m.liveScore.scoreA+'–'+m.liveScore.scoreB):'VS'}</strong>{side(right,false,mine?'Opponents':'Team B',['Final','3rd'].includes(m.stage)?(r||m.liveScore)?.[flip?'scoreA':'scoreB']:undefined,winnerSide(r)===(flip?'A':'B'))}</div></article>;
 }
export default function PlayerSport({data,tab,error,hostHistory=false,allMatchesOnly=false,accentColor}){
 const [roundFilter,setRoundFilter]=useState('all'),[mineOnly,setMineOnly]=useState(false);
 const pid=data.player?.id, names=displayNameMap(data.displayNames), all=data.allMatches||[], bracket=data.bracket||[];
 const norm=m=>m.pair1&&m.pair2?{...m,teamA:[m.pair1.player1.id,m.pair1.player2.id],teamB:[m.pair2.player1.id,m.pair2.player2.id],status:m.result?'completed':m.actualMatchStartedAt?'playing':'called'}:m;
 const own=m=>!allMatchesOnly&&[...(m.teamA||[]),...(m.teamB||[])].includes(pid);
 const compass=data.playoffFormat==='compass';
 const placementStages=compass?COMPASS_PLACEMENT_STAGES:['Final','3rd'];
 const title=m=>m.label||labels[m.stage]||'Round '+m.round;
 const team=ids=>ids.map(id=>names[id]||'Participant').join(' & ');
 const card=raw=>{const m=norm(raw);return <TournivalMatchCard key={m.id} match={m} names={names} pid={pid} mine={own(m)}/>;};
 const medalMatches=bracket.filter(m=>['Final','3rd'].includes(m.stage)&&m.pair1&&m.pair2);
 const allPlacementMatches=bracket.filter(m=>placementStages.includes(m.stage)&&m.pair1&&m.pair2);
 const current=compass&&allPlacementMatches.length?allPlacementMatches.map(norm):medalMatches.some(m=>m.actualMatchStartedAt&&!m.result)?medalMatches.map(norm):bracket.length?bracket.filter(m=>!m.result&&m.court&&m.pair1&&m.pair2).map(norm):all.filter(m=>!m.result&&m.court&&['called','playing'].includes(m.status));
 const queue=bracket.length?[]:qualificationQueue(all).filter(m=>m.ready);
 const personal=current.find(own),next=queue.find(own);
 const completed=[...all,...bracket.filter(m=>m.pair1&&m.pair2).map(norm)].filter(m=>m.result);
 const history=[...(data.matches||[]),...(data.knockout||[]).map(norm)].filter(m=>m.result);
 const stages=['QF','SF',...placementStages];
 const qualificationDone=all.length>0&&all.every(m=>m.result);
 const knockoutMatches=bracket.filter(m=>m.pair1&&m.pair2).map(norm);
 const ownKnockout=knockoutMatches.filter(own);
 const latestOwn=ownKnockout.filter(m=>m.result).sort((a,b)=>stages.indexOf(b.stage)-stages.indexOf(a.stage))[0];
 const won=m=>m&&((winnerSide(m.result)==='A')===m.teamA.includes(pid));
 const medal=latestOwn?.stage==='Final'?(won(latestOwn)?'Gold':'Silver'):latestOwn?.stage==='3rd'&&won(latestOwn)?'Bronze':null;
 const achievement=medal?'Congratulations — '+medal+' medal winner!':null;
 const medalTone=medal==='Gold'?'bg-[#D4AF37] text-slate-950':medal==='Silver'?'bg-[#CBD5E1] text-slate-900':'bg-[#925B32] text-white';
 const medalNotice=achievement&&<section role="status" className={'rounded-xl p-4 '+medalTone}><h2 className="text-xl font-black">{achievement}</h2><p>{team((latestOwn.teamA.includes(pid)?latestOwn.teamA:latestOwn.teamB))}</p></section>;
 const nextStage=latestOwn?.stage==='QF'?'semi-final':latestOwn?.stage==='SF'?(won(latestOwn)?'final':'bronze playoff'):null;
 const compassNext=latestOwn?.stage==='QF'?(won(latestOwn)?'Cup semi-final':'Plate semi-final'):
  latestOwn?.stage==='SF'?(latestOwn.compassPath==='plate'?(won(latestOwn)?'5th/6th playoff':'7th/8th playoff'):(won(latestOwn)?'gold final':'bronze playoff')):null;
 const message=data.finalised?'Tournament completed':bracket.length?(!ownKnockout.length?'Qualification complete — follow the knockout matches':latestOwn?(compass?(compassNext?'Your next match: '+compassNext+' · awaiting court allocation':'Your placement match is complete'):latestOwn.stage==='QF'&&!won(latestOwn)?'Your competitive journey is complete':nextStage?(won(latestOwn)?'Congratulations — you are through to the '+nextStage+'! Awaiting court allocation.':'Awaiting '+nextStage+' allocation'):'Your medal match is complete'):'Congratulations — you qualified for the '+(data.qualificationStageLabel||'quarter-finals')):qualificationDone?'Qualification complete — awaiting knockout draw':allMatchesOnly?'Follow the current fixtures and results':'Waiting for your next match';
 const recent=completed.slice().sort((a,b)=>(['Final','3rd','SF','QF'].indexOf(a.stage)<0?4:['Final','3rd','SF','QF'].indexOf(a.stage))-(['Final','3rd','SF','QF'].indexOf(b.stage)<0?4:['Final','3rd','SF','QF'].indexOf(b.stage))||(Number(new Date(b.finishedAt||0))-Number(new Date(a.finishedAt||0)))).slice(0,4);
 const groups=[...Array.from(new Set(all.map(m=>m.round))).sort((a,b)=>a-b).map(r=>({key:'r'+r,label:'Round '+r,matches:all.filter(m=>m.round===r)})),...['QF','SF','medals'].map(k=>({key:k,label:k==='QF'?'Quarter-finals':k==='SF'?'Semi-finals':compass?'Placement matches':'Medal matches',matches:knockoutMatches.filter(m=>k==='medals'?placementStages.includes(m.stage):m.stage===k)}))].filter(g=>g.matches.length);
 const wins=history.filter(m=>(winnerSide(m.result)==='A')===m.teamA.includes(pid)).length;
 return <div className="space-y-4">
 {tab==='live'&&<>{medalNotice||<section role="status" className={'rounded-xl p-4 '+(error?'bg-[#64748B] text-white':personal?(personal.actualMatchStartedAt?'bg-[#15803D]':'bg-[#B45309]')+' text-white':next?'bg-[#15803D] text-white':'bg-[#64748B] text-white')}>
 <h2 className="text-lg font-bold">{error?'Updates delayed — follow host instructions':data.finalised?'Tournament completed':personal?personal.actualMatchStartedAt?'Your match is in play':'Proceed to court':next?'You are up next — be ready':message}</h2>
 {personal&&!error&&<><div className="text-5xl font-black tabular-nums my-2">Court {personal.court}</div><div className="text-sm font-semibold">{title(personal)}</div><div className="mt-2 grid grid-cols-2 gap-3 text-sm"><div><div className="text-xs uppercase font-bold">Your partner</div>{team((personal.teamA.includes(pid)?personal.teamA:personal.teamB).filter(x=>x!==pid))}</div><div><div className="text-xs uppercase font-bold">Opponents</div>{(personal.teamA.includes(pid)?personal.teamB:personal.teamA).map(id=><div key={id}>{names[id]||'Participant'}</div>)}</div></div></>}
 </section>}{!medal&&bracket.length>0&&ownKnockout.length>0&&<p className="font-semibold text-sm">Qualified for the knockout stages · Partner: {team((ownKnockout[0].teamA.includes(pid)?ownKnockout[0].teamA:ownKnockout[0].teamB).filter(x=>x!==pid))}</p>}
 {current.length>0&&<><h2 className="font-black text-xl">Courts</h2><div className="grid md:grid-cols-2 gap-3">{current.slice().sort((a,b)=>a.court-b.court).map(card)}</div></>}
 {queue.length>0&&<><h2 className="font-black text-xl">Up next</h2>{queue.slice().sort((a,b)=>Number(own(b))-Number(own(a))).slice(0,4).map(card)}</>}
 {bracket.length>0&&current.length===0&&ownKnockout.filter(m=>!m.result).map(card)}
 {recent.length>0&&<><h2 className="font-black text-xl">Latest results</h2>{recent.map(card)}</>}</>}
 {tab==='fixtures'&&<><h2 className="font-black text-xl">My qualification fixtures</h2><p className="text-sm text-muted-foreground">{data.matches?.length||0} matches</p>{(data.matches||[]).map(card)}<section className="rounded-xl border p-4"><h3 className="font-bold">Important playing information</h3><p>Matches may not be played in round order. Courts are allocated when all four players and a court are available. Keep your Live tab open, remain near the courts and only proceed when your court is confirmed.</p></section></>}
 {tab==='knockout'&&<><h2 className="font-black text-xl">Knockout draw and results</h2><p>{ownKnockout.length?'Your matches are highlighted.':'Follow all remaining matches and results.'}</p>{groups.filter(g=>!g.key.startsWith('r')).reverse().map(g=><section key={g.key} className="space-y-2"><h3 className="font-bold">{g.label}</h3>{g.matches.map(card)}</section>)}</>}
 {tab==='results'&&<>{data.finalised&&<MedalPodium bracket={bracket} straightFinal={data.straightFinal===true} medalArtwork={data.medalArtwork} tournament={{...data.event,host_club_id:data.event.host_club_id||data.event.organiser?.id}}/>}{medalNotice}{data.finalised&&medalMatches.length>0&&<section className="space-y-2"><h2 className="font-bold text-xl">Medal match results</h2>{medalMatches.map(card)}</section>}<h2 className="font-black text-xl">{hostHistory?"Match history":"Tournament results"}</h2><p>{hostHistory||allMatchesOnly?completed.length+" confirmed match results":<>{history.length} played · {wins} won · {history.length-wins} lost</>}</p><div className="flex flex-wrap gap-2">{!allMatchesOnly&&<div className={hostHistory?"hidden":"contents"}><button aria-pressed={!mineOnly} className={'rounded border px-3 py-2 '+(!mineOnly?'bg-[#0C3769] text-white':'')} style={accentColor&&!mineOnly?{backgroundColor:accentColor}:undefined} onClick={()=>setMineOnly(false)}>All matches</button><button aria-pressed={mineOnly} className={'rounded border px-3 py-2 '+(mineOnly?'bg-[#0C3769] text-white':'')} style={accentColor&&mineOnly?{backgroundColor:accentColor}:undefined} onClick={()=>setMineOnly(true)}>My matches</button></div>}<select aria-label="Round or stage" className="rounded border bg-card px-3 py-2" value={roundFilter} onChange={e=>setRoundFilter(e.target.value)}><option value="all">All rounds</option>{groups.map(g=><option key={g.key} value={g.key}>{g.label}</option>)}</select></div>{groups.filter(g=>roundFilter==='all'||g.key===roundFilter).map(g=>{const ms=g.matches.filter(m=>allMatchesOnly||!mineOnly||own(m));return <section key={g.key} className="space-y-2"><h3 className="font-bold">{g.label} · {ms.filter(m=>m.result).length}/{ms.length} confirmed</h3>{ms.length?ms.map(card):<p>No personal matches in this stage.</p>}</section>})}</>}

 </div>
}
