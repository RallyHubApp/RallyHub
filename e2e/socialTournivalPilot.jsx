import React,{useEffect,useMemo,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {DEFAULT_SOCIAL,FORMATS,makeSocialSetup,forecastSocial,startSocialWave,finishSocialWave,
 socialPodium,socialTable,eligiblePilotHost} from '../src/lib/socialTournivalExperience.mjs';

const EVENT='family-practice';
const account='synthetic-host';
const grant={eventId:EVENT,accountId:account,role:'host',expiresAt:Date.now()+6*60*60*1000};
const numeric=(label,key,min,max,form,change)=> <label>{label}<input type="number" min={min} max={max}
 value={form[key]} onChange={e=>change(key,e.target.value)}/></label>;
const n=(state,list)=>list.map(id=>state.guests[id]).join(' & ');
function Estimate({state,remaining,open=true}){
 if(!state)return null;
 const forecast=forecastSocial(state,remaining);
 return <details className="card estimate" open={open}>
  <summary>Event time calculator</summary>
  <div className="forecast-block"><div><strong>{forecast.total} min</strong><small>Estimated session</small></div>
   <div><strong>{forecast.finish}</strong><small>Estimated finish</small></div>
   {forecast.headroom!==null&&<div><strong>{Math.abs(forecast.headroom)} min</strong>
    <small>{forecast.headroom<0?'Over booking':'Spare in booking'}</small></div>}
  </div>
  <p>{forecast.qualificationWaves} qualification waves + {forecast.knockoutWaves} knockout waves on {state.effectiveCourts} usable courts.</p>
  <p>{forecast.play} min play · {forecast.breaks} min changeovers · {forecast.prep} min prep</p>
  {state.current&&<p><b>{forecast.remaining} min estimated remaining from this wave.</b></p>}
  {Number(state.settings.courts)>state.effectiveCourts&&<p>An extra court doesn’t shorten this draw. There aren’t enough players for another doubles match.</p>}
  <small>Planning only. A booking overrun never blocks play.</small>
 </details>;
}
function Setup({form,change,preview,begin}){
 return <><section className="card"><h2>Set up your event</h2>
  <p>Type the guest names. Nobody needs club membership.</p>
  <div className="fields"><label>Event name<input value={form.name} onChange={e=>change('name',e.target.value)}/></label>
   {numeric('Booked courts','courts',2,4,form,change)}{numeric('Qualifying games per player','games',2,6,form,change)}
   <label>Knockout<select value={form.knockoutPairs} onChange={e=>change('knockoutPairs',e.target.value)}>
    <option value="2">Straight final</option><option value="4">Semi-finals, gold and bronze</option>
    <option value="8">Quarter-finals, semi-finals, gold and bronze</option>
   </select></label>
   <label>Scoring<select aria-label="Scoring" value={form.format} onChange={e=>change('format',e.target.value)}>
    {Object.entries(FORMATS).map(([v,label])=><option key={v} value={v}>{label}</option>)}
   </select></label>
   {form.format==='timed'&&numeric('Minutes per timed wave','minutes',2,60,form,change)}
   <label>Start time<input type="time" value={form.start} onChange={e=>change('start',e.target.value)}/></label>
   <label>Booking finish (optional)<input type="time" value={form.end} onChange={e=>change('end',e.target.value)}/></label>
  </div>
  <label>Guest names, one per line<textarea rows={10} value={form.names} onChange={e=>change('names',e.target.value)}/></label>
  <details><summary>Planning assumptions</summary><div className="fields">
    {numeric('Prep minutes','prep',0,45,form,change)}{numeric('Changeover minutes','changeover',0,15,form,change)}
    {form.format!=='timed'&&<>{numeric('Typical wave, minutes','pointWave',2,60,form,change)}
    {numeric('Medal wave, minutes','medalWave',2,60,form,change)}</>}
  </div></details>
 </section>
 <Estimate state={preview} remaining={Number(form.minutes)}/>
 <button className="primary" type="button" onClick={begin}>Create the draw</button>
 </>;
}
function Podium({state}){
 const podium=socialPodium(state); if(!state.done||!podium.length)return null;
 return <section className="card"><h2>Medal podium</h2><div className="podium">{podium.map(x=>
  <article key={x.medal} className={x.medal.toLowerCase()}><b>{x.medal}</b><p>{x.names.join(' & ')}</p></article>)}</div></section>;
}
function PlayerBoard({state}){
 const [chosen,setChosen]=useState('');
 if(!state)return <section className="card"><h2>Waiting for the host</h2><p>The draw will appear after setup.</p></section>;
 const own=wave=>!chosen||wave.courts.some(m=>[...m.teamA,...m.teamB].includes(chosen));
 return <>
  <section className="card"><h2>Player view</h2><p>Read only. Pick your name to see your own fixtures.</p>
   <label>Player name<select value={chosen} onChange={e=>setChosen(e.target.value)}>
    <option value="">All players</option>{Object.entries(state.guests).sort((a,b)=>a[1].localeCompare(b[1])).map(([id,name])=>
     <option key={id} value={id}>{name}</option>)}
   </select></label>
  </section>
  <Podium state={state}/>
  <section className="card"><h2>Fixtures and scores</h2>{state.waves.filter(own).map(w=><div className="round" key={w.title}>
   <h3>{w.title}</h3>{w.courts.filter(m=>!chosen||[...m.teamA,...m.teamB].includes(chosen)).map(m=>
    <div className="fixture" key={m.id}><small>{m.stage==='3rd'?'Bronze playoff':m.stage==='Final'?'Gold final':'Court '+m.court}</small>
     <span>{n(state,m.teamA)} vs {n(state,m.teamB)}</span>
     {m.result&&<b>{m.result.scoreA}–{m.result.scoreB}
     {m.result.method==='timed_serving_tiebreak'?' · serving team '+m.result.winner+' wins':''}</b>}
    </div>)}</div>)}</section>
  <section className="card"><h2>Standings</h2><ol className="standings">{socialTable(state).map(x=>
   <li key={x.id}><span>{x.name}</span> <b>{x.wins} wins · {x.played} played</b></li>)}</ol></section>
 </>;
}
function HostBoard({state,next,setNext,inputs,enter,start,save,simulate,now}){
 const wave=state.waves[state.index];
 const left=state.current?.endAt===null||!state.current?null:Math.max(0,Math.ceil((state.current.endAt-now)/1000));
 return <>
  <Podium state={state}/>
  {!state.done&&<section className="card">
   <h2>{wave.title}</h2>
   {state.settings.format==='timed'?<>
    <label>Next unstarted wave (minutes)<input type="number" min="2" max="60" value={next}
     onChange={e=>setNext(e.target.value)}/></label>
    {state.current&&<p role="status" data-testid="wave-timer"><b>{state.current.minutes} minutes on both current courts.</b>
     {' '}{Math.floor(left/60)}:{String(left%60).padStart(2,'0')} remaining. Changes above apply to the next wave.</p>}
    <p>At a tied whistle, the serving team wins. The recorded score stays level.</p>
   </>:<p>{FORMATS[state.settings.format]}. The time estimate doesn’t stop a match.</p>}
   {!state.current&&<button type="button" className="primary" onClick={start}>Start this wave</button>}
   <div className="courts">{wave.courts.map(m=>{
    const current=inputs[m.id]||{},equal=current.a!==undefined&&current.a!==''&&current.b!==undefined&&current.b!==''&&Number(current.a)===Number(current.b);
    return <article className="court" key={m.id} data-testid={'court-'+m.court}
     data-cutoff={state.current?.matches.find(x=>x.id===m.id)?.endAt??''}>
     <h3>Court {m.court}{m.stage==='Final'?' · Gold':m.stage==='3rd'?' · Bronze':''}</h3>
     <p>{n(state,m.teamA)}<br/><strong>vs</strong><br/>{n(state,m.teamB)}</p>
     {state.current&&<><div className="fields scores">
      <label>Team A score<input type="number" min="0" max="99" value={current.a??''} onChange={e=>enter(m.id,'a',e.target.value)}/></label>
      <label>Team B score<input type="number" min="0" max="99" value={current.b??''} onChange={e=>enter(m.id,'b',e.target.value)}/></label>
     </div>{state.settings.format==='timed'&&equal&&<label>Serving at the whistle<select value={current.serving||''}
      onChange={e=>enter(m.id,'serving',e.target.value)}>
      <option value="">Choose team</option><option value="A">Team A</option><option value="B">Team B</option></select></label>}</>}
    </article>})}</div>
   {state.current&&<div className="actions"><button type="button" className="primary" onClick={save}>Save wave scores</button>
    {simulate&&<button type="button" onClick={simulate}>Simulate this wave</button>}</div>}
  </section>}
  <Estimate state={state} remaining={Number(next)||state.settings.minutes} open={false}/>
 </>;
}
function App(){
 const [view,setView]=useState('host'),[form,F]=useState({...DEFAULT_SOCIAL}),[state,S]=useState(null),
 [error,E]=useState(''),[next,N]=useState(DEFAULT_SOCIAL.minutes),[inputs,I]=useState({}),[time,T]=useState(Date.now());
 const proposed=useMemo(()=>{try{return makeSocialSetup(form,EVENT)}catch{return null}},[form]);
 useEffect(()=>{const handle=setInterval(()=>T(Date.now()),500);return()=>clearInterval(handle)},[]);
 const command=fn=>{E('');try{
  if(view!=='host'||!eligiblePilotHost(EVENT,grant,account,Date.now()))throw Error('Host access is required.');
  fn();
 }catch(e){E(e.message)}};
 const start=()=>command(()=>{const at=Date.now();T(at);S(startSocialWave(state,next,at));I({})});
 const finish=(values)=>command(()=>{S(finishSocialWave(state,values));I({})});
 function simulate(){
  const wave=state.waves[state.index];
  const values=Object.fromEntries(wave.courts.map((m,i)=>{
   const a=state.settings.format==='timed'?9:11,b=3+(state.index+i*2)%6;
   return [m.id,i%2?{a:b,b:a}:{a,b}];
  }));
  finish(values);
 }
 return <div className="shell">
  <header><span className="eyebrow">RALLYHUB · PRIVATE PRACTICE</span>
   <h1>{state?.settings.name||'Social Tournival'}</h1>
   <p>A small competition for friends, with no membership, payments or messages.</p></header>
  <nav aria-label="Demo views">
   <button type="button" aria-pressed={view==='host'} onClick={()=>{setView('host');E('')}}>Host view</button>
   <button type="button" aria-pressed={view==='player'} onClick={()=>{setView('player');E('')}}>Player preview</button>
  </nav>
  <p className="banner">This offline demo shares scores between these two views on this device only. It doesn’t create a live event or a link to send.</p>
  <main>
   {error&&<p className="error" role="alert">{error}</p>}
   {view==='player'?<PlayerBoard state={state}/>:state?
    <HostBoard state={state} next={next} setNext={N} inputs={inputs}
     enter={(id,key,value)=>I(old=>({...old,[id]:{...old[id],[key]:value}}))}
     start={start} save={()=>finish(inputs)} simulate={simulate} now={time}/>:
    <Setup form={form} change={(key,value)=>F(old=>{
     const v={...old,[key]:value};
     if(key==='format'&&value!=='timed')v.pointWave=value==='first_11_by2'?17:15;
     return v;
    })} preview={proposed} begin={()=>command(()=>{
     const s=makeSocialSetup(form,EVENT);S(s);N(s.settings.minutes);
    })}/>}
  </main>
  <footer>Practice only. Reload to reset the demo.</footer>
 </div>;
}
export {Estimate,Setup,HostBoard};
const offlineRoot=document.getElementById('pilot');
if(offlineRoot)createRoot(offlineRoot).render(<App/>);
