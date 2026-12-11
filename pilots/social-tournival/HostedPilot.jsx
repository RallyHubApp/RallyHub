import React,{useEffect,useMemo,useState} from 'react';
import {Estimate,Setup,HostBoard} from '../../e2e/socialTournivalPilot.jsx';
import {DEFAULT_SOCIAL,makeSocialSetup} from '../../src/lib/socialTournivalExperience.mjs';
import {RALLYHUB_BRAND} from '../../src/lib/rallyhubBrand.js';

const suite='socialPilot';
const playerPath='/social/player';
const titleLogo=RALLYHUB_BRAND.primary;
const relativePath=()=>location.pathname+location.search;
const readToken=()=>location.hash.slice(1);
const defaultSetup={...DEFAULT_SOCIAL,names:''};
async function invoke(client,body){
 try{
  const {data}=await client.functions.invoke(suite,body);
  if(!data||data.error)throw Object.assign(Error(data?.error||'No rehearsal response.'),{status:503});
  return data;
 }catch(error){
  if(error.response?.data?.error)throw Object.assign(Error(error.response.data.error),{status:error.response.status});
  throw error;
 }
}
function Frame({label,title,children}){
 return <div className="shell">
  <header><img src={titleLogo} alt="RallyHub" width="220" height="58" style={{width:'min(220px,70vw)',height:'auto'}}/>
    <span className="eyebrow">{label}</span><h1>{title||'Social Tournival'}</h1></header>
  <main>{children}</main><footer>Private pilot · Only use participant names they are happy to share.</footer></div>;
}
function PublicBoard({board}){
 const [chosen,setChosen]=useState('');
 const filter=match=>!chosen||match.players.includes(chosen);
 return <>
  {board.players.length>0&&<section className="card"><label>Player name<select value={chosen} onChange={e=>setChosen(e.target.value)}>
   <option value="">All players</option>{[...board.players].sort((a,b)=>a.name.localeCompare(b.name,'en-IE',{sensitivity:'base'})).map(p=>
    <option key={p.id} value={p.id}>{p.name}</option>)}</select></label></section>}
  {board.medals.length>0&&<section className="card"><h2>Medal podium</h2><div className="podium">{board.medals.map(m=>
   <article key={m.medal} className={m.medal.toLowerCase()}><b>{m.medal}</b><p>{m.names.join(' & ')}</p></article>)}</div></section>}
  <section className="card"><h2>Fixtures and scores</h2>{board.waves.map((w,i)=>w.courts.some(filter)&&
   <div className="round" key={w.title}><h3>{w.title}{i===board.currentIndex?' · In play':''}</h3>
    {w.courts.filter(filter).map(m=><div className="fixture" key={m.id}><small>{m.stage==='3rd'?'Bronze playoff':m.stage==='Final'?'Gold final':'Court '+m.court}</small>
     <span>{m.teams.map(names=>names.join(' & ')).join(' vs ')}</span>
     {m.result&&<b>{m.result.scoreA}–{m.result.scoreB}
     {m.result.method==='timed_serving_tiebreak'?' · serving team '+m.result.winner+' wins':''}</b>}
    </div>)}</div>)}</section>
  <section className="card"><h2>Standings</h2><ol className="standings">{board.standings.map(m=><li key={m.id}><span>{m.name}</span> <b>{m.wins} wins · {m.played} played</b></li>)}</ol></section>
 </>;
}
export function SocialPilotPlayer({base44,token}){
 const [board,setBoard]=useState(null),[error,setError]=useState('');
 useEffect(()=>{
  let stopped=false,timer;
  const secret=token??readToken();
  if(!/^[a-f0-9]{48}$/.test(secret)){setBoard(null);setError('This player link is unavailable.');return;}
  async function poll(){
   let delay=5000;
   try{
    const result=await invoke(base44,{action:'player',token:secret});
    if(!stopped){setBoard(result.board);setError('');}
    delay=result.board?.medals?.length?12000:5000;
   }catch(error){
    if(!stopped){setBoard(null);setError(error.status===404?'This player link is unavailable.':'Cannot refresh the player view.');}
    delay=error.status===404?0:15000;
   }
   if(!stopped&&delay)timer=setTimeout(poll,delay);
  }
  poll();
  return ()=>{stopped=true;clearTimeout(timer);};
 },[base44,token]);
 return <Frame label="Read-only player view" title={board?.title}>
  {error?<p className="card" role="alert">{error}</p>:board?<PublicBoard board={board}/>:<p role="status">Opening the draw…</p>}
 </Frame>;
}
export function SocialPilotHost({base44,event,onSignIn}){
 const [snapshot,setSnapshot]=useState(null),[form,setForm]=useState(defaultSetup),[error,setError]=useState('');
 const [status,setStatus]=useState(0),[saving,setSaving]=useState(false),[next,setNext]=useState(DEFAULT_SOCIAL.minutes);
 const [now,setNow]=useState(Date.now()),[inputs,setInputs]=useState({}),[playerLink,setPlayerLink]=useState(''),[notice,setNotice]=useState('');
 const state=snapshot?.state;
 const preview=useMemo(()=>{try{return makeSocialSetup(form,'local-preview');}catch{return null;}},[form]);
 const read=async()=>{
  setError('');setStatus(0);setInputs({});
  try{
   const row=await invoke(base44,{action:'load',event});
   setSnapshot(row);
   setNext(row.state?.settings.minutes||DEFAULT_SOCIAL.minutes);
   setForm(old=>({...old,name:row.state?.settings.name||row.title}));
  }catch(error){setSnapshot(null);setError(error.message);setStatus(error.status||503);}
 };
 useEffect(()=>{read();},[base44,event]);
 useEffect(()=>{if(!state?.current)return;const t=setInterval(()=>setNow(Date.now()),500);return()=>clearInterval(t);},[state?.current]);
 const save=async(action,extras={})=>{
  if(saving||!snapshot)return;
  setSaving(true);setError('');setNotice('');
  try{
   const result=await invoke(base44,{action,event,revision:snapshot.revision,...extras});
   setSnapshot(result);
   if(action==='setup')setNext(result.state.settings.minutes);
   if(action==='finish')setInputs({});
   if(result.playerToken)setPlayerLink(new URL(playerPath+'#'+result.playerToken,location.origin).href);
  }catch(error){
   setError(error.message);
   if(error.status===401||error.status===404){setSnapshot(null);setPlayerLink('');}
   setStatus(error.status||503);
  }finally{setSaving(false);}
 };
 return <Frame label="Organiser view" title={state?.settings.name||snapshot?.title}>
  {error&&<p className="error" role="alert">{error}</p>}
  {status===401&&onSignIn&&<button type="button" onClick={()=>onSignIn(relativePath())}>Sign in to RallyHub</button>}
  {status===409&&<button type="button" onClick={read}>Reload current event</button>}
  {!snapshot&&!error&&<p role="status">Opening the event…</p>}
  {snapshot&&<fieldset disabled={saving||status===409} style={{border:0,padding:0,margin:0}}>
   {state?<><section className="card" aria-label="Player link">
    {playerLink?<><a href={playerLink} target="_blank" rel="noopener noreferrer">Open player view</a>{' '}
      <button type="button" onClick={async()=>{try{await navigator.clipboard.writeText(playerLink);setNotice('Player link copied.');}catch{setNotice('Copy the address from the player view link.');}}}>Copy player link</button></>:null}
    <p>{playerLink?'Generating again replaces the existing link.':'Generate a read-only link for players. Generating replaces any previous link.'}</p>
    <button type="button" onClick={()=>save('issue_player')}>Generate new player link</button>
    {notice&&<p role="status">{notice}</p>}
   </section>
   <HostBoard state={state} next={next} setNext={setNext} inputs={inputs}
    enter={(id,key,value)=>setInputs(old=>({...old,[id]:{...old[id],[key]:value}}))}
    now={now} start={()=>save('start',{minutes:next})} save={()=>save('finish',{scores:inputs})}/></>:
   <Setup form={form} change={(key,value)=>setForm(old=>({...old,[key]:value}))} preview={preview}
      begin={()=>save('setup',{settings:form})}/>}
  </fieldset>}
 </Frame>;
}
