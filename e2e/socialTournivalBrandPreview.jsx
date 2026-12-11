import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Button} from '../src/components/ui/button';
import BrandedHostFrame from '../src/components/sporting/BrandedHostFrame';
import BrandedPlayerFrame from '../src/components/sporting/BrandedPlayerFrame';
import TournivalCourtGrid from '../src/components/tournival/TournivalCourtGrid';
import PlayerSport from '../src/components/tournival/PlayerSport';
import {validateTournivalScore} from '../src/lib/tournivalEngine';
import {RALLYHUB_BRAND} from '../src/lib/rallyhubBrand';
import '../src/index.css';
const brand={...RALLYHUB_BRAND,name:'RallyHub',logo:'__SOCIAL_PRIMARY_MARK__',footerLogo:'__SOCIAL_REVERSED_MARK__'};
const guestNames=['Alex','Avery','Chris','Dara','Jamie','Jo','Morgan','Nicky','Robin','Sam'];
const names=Object.fromEntries(guestNames.map((name,i)=>['g'+(i+1),name]));
const fixtures=[
 {id:'m1',court:1,round:1,status:'playing',teamA:['g1','g4'],teamB:['g2','g6'],actualMatchStartedAt:Date.now()},
 {id:'m2',court:2,round:1,status:'playing',teamA:['g3','g8'],teamB:['g5','g7'],actualMatchStartedAt:Date.now()},
 {id:'m3',court:null,round:2,ready:true,status:'waiting',teamA:['g1','g9'],teamB:['g5','g10']}
];
function Preview(){
 const [view,setView]=useState(new URLSearchParams(location.search).get('view')==='player'?'player':'host');
 const [host,setHost]=useState('scores'),[player,setPlayer]=useState('live'),[selected,setSelected]=useState('g1');
 const [matches,setMatches]=useState(fixtures),[score,setScore]=useState({}),[error,setError]=useState('');
 const label=ids=>ids.map(id=>names[id]).join(' & ');
 const completed=matches.filter(m=>m.result);
 const event={name:'Christmas Social Tournival'};
 const startTabs=[{key:'scores',label:'Courts & Scores'},{key:'knockout',label:'Knockout'},{key:'timing',label:'Schedule'},{key:'matches',label:'Match History'}];
 const edited=(id,side,val)=>setScore(old=>({...old,[id]:{...old[id],[side]:val}}));
 const save=m=>{
  const values=score[m.id];
  const scoreA=Number(values?.A),scoreB=Number(values?.B);
  const result=values?.A!==''&&values?.B!==''&&validateTournivalScore(scoreA,scoreB,'first_11_by1').valid?{scoreA,scoreB,winner:scoreA>scoreB?'A':'B'}:null;
  if(!result){setError('Enter both scores. This sample uses first to 11, win by one.');return;}
  setError('');
  setMatches(old=>old.map(x=>x.id===m.id?{...x,status:'completed',result,finishedAt:Date.now()}:x));
 };
 const switcher=<section className="mx-auto max-w-4xl border bg-card rounded-xl p-3 mt-2 mb-3 flex flex-wrap items-center gap-2" aria-label="Private preview selector"><span className="font-semibold text-sm mr-auto">Private preview · sample names and scores only</span><Button variant={view==='host'?'default':'outline'} size="sm" onClick={()=>setView('host')}>Host link preview</Button><Button variant={view==='player'?'default':'outline'} size="sm" onClick={()=>setView('player')}>Player link preview</Button></section>;
 const data={player:{id:selected},event,allMatches:matches,matches:matches.filter(m=>[...m.teamA,...m.teamB].includes(selected)),displayNames:names,stage:'live'};
 return <>{switcher}{view==='host'?<BrandedHostFrame brand={brand} title="Social Tournival" subtitle={event.name} hostName="Sample organiser" activeTab={host} onTab={setHost} hostTabs={startTabs}>
  {host==='scores'&&<div className="space-y-4">
  <section className="rounded-xl border bg-card p-3" aria-label="Next host action"><p className="text-xs font-bold uppercase text-muted-foreground">Next host action</p><p className="font-semibold">Record the scores on Courts 1 and 2.</p></section>
  <h2 className="text-xl font-black">Live courts</h2>
  {error&&<p role="alert">{error}</p>}
  <TournivalCourtGrid numCourts={2}>{matches.filter(m=>m.court).map(m=><article key={m.id} className="rounded-2xl overflow-hidden border border-blue-400 bg-card">
    <header className="flex items-center justify-between p-3 text-white" style={{background:m.result?brand.navy:brand.green}}>
      <strong>Court {m.court} · Round {m.round}</strong><span className="text-xs font-bold">{m.result?'COMPLETE':'IN PLAY'}</span></header>
    <div className="p-3 space-y-3">{['A','B'].map(side=><label key={side} className="flex items-center justify-between gap-2">
      <span className="font-semibold">{label(m['team'+side])}</span>{m.result?<strong>{m.result['score'+side]}</strong>:<input className="w-16 min-h-11 rounded-lg border bg-background text-center text-lg" aria-label={'Court '+m.court+' Team '+side+' score'} inputMode="numeric" value={score[m.id]?.[side]||''} onChange={e=>edited(m.id,side,e.target.value)}/>}</label>)}
      {!m.result&&<Button className="w-full" onClick={()=>save(m)}>Save Score &amp; End Match</Button>}</div></article>)}</TournivalCourtGrid>
  <section className="rounded-xl border bg-card p-3"><h2 className="text-lg font-bold">Upcoming matches</h2><p>{label(matches[2].teamA)} vs {label(matches[2].teamB)}</p></section></div>}
  {host==='knockout'&&<section className="rounded-xl border bg-card p-3"><h2 className="font-bold">Knockout</h2><p>Qualification is in progress. This preview shows the live court layout.</p></section>}
  {host==='timing'&&<section className="rounded-xl border bg-card p-3"><h2 className="font-bold">Tournament Time Tracker</h2><p>Example booking: 14:00–16:00 · 2 courts.</p></section>}
  {host==='matches'&&<section className="rounded-xl border bg-card p-3"><h2 className="font-bold">Match history</h2>{completed.length?completed.map(m=><p key={m.id}>Court {m.court}: {label(m.teamA)} {m.result.scoreA}–{m.result.scoreB} {label(m.teamB)}</p>):<p>No scores confirmed yet.</p>}</section>}
 </BrandedHostFrame>:<BrandedPlayerFrame brand={brand} title="Social Tournival" event={event} stage="live" activeTab={player} onTab={setPlayer} hasResults={!!completed.length}>
  <label className="block rounded-xl border bg-card p-3 text-sm font-semibold">Choose your name<select aria-label="Choose your name" className="ml-3 border rounded-md bg-background p-2" value={selected} onChange={e=>setSelected(e.target.value)}>{Object.entries(names).map(([id,name])=><option key={id} value={id}>{name}</option>)}</select></label>
  {['fixtures','live','results'].includes(player)?<PlayerSport data={data} tab={player}/>:<section className="rounded-xl border bg-card p-3"><h2 className="font-bold">{player==='venue'?'Venue & contact':player==='info'?'Event Info':'My Event'}</h2><p>Christmas Social Tournival · Sample event · 2 courts</p></section>}
 </BrandedPlayerFrame>}</>;
}
createRoot(document.getElementById('social-preview')).render(<Preview/>);
