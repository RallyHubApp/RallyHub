import CompetitionSafetyControl from '@/components/safety/CompetitionSafetyControl';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Link,useLocation,useNavigate,useParams} from 'react-router-dom';
import {base44} from '@/api/base44Client';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';
import BrandedHostFrame from '@/components/sporting/BrandedHostFrame';
import BrandedPlayerFrame from '@/components/sporting/BrandedPlayerFrame';
import TournivalCourtGrid from '@/components/tournival/TournivalCourtGrid';
import SocialKnockoutReview from '@/components/tournival/SocialKnockoutReview';
import SocialQualificationDraw from '@/components/tournival/SocialQualificationDraw';
import MedalPodium from '@/components/tournival/MedalPodium';
import PlayerSport from '@/components/tournival/PlayerSport';
import {NATIVE_HALL_VOICE_MODE,warmRallyHubVoiceInventory,unlockRallyHubAudio,playRallyHubSignal,speakRallyHub} from '@/lib/rallyHubHallAudio.js';
import {RALLYHUB_BRAND} from '@/lib/rallyhubBrand';
import {DEFAULT_SOCIAL,FORMATS,makeSocialSetup,socialQualificationOptions,forecastSocial,socialTable,socialTimedMinutes,SOCIAL_TIMING_KEYS} from '@/lib/socialTournivalExperience.mjs';

const brand={name:'RallyHub',logo:RALLYHUB_BRAND.primary,footerLogo:RALLYHUB_BRAND.reversed,navy:RALLYHUB_BRAND.navy,green:RALLYHUB_BRAND.green};
const base='/social-tournival';
const hostHref=id=>base+'/host/'+id;
const playerHref=id=>base+'/player/'+id;
const windows=new Intl.Collator('en-IE',{sensitivity:'base'});
const defaults={...DEFAULT_SOCIAL,name:'Christmas Social Tournival'};
const hostTabs=[{key:'draw',label:'Draw'},{key:'run',label:'Live Scoring'},{key:'setup',label:'Event Setup'},{key:'standings',label:'Standings'},{key:'knockout',label:'Knockout'}];
const box='rounded-2xl border bg-card p-4 space-y-3';
const errText=e=>e?.response?.data?.error||e?.message||'Cannot open the rehearsal.';
const isConflict=e=>e?.status===409||e?.response?.status===409;
const getURL=path=>new URL(path,location.origin).href;
async function request(body){
 const r=await base44.functions.invoke('socialTournivalTrial',body);
 if(!r.data||r.data.error)throw Object.assign(Error(r.data?.error||'Social Tournival is unavailable.'),{status:r.status||500});
 return r.data;
}
function ErrorLine({value}){return value?<p role="alert" className="rounded-lg border border-destructive/40 bg-card p-3">{value}</p>:null;}
const labelFor=(state,ids)=>ids.map(id=>state.guests[id]).join(' & ');
const modeLabel=(minute,now)=>{const s=Math.max(0,Math.ceil((minute-now)/1000));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');};

function Setup({form,set,busy,preview,onSubmit,onError,onSaveTiming}){
 const num=(title,key,min,max,fallback='')=><label className="grid gap-1">{title}<Input type="number" min={min} max={max} value={form[key]??fallback} onChange={e=>set(key,e.target.value)}/></label>;
 const info=preview&&forecastSocial(preview), players=form.names.split(/\n/).filter(n=>n.trim()).length;
 let nextStageIndex=info?.qualificationWaves??0;
 const stageMinutes=(first,count)=>info.lengths.slice(first,first+count).reduce((sum,m)=>sum+m,0);
 const plannedStages=preview?.slots.map(({type,matches})=>{
  const n=Math.ceil(matches/preview.effectiveCourts), minutes=stageMinutes(nextStageIndex,n);
  nextStageIndex+=n;
  const title={quarter:'quarter-final',semi:'semi-final',medals:matches===1?'final':'gold final + bronze'}[type];
  return minutes+' min '+title+' ('+n+' '+(n===1?'wave':'waves')+')';
 }).join(' · ');
 const options=socialQualificationOptions(players,form.courts), byWaves=form.qualificationBasis==='waves';
 const waveValid=options.some(o=>o.waves===Number(form.qualificationWaves));
 const format=Number(form.knockoutPairs);
 const shownKnockout=format*2>players;
 const chooseBasis=value=>{
  set('qualificationBasis',value);
  if(value==='waves')set('qualificationWaves',preview?.rounds.length??'');
 };
 const spreadsheet=async file=>{
  if(!file)return;
  try{
   if(file.size>500000||!/\.xlsx$/i.test(file.name))throw Error('Use an .xlsx file under 500 KB with names in the first column.');
   const {Workbook,default:excel}=await import('exceljs');
   const workbook=new (Workbook||excel.Workbook)();await workbook.xlsx.load(await file.arrayBuffer());
   const sheet=workbook.worksheets[0];if(!sheet)throw Error('No worksheet found.');
   const names=[];
   for(let i=1;i<=Math.min(sheet.rowCount,50);i++){
    const name=sheet.getRow(i).getCell(1).text.trim();
    if(!name||(!names.length&&/^(?:name|player|full name|player name)$/i.test(name)))continue;
    names.push(name);
   }
   if(names.length<8||names.length>16)throw Error('Put 8 to 16 different player names in the first column.');
   set('names',names.join('\n'));onError('');
  }catch(e){onError(errText(e));}
 };
 return <section className={box}>
   <h2 className="text-xl font-black">Set up your event</h2>
   <div className="grid gap-3 sm:grid-cols-2">
    <label className="grid gap-1">Event name<Input value={form.name} maxLength={90} onChange={e=>set('name',e.target.value)}/></label>
    {num('Booked courts','courts',2,4)}
    <label className="grid gap-1">Plan qualification by<select className="h-10 rounded border bg-background px-2" value={byWaves?'waves':'games'} onChange={e=>chooseBasis(e.target.value)}>
     <option value="games">Games per player</option><option value="waves">Qualification waves</option>
    </select></label>
    {byWaves?<><label className="grid gap-1">Qualification waves<select className="h-10 rounded border bg-background px-2" value={waveValid?form.qualificationWaves:''} onChange={e=>set('qualificationWaves',e.target.value)}>
     <option value="">Choose fair waves</option>{options.map(o=><option key={o.waves} value={o.waves}>{o.waves} waves · {o.games} games each{preview?' · '+forecastSocial({...preview,rounds:Array(o.waves).fill(null),waves:[]}).total+' min est.':''}</option>)}
    </select></label><p className="text-sm">Only counts that give every player equal games are shown. Change courts or player count for other options.</p></>:num('Qualifying games per player','games',2,6)}
    <label className="grid gap-1">Knockout<select className="h-10 rounded border bg-background px-2" value={form.knockoutPairs} onChange={e=>set('knockoutPairs',e.target.value)}>
     <option value="2">Straight final</option><option value="4">Semi-finals, gold and bronze</option><option value="8" disabled={players<16}>Quarter-finals, semi-finals, gold and bronze (16 players)</option>
    </select></label>
    {shownKnockout&&<p className="text-sm">Choose a knockout with enough players. Semi-finals need 8; quarter-finals need 16.</p>}
    <label className="grid gap-1">Scoring<select className="h-10 rounded border bg-background px-2" value={form.format} onChange={e=>set('format',e.target.value)}>{Object.entries(FORMATS).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>
    {form.format==='timed'&&num('Minutes per timed wave','minutes',2,60)}
    <label className="grid gap-1">Start time<Input type="time" value={form.start} onChange={e=>set('start',e.target.value)}/></label>
    <label className="grid gap-1">Booking finish (optional)<Input type="time" value={form.end} onChange={e=>set('end',e.target.value)}/></label>
   </div>
   <label className="grid gap-1">Knockout seeding<select className="h-10 rounded border bg-background px-2" value={form.seedMode} onChange={e=>set('seedMode',e.target.value)}>
     <option value="standings">Standings only</option><option value="blend">Original seeds 75% · qualification standings 25%</option>
   </select></label>
   {form.seedMode==='blend'&&<p className="text-sm">Enter players in manual seed order below: strongest first. Standings still determine who qualifies.</p>}
   <label className="grid gap-1">Player names, one per line<Textarea rows={6} value={form.names} maxLength={800} onChange={e=>set('names',e.target.value)}/></label>
   <label className="grid gap-1">Load names from Excel (.xlsx)<Input type="file" accept=".xlsx" onChange={e=>spreadsheet(e.target.files?.[0])}/></label>
   <p className="text-sm text-muted-foreground">Names stay in this event. Nothing is imported into a club roster.</p>
   <details><summary className="cursor-pointer">Planning assumptions</summary><div className="mt-2 grid gap-2 sm:grid-cols-2">
    {num('Setup, nets and warm-up (minutes)','prep',0,45)}{num('Changeover and score entry (minutes)','changeover',0,15)}
    {form.format==='timed'?<>
     {num('Timed semi-final / quarter-final wave (minutes)','semiMinutes',2,60,form.minutes)}
     {num('Timed final / medal wave (minutes)','finalMinutes',2,60,form.minutes)}
    </>:<>
     {num('Qualifying wave estimate (minutes)','pointWave',2,60)}
     {num('Semi-final / quarter-final estimate (minutes)','earlyWave',2,60,form.pointWave)}
     {num('Final / medal wave estimate (minutes)','medalWave',2,60)}
    </>}
   </div></details>
   {info&&<div role="status" className="rounded-lg border bg-secondary/60 p-3"><strong>{info.total} minutes total · finish around {info.finish}</strong>
    <p>{stageMinutes(0,info.qualificationWaves)} min qualifying ({info.qualificationWaves} waves) · {plannedStages}</p>
    <p>{info.prep} min setup + {info.breaks} min score entry and changeovers ({form.changeover} min × {info.waves-1} gaps).</p>
    <p>{form.format==='timed'?form.minutes+' min per timed qualifying wave · '+socialTimedMinutes(form,'semi')+' min per timed early knockout wave · '+socialTimedMinutes(form,'medals')+' min per timed final/medal wave':form.pointWave+' min per qualifying wave · '+(form.earlyWave||form.pointWave)+' min per early knockout wave · '+form.medalWave+' min per medal wave'} · estimate only</p>
    <p>{preview.settings.games} qualifying games per player · {info.qualificationWaves} qualifying waves + {info.knockoutWaves} knockout {info.knockoutWaves===1?'wave':'waves'}</p>
    <p>{players} players · {preview.settings.games} games each · {form.courts} courts booked</p>
    {Number(form.courts)>preview.effectiveCourts&&<p>Up to {preview.effectiveCourts} of {form.courts} booked courts can be used: doubles needs four players per court.</p>}
    <p>Courts used per wave: {preview.waves.map(w=>w.courts.length).join(', ')}</p>
    <p>Players sitting out per wave: {preview.waves.map(w=>w.bench.length).join(', ')}</p>
    {info.headroom!==null&&<p>{info.headroom<0?'Estimated to run '+Math.abs(info.headroom)+' min over the booking. Try fewer qualifying waves, a shorter timer or a shorter knockout.':'Estimated to fit the booking, with '+info.headroom+' min spare.'}</p>}</div>}
   <div className="flex flex-wrap gap-2">
    {onSaveTiming&&<Button type="button" disabled={busy} onClick={onSaveTiming}>Save timing only</Button>}
    <Button type="button" variant={onSaveTiming?'outline':'default'} disabled={busy||!preview} onClick={()=>{if(!onSaveTiming||window.confirm('Replace this unstarted draw? Saved court edits would be replaced.'))onSubmit();}}>{onSaveTiming?'Recreate the draw':'Create the draw'}</Button>
   </div>
 </section>;
}
function CurrentWave({state,now,next,setNext,inputs,enter,run}){
 if(state.done)return <section className={box}><h2 className="font-bold">Event complete</h2><p>All scores are confirmed.</p></section>;
 const wave=state.waves[state.index];
 return <section className={box} aria-label="Live scoring">
  <h2 className="text-xl font-black">{wave.title}</h2>
  <p>{wave.courts.length*4} on court · {wave.bench?.length??0} sitting out{wave.bench?.length?': '+wave.bench.map(id=>state.guests[id]).join(', '):''}</p>
  {state.settings.format==='timed'?<>
   {!state.current&&<label className="grid max-w-xs gap-1">Next unstarted wave (minutes)<Input type="number" min="2" max="60" value={next} onChange={e=>setNext(e.target.value)}/></label>}
   <p role="timer" aria-label="Seconds remaining" className="text-3xl font-bold tabular-nums">{state.current?state.current.minutes+' minutes on the courts · '+modeLabel(state.current.endAt,now)+' remaining':Number(next)+':00 · ready'}</p>
   {state.current&&state.current.endAt-now>5000&&<div className="flex gap-2"><Button variant="outline" disabled={state.current.minutes<=2||state.current.endAt-now<=65000} aria-label="Reduce active wave by one minute" onClick={()=>run('adjust_clock',{delta:-1})}>−1 min active</Button><Button variant="outline" disabled={state.current.minutes>=60} aria-label="Increase active wave by one minute" onClick={()=>run('adjust_clock',{delta:1})}>+1 min active</Button></div>}
   {!state.current&&<div className="flex gap-2"><Button variant="outline" aria-label="Reduce next wave by one minute" onClick={()=>setNext(Math.max(2,Number(next)-1))}>−1 min</Button><Button variant="outline" aria-label="Increase next wave by one minute" onClick={()=>setNext(Math.min(60,Number(next)+1))}>+1 min</Button><Button variant="outline" onClick={()=>setNext(socialTimedMinutes(state.settings,wave.type))}>Reset next wave</Button></div>}
   <p className="text-sm">If it’s tied at the whistle, the serving team wins. The score stays level.</p>
  </>:<p>{FORMATS[state.settings.format]}</p>}
  {!state.current&&<Button className="min-h-12 w-full sm:w-auto" onClick={()=>run('start',{minutes:next})}>Start this wave</Button>}
  {state.current&&<p role="status" className="font-semibold">{state.settings.format==='timed'&&now>=state.current.endAt?'Time is up. Enter and save the scores.':'Wave started on all listed courts.'}</p>}
  <TournivalCourtGrid numCourts={state.effectiveCourts}>{wave.courts.map(m=>{
   const values=inputs[m.id]||{};
   const tied=state.settings.format==='timed'&&values.a!==undefined&&values.b!==undefined&&values.a!==''&&values.b!==''&&Number(values.a)===Number(values.b);
   return <article key={m.id} className="rounded-2xl border overflow-hidden" data-testid={'trial-court-'+m.court}>
    <h3 className="bg-[#07184c] px-3 py-2 font-bold text-white">Court {m.court}{m.stage==='Final'?' · Gold final':m.stage==='3rd'?' · Bronze playoff':''}</h3>
    <div className="space-y-2 p-3">
    {['A','B'].map((side,i)=><label key={side} className="grid grid-cols-[minmax(0,1fr)_65px] items-center gap-2">
      <span>{labelFor(state,i===0?m.teamA:m.teamB)}</span>{state.current&&<Input aria-label={'Court '+m.court+' Team '+side+' score'} type="number" inputMode="numeric" min="0" max="99"
       value={values[side.toLowerCase()]??''} onChange={e=>enter(m.id,side.toLowerCase(),e.target.value)}/>}</label>)}
    {state.current&&tied&&<label className="grid gap-1">Serving at the whistle<select className="rounded border bg-background p-2" value={values.serving||''} onChange={e=>enter(m.id,'serving',e.target.value)}>
     <option value="">Choose team</option><option value="A">Team A</option><option value="B">Team B</option></select></label>}
    </div>
   </article>;
  })}</TournivalCourtGrid>
  {state.current&&<Button onClick={()=>run('finish',{scores:inputs})}>Save wave scores</Button>}
 </section>;
}
function HostTrial({event,navigate,invoke}){
 const [snapshot,saveSnapshot]=useState(null),[form,setForm]=useState(defaults),[tab,select]=useState('run'),[error,setError]=useState(''),[notice,N]=useState('');
 const [saving,S]=useState(false),[next,M]=useState(DEFAULT_SOCIAL.minutes),[inputs,I]=useState({}),[now,T]=useState(Date.now);
 const [email,E]=useState(''),[guestLink,G]=useState(''),[share,P]=useState(''),[reload,Q]=useState(0),[stale,Z]=useState(false);
 const lock=useRef(false),audio=useRef(null),state=snapshot?.state;
 useEffect(()=>warmRallyHubVoiceInventory(),[]);
 useEffect(()=>()=>{clearTimeout(audio.current?.startSpeech);audio.current=null;},[event]);
 useEffect(()=>{
  const cue=audio.current;
  if(!cue||cue.endAt!==state?.current?.endAt||cue.ended)return;
  const left=Math.ceil((cue.endAt-now)/1000);
  if(left<=0){cue.ended=true;playRallyHubSignal(cue.ctx,'end');speakRallyHub('End games.',{interrupt:false,voiceMode:NATIVE_HALL_VOICE_MODE});}
  else if(left<=5&&left<cue.last){cue.last=left;speakRallyHub(String(left),{interrupt:false,voiceMode:NATIVE_HALL_VOICE_MODE});}
 },[state?.current?.endAt,now]);
 useEffect(()=>{
  let active=true;
  saveSnapshot(null);setForm(defaults);I({});P('');G('');setError('');Z(false);select('run');
  invoke({action:'load',event}).then(row=>{
   if(!active)return;
   saveSnapshot(row);
   setForm(old=>({...old,...(row.mode==='single_event'?{names:''}:{}),...row.defaults,...row.state?.settings,name:row.state?.settings.name||row.title}));
   M(row.state?socialTimedMinutes(row.state.settings,row.state.waves[row.state.index]?.type):row.defaults?.minutes||DEFAULT_SOCIAL.minutes);
   if(row.state&&!row.state.current&&row.state.index===0)select('draw');
  }).catch(e=>{if(active)setError(errText(e));});
  return ()=>{active=false;};
 },[event,invoke,reload]);
 useEffect(()=>{if(!state?.current)return;const t=setInterval(()=>T(Date.now()),500);return()=>clearInterval(t);},[state?.current]);
 const preview=useMemo(()=>{try{return makeSocialSetup(form,'local-preview');}catch{return null;}},[form]);
 const call=async(action,extras={})=>{
  if(lock.current||!snapshot||stale)return;
  lock.current=true;S(true);setError('');N('');
  const hostCue=action==='start'&&state?.settings.format==='timed';
  const unlocked=hostCue?unlockRallyHubAudio().catch(()=>null):null;
  try{
   const row=await invoke({action,event,revision:snapshot.revision,...extras});
   if(action==='create_guest_event'){G(getURL(hostHref(row.event)));return;}
   saveSnapshot(row);
   if(row.playerToken)P(getURL(playerHref('shared')+'#'+row.playerToken));
   if(['setup','reset_rehearsal','finish'].includes(action))I({});
   if(action==='adjust_clock'&&audio.current?.endAt===state?.current?.endAt&&audio.current)audio.current.endAt=row.state.current.endAt;
   if(row.state?.pendingKnockout)select('run');
   if(action==='publish_knockout')select('run');
   if(['setup','update_timing','finish','publish_knockout'].includes(action)&&row.state&&!row.state.done&&!row.state.pendingKnockout)
    M(socialTimedMinutes(row.state.settings,row.state.waves[row.state.index]?.type));
   if(action==='update_timing')N('Timing saved. The draw is unchanged.');
   if(action==='setup')select('draw');
   if(action==='start'){
    T(Date.now());
    const endAt=row.state?.current?.endAt;
    if(hostCue&&Number.isFinite(endAt)&&endAt>Date.now()){
     clearTimeout(audio.current?.startSpeech);
     const cue={ctx:null,endAt,last:6,ended:false,startSpeech:null};
     audio.current=cue;
     void unlocked.then(ctx=>{
      if(audio.current!==cue||cue.ended)return;
      cue.ctx=ctx;playRallyHubSignal(ctx,'round_start_three');
      cue.startSpeech=setTimeout(()=>{if(audio.current===cue&&!cue.ended)speakRallyHub('Start round.',{voiceMode:NATIVE_HALL_VOICE_MODE});},620);
     });
    }
   }
   if(action==='revoke_host')P('');
   return true;
  }catch(e){setError(errText(e));if(isConflict(e))Z(true);}
  finally{lock.current=false;S(false);}
 };
 const copy=async value=>{try{await navigator.clipboard.writeText(value);N('Link copied. Nothing was sent.');}catch{N('Open the link to copy it from the address bar.');}};
 const name=state?.settings.name||snapshot?.title||'Social Tournival';
 const editSetup=!state||(!state.current&&state.index===0);
 return <BrandedHostFrame brand={brand} title="Social Tournival" subtitle={name} hostName={snapshot?.manager?'Super Admin':'Event host'} hostTabs={hostTabs} activeTab={tab} onTab={select}>
  {snapshot?.mode==='rehearsal'&&<p className="mb-3 rounded-lg border p-3 text-sm">Private rehearsal · RallyHub only. Scores are not shared.</p>}
  <ErrorLine value={error}/>
  {stale&&<Button className="mt-2" variant="outline" onClick={()=>Q(n=>n+1)}>Reload this event</Button>}
  {!snapshot&&!error&&<p role="status">Opening Social Tournival…</p>}
  {snapshot&&<CompetitionSafetyControl rehearsal={snapshot.mode==='rehearsal'} sessionLabel={name}/>}
  {snapshot&&<fieldset disabled={saving||stale} className="space-y-4">
   <nav aria-label="Event links" className="flex flex-wrap gap-2">
    {state&&<Button variant="outline" asChild><Link to={playerHref(event)} target="_blank" rel="noopener noreferrer">Open player preview</Link></Button>}
    {!snapshot.manager&&<span className="self-center text-sm">Host access is limited to this event.</span>}
   </nav>
   {state?.done&&<MedalPodium bracket={state.bracket} tournament={{name}}/>}
   {(!state||tab==='setup')&&editSetup&&<Setup form={form} set={(key,value)=>setForm(old=>({...old,[key]:value}))} busy={saving}
    preview={preview} onError={setError} onSubmit={()=>call('setup',{settings:form})}
    onSaveTiming={state?()=>call('update_timing',{timing:Object.fromEntries(SOCIAL_TIMING_KEYS.filter(k=>Object.hasOwn(form,k)).map(k=>[k,form[k]]))}):undefined}/>}
   {state&&tab==='setup'&&!editSetup&&<p>Event setup is locked after play starts.</p>}
   {state&&<div hidden={tab!=='draw'}><SocialQualificationDraw state={state} saving={saving} save={allocations=>call('edit_qualification',{allocations})} goLive={()=>select('run')}/></div>}
   {state&&tab==='run'&&state.pendingKnockout&&<SocialKnockoutReview pending={state.pendingKnockout} names={state.guests} saving={saving} onPublish={players=>call('publish_knockout',{players})}/>}
   {state&&tab==='run'&&!state.pendingKnockout&&!state.current&&state.index>0&&state.index<state.rounds.length&&<div className={box}>
    <Button variant="outline" onClick={()=>{if(window.confirm('End qualification on saved scores only? Players may have played different numbers of games. Rankings will use wins and points difference per game, and players with no results cannot qualify.'))void call('end_qualification',{confirmed:true});}}>End qualification &amp; review knockouts</Button>
   </div>}
   {state&&tab==='run'&&!state.pendingKnockout&&<CurrentWave state={state} now={now} next={next} setNext={M} inputs={inputs}
    enter={(id,key,value)=>I(old=>({...old,[id]:{...old[id],[key]:value}}))} run={call}/>}
   {state&&tab==='standings'&&<section className={box}><h2 className="text-xl font-black">Qualification standings</h2><ol className="list-decimal space-y-1 pl-5">{socialTable(state).map(x=><li key={x.id}>{x.name} · {x.played} played · {x.wins} won{state.earlyQualification?(x.played?' · Wins '+x.wins+'/'+x.played+' · Points difference '+x.diff+'/'+x.played:' · Unranked (no games played)'):''}</li>)}</ol></section>}
   {state&&tab==='knockout'&&<section className={box}><h2 className="text-xl font-black">Knockout</h2>
     {!state.bracket.length?<p>Finish the qualifying waves to make the knockout draw.</p>:state.waves.filter(w=>w.type!=='qualification').map(w=><div key={w.title}><h3 className="font-bold">{w.title}</h3>{w.courts.map(m=><p key={m.id}>{labelFor(state,m.teamA)} vs {labelFor(state,m.teamB)}{m.result?' · '+m.result.scoreA+'–'+m.result.scoreB:''}</p>)}</div>)}
    </section>}
   {snapshot.mode==='rehearsal'&&state?.done&&snapshot.manager&&<section className={box} aria-label="Prepare a clean guest event">
    <h2 className="text-xl font-black">Create a clean host link</h2><p>Use your guest’s own existing RallyHub sign-in. The new event keeps the setup but not the practice names or scores. No email is sent.</p>
    <label className="grid gap-1">Guest’s RallyHub email<Input type="email" autoComplete="off" value={email} onChange={e=>E(e.target.value)}/></label>
    <Button disabled={!email.trim()||!!guestLink} onClick={()=>{if(window.confirm('Create a separate clean event for this RallyHub account? No email will be sent.'))void call('create_guest_event',{email});}}>Create event-only host link</Button>
    {guestLink&&<div className="flex flex-wrap gap-2"><Button variant="outline" onClick={()=>copy(guestLink)}>Copy host link</Button><Button asChild variant="outline"><a href={guestLink}>Open guest event as Super Admin</a></Button></div>}
   </section>}
   {snapshot.mode==='single_event'&&state&&<section className={box}><h2 className="font-bold">Player link</h2><p>Read-only scores and fixtures. Generating again replaces the previous link.</p>
    <Button onClick={()=>call('issue_player')}>Generate player link</Button>
    {share&&<Button variant="outline" onClick={()=>copy(share)}>Copy player link</Button>}
   </section>}
   {snapshot.mode==='single_event'&&snapshot.manager&&snapshot.hasHost&&<Button variant="outline" onClick={()=>{if(window.confirm('End this guest’s host access and revoke their player link?'))void call('revoke_host');}}>Revoke guest access</Button>}
   {snapshot.mode==='rehearsal'&&snapshot.manager&&state&&<Button variant="outline" onClick={()=>{if(window.confirm('Reset only this private rehearsal and remove its practice scores?'))void call('reset_rehearsal',{confirmed:true});}}>Reset private rehearsal</Button>}
   {notice&&<p role="status">{notice}</p>}
  </fieldset>}
  {!event&&<Button variant="link" onClick={()=>navigate(base)}>Back to trial start</Button>}
 </BrandedHostFrame>;
}

function dataForPlayer(board,pid,stage){
 const pairs=(m,i)=>({seed:i+1,player1:{id:m.players[i*2],name:m.teams[i]?.[0]},player2:{id:m.players[i*2+1],name:m.teams[i]?.[1]}});
 const all=board.waves.flatMap((w,i)=>w.courts.map(m=>{
  const underway=i===board.currentIndex;
  return {...m,round:i+1,teamA:m.players.slice(0,2),teamB:m.players.slice(2),court:underway?m.court:null,
   completedCourt:m.result?m.court:null,actualMatchStartedAt:underway?1:undefined,status:m.result?'completed':underway?'playing':'pending'};
 }));
 const qualifiers=all.filter(m=>!m.stage),bracket=all.filter(m=>m.stage).map(m=>({...m,pair1:pairs(m,0),pair2:pairs(m,1)}));
 const mine=m=>m.players.includes(pid);
 return {event:{name:board.title},stage,finalised:board.medals.length>0,player:{id:pid},displayNames:Object.fromEntries(board.players.map(x=>[x.id,x.name])),
  allMatches:qualifiers,matches:qualifiers.filter(mine),bracket,knockout:bracket.filter(mine)};
}
function PlayerTrial({event,token,invoke}){
 const [board,B]=useState(null),[err,E]=useState(''),[chosen,C]=useState(''),[tab,T]=useState('live');
 useEffect(()=>{
  let keep=true,timer;
  const poll=async()=>{
   let delay=5000;
   try{
    const r=await invoke(event==='shared'?{action:'player_public',token}:{action:'player_preview',event});
    if(!keep)return;B(r.board);E('');
    delay=r.board.medals.length?15000:5000;
   }catch(e){if(!keep)return;B(null);E(errText(e));delay=e?.response?.status===404?0:15000;}
   if(keep&&delay)timer=setTimeout(poll,delay);
  };
  B(null);E('');C('');T('live');poll();
  return()=>{keep=false;clearTimeout(timer);};
 },[event,token,invoke]);
 const hasResults=!!board?.waves.some(w=>w.courts.some(m=>m.result));
 const stage=board?.medals.length?'results':board?.waves.some(w=>w.courts.some(m=>m.stage))?'knockout':'live';
 useEffect(()=>{if(stage!=='live')T(stage);},[stage]);
 return <BrandedPlayerFrame brand={brand} title="Social Tournival" event={{name:board?.title||'Player view'}} stage={stage} activeTab={tab} onTab={T} hasResults={hasResults}>
  <ErrorLine value={err}/>
  {!board&&!err&&<p role="status">Opening fixtures…</p>}
  {board&&<>
   <label className="grid gap-1">Choose your name<select className="rounded border bg-background p-2" value={chosen} onChange={e=>C(e.target.value)}><option value="">All players</option>
     {[...board.players].sort((a,b)=>windows.compare(a.name,b.name)).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
   {board.waves.length>0&&<details className={box} open={tab==='fixtures'||undefined}><summary className="font-bold">All waves and court assignments</summary>
     {board.waves.map((w,j)=>{const waiting=w.bench||[];return <section key={w.title}><h3 className="font-semibold">{w.title}{j===board.currentIndex?' · Playing now':j===board.nextIndex?' · Up next':''}</h3>
      <p>{w.courts.length*4} on court · {waiting.length} sitting out{waiting.length?': '+waiting.join(', '):''}</p>
      {w.courts.map(m=><p key={m.id}>Court {m.court}: {m.teams[0].join(' & ')} vs {m.teams[1].join(' & ')}</p>)}</section>;})}
     {board.earlyQualification&&<ul>{board.standings.map(p=><li key={p.id}>{p.name}: {p.played?('Wins '+p.wins+'/'+p.played+' · Points difference '+p.diff+'/'+p.played):'Unranked (no games played)'}</li>)}</ul>}
     {board.plannedKnockouts?.length>0&&<p>Next stages: {board.plannedKnockouts.join(' → ')}. Pairings to be decided by results.</p>}
    </details>}
   {!board.waves.length?<p>Waiting for the host to create the draw.</p>:['fixtures','live','knockout','results'].includes(tab)?
     <PlayerSport data={dataForPlayer(board,chosen||'spectator',stage)} tab={tab}/>:
     <p>Social Tournival on RallyHub. Follow the published fixtures and scores.</p>}
  </>}
 </BrandedPlayerFrame>;
}
function StartTrial({navigate,invoke}){
 const [err,E]=useState(''),[busy,B]=useState(false);
 const start=async()=>{
  B(true);E('');
  try{const row=await invoke({action:'create_rehearsal',title:'Christmas Social Tournival — private rehearsal'});navigate(hostHref(row.event));}
  catch(e){E(errText(e));}finally{B(false);}
 };
 return <BrandedHostFrame brand={brand} title="Social Tournival" subtitle="Super Admin · RallyHub" hostTabs={[]} onTab={()=>{}}>
  <section className={box}><h2 className="text-xl font-black">Create a private rehearsal</h2>
   <p>Run a RallyHub-branded Social Tournival using sample names. Nothing is added to Clare Pickleball.</p>
   <p>Default: 10 players, two courts, five timed qualifying waves, then semi-finals, gold and bronze.</p>
   <ErrorLine value={err}/><Button disabled={busy} onClick={start}>{busy?'Preparing…':'Start private rehearsal'}</Button>
   <Button asChild variant="link"><Link to="/app/admin">Back to Super Admin</Link></Button>
  </section>
 </BrandedHostFrame>;
}

export default function SocialTournivalTrial({view='start',invoke=request}){
 const {event}=useParams(),navigate=useNavigate(),location=useLocation();
 useEffect(()=>{
  const meta=document.createElement('meta');meta.name='robots';meta.content='noindex, nofollow';document.head.appendChild(meta);
  const ref=document.createElement('meta');ref.name='referrer';ref.content='no-referrer';document.head.appendChild(ref);
  return()=>{meta.remove();ref.remove();};
 },[]);
 if(view==='player')return <PlayerTrial event={event} token={location.hash.slice(1)} invoke={invoke}/>;
 if(view==='host')return <HostTrial event={event} navigate={navigate} invoke={invoke}/>;
 return <StartTrial navigate={navigate} invoke={invoke}/>;
}
