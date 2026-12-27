import React,{useEffect,useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import {base44} from '@/api/base44Client';
async function request(body){
 const r=await base44.functions.invoke('socialTournivalAdminMonitor',body);
 if(!r.data||r.data.error)throw Object.assign(Error(r.data?.error||'Monitor unavailable.'),{status:r.status||500});
 return r.data;
}
const date=value=>{
 if(!value)return 'Unavailable';
 const d=new Date(/Z$|[+-]\d\d:\d\d$/.test(value)?value:value+'Z');
 return Number.isNaN(d.getTime())?'Unavailable':new Intl.DateTimeFormat('en-IE',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Dublin'}).format(d)+' (Irish time)';
};
const style='rounded-xl border bg-card p-3 space-y-2';
const medalIcon={Gold:'🥇',Silver:'🥈',Bronze:'🥉'};
function NamedResults({detail}){
 return <div className="space-y-4">
  {!!detail.podium?.length&&<section aria-label="Medal winners" className="rounded-xl border bg-muted/30 p-3 space-y-2"><h4 className="font-bold text-lg">Medal winners</h4>
   {detail.podium.map(p=><div key={p.medal} className="flex items-start gap-2"><span aria-hidden="true" className="text-xl">{medalIcon[p.medal]}</span><div className="min-w-0"><span className="font-semibold">{p.medal}</span><p className="break-words">{p.names.join(' & ')}</p></div></div>)}
  </section>}
  {!!detail.roster?.length&&<section aria-label="Player roster"><h4 className="font-bold text-lg mb-2">Players ({detail.roster.length})</h4><ul className="grid grid-cols-2 gap-2">{detail.roster.map((n,i)=><li className="rounded-lg border p-2 text-sm break-words" key={i}>{n}</li>)}</ul></section>}
  {!!detail.qualification?.length&&<details className="rounded-lg border p-3"><summary className="font-bold cursor-pointer">Qualification standings</summary><div className="overflow-x-auto mt-2"><table className="w-full text-sm text-left"><thead><tr className="border-b"><th className="p-1">Player</th><th className="p-1 text-right">Played</th><th className="p-1 text-right">Won</th><th className="p-1 text-right">Lost</th><th className="p-1 text-right">+/−</th></tr></thead><tbody>{detail.qualification.map((p,i)=><tr className="border-b" key={i}><td className="p-1 break-words">{p.name}</td><td className="p-1 text-right">{p.played}</td><td className="p-1 text-right">{p.wins}</td><td className="p-1 text-right">{p.losses}</td><td className="p-1 text-right">{p.diff>0?'+'+p.diff:p.diff}</td></tr>)}</tbody></table></div></details>}
  <section aria-label="Match results" className="space-y-3"><h4 className="font-bold text-lg">Match results</h4>{detail.waves.map((wave,i)=><div key={i} className="border-t pt-2 space-y-2"><h5 className="font-bold">{wave.title}</h5>
    {wave.courts.map((court,j)=><div key={j} className="rounded-lg border p-2 space-y-1">
     <p className="font-semibold">Court {court.court} · {court.score?court.score.a+'–'+court.score.b:'No score'} · {court.status}</p>
     {court.teamA?.length>0&&court.teamB?.length>0&&<div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-sm">
      <p className={'break-words '+(court.winner==='A'?'font-bold text-green-700 dark:text-green-300':'')}>{court.teamA.join(' & ')}{court.winner==='A'&&<span className="block text-xs">Winner</span>}</p>
      <span className="text-muted-foreground">v</span>
      <p className={'break-words '+(court.winner==='B'?'font-bold text-green-700 dark:text-green-300':'')}>{court.teamB.join(' & ')}{court.winner==='B'&&<span className="block text-xs">Winner</span>}</p>
     </div>}
    </div>)}
    {!!wave.resting?.length&&<p className="text-sm break-words">Resting: {wave.resting.join(', ')}</p>}
   </div>)}</section>
 </div>;
}
function EventSummary({item}){
 return <><h3 className="font-bold break-words text-lg">{item.title}</h3>
  <p>Host: {item.host}</p><p className="font-semibold">{item.status}</p>
  <p>{item.players} players · {item.courts} courts · {item.saved} scores saved ({item.confirmed} confirmed)</p>
  {item.round&&<p>Round: {item.round}</p>}<p className="text-sm">Last recorded activity: {date(item.updated)}</p></>;
}
export default function SocialAdminMonitor({invoke=request}){
 const [open,O]=useState(false),[page,P]=useState(0),[list,L]=useState(null),[selected,S]=useState(''),[detail,D]=useState(null),[error,E]=useState(''),[busy,B]=useState(false),[reload,R]=useState(0),[last,T]=useState(null);
 const serial=useRef(0);
 useEffect(()=>{
  if(!open)return;
  let alive=true, pending=false;const generation=++serial.current;
  const refresh=async()=>{
   if(!alive||pending)return;pending=true;B(true);
   try{const data=await invoke(selected?{action:'detail',event:selected}:{action:'list',page});
    if(!alive||generation!==serial.current)return;
    if(selected)D(data.event);else L(data);
    E('');T(Date.now());
   }catch(e){if(!alive)return;D(null);L(null);T(null);E(e?.response?.data?.error||e?.message||'Monitor unavailable.');}
   finally{pending=false;if(alive)B(false);}
  };
  void refresh();
  const interval=selected?setInterval(()=>{if(document.visibilityState==='visible')void refresh();},30000):null;
  return()=>{alive=false;if(interval)clearInterval(interval);};
 },[open,page,selected,reload,invoke]);
 const select=event=>{D(null);E('');T(null);S(event);};
 return <section aria-label="Tournament monitor" className="rounded-2xl border bg-card p-4 space-y-3">
  <h2 className="text-xl font-black">Tournament monitor</h2>
  <p>Read-only support view for Social Tournival. No scoring, editing or access changes. Shows results recorded on RallyHub, not whether someone is currently signed in.</p>
  {!open?<Button className="min-h-11" onClick={()=>O(true)}>Open tournament monitor</Button>:<>
   <div className="flex flex-wrap gap-2">
    {selected&&<Button variant="outline" onClick={()=>select('')}>Back to tournaments</Button>}
    <Button variant="outline" disabled={busy} onClick={()=>R(v=>v+1)}>Refresh</Button>
    <Button variant="ghost" onClick={()=>{O(false);select('');L(null);}}>Close monitor</Button>
   </div>
   {busy&&<p role="status">Checking recorded progress…</p>}{error&&<p role="alert">{error}</p>}
   {last&&<p className="text-sm">Last checked: {new Date(last).toLocaleTimeString('en-IE')}</p>}
   {selected?detail&&<article className={style}><EventSummary item={detail}/>
    <p className="text-sm">Updates every 30 seconds while this view is open.</p>
    <NamedResults detail={detail}/>
   </article>:list&&<>
    {!list.events.length&&<p>No independent tournaments found on this page.</p>}
    <div className="grid gap-3 sm:grid-cols-2">{list.events.map(item=><article key={item.event} className={style}><EventSummary item={item}/>
     <Button variant="outline" className="min-h-11" onClick={()=>select(item.event)}>View progress</Button></article>)}</div>
    <div className="flex flex-wrap items-center gap-2"><Button variant="outline" disabled={busy||page===0} onClick={()=>{L(null);P(p=>p-1);}}>Previous page</Button>
    <span>Page {page+1}</span><Button variant="outline" disabled={busy||!list.next} onClick={()=>{L(null);P(p=>p+1);}}>Next page</Button></div>
   </>}
  </>}
 </section>;
}

