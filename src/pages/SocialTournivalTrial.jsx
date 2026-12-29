import Seo from '@/components/public/Seo';
import PublicCopyrightFooter from '@/components/public/PublicCopyrightFooter';
import {RALLYHUB_SHARE} from '@/lib/rallyhubShare';
import DelegatedHostHelp from '@/components/tournival/DelegatedHostHelp';
import CompetitionSafetyControl from '@/components/safety/CompetitionSafetyControl';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Link,useLocation,useNavigate,useParams} from 'react-router-dom';
import {base44} from '@/api/base44Client';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';
import BrandedHostFrame from '@/components/sporting/BrandedHostFrame';
import BrandedPlayerFrame from '@/components/sporting/BrandedPlayerFrame';
import TournivalScoreField from '@/components/tournival/TournivalScoreField';
import TournivalHostJourney from '@/components/tournival/TournivalHostJourney';
import {socialHostJourney,socialJourneySteps} from '@/lib/socialHostJourney.mjs';
import {confirmSocialSeeds,changeSocialSeedMode,socialSeedsConfirmed} from '@/lib/socialTournivalExperience.mjs';
import TournivalCourtGrid from '@/components/tournival/TournivalCourtGrid';
import SocialSeedSetup from '@/components/tournival/SocialSeedSetup';
import SocialAdminMonitor from '@/components/tournival/SocialAdminMonitor';
import SocialKnockoutReview from '@/components/tournival/SocialKnockoutReview';
import SocialQualificationDraw from '@/components/tournival/SocialQualificationDraw';
import {QualificationStandingsTable} from '@/components/tournival/TournivalLeaderboard';
import {socialPlayerProjection,socialScoringObservationScope} from '@/lib/socialTournivalTrialService.mjs';
import PlayerSport,{TournivalMatchCard} from '@/components/tournival/PlayerSport';
import {NATIVE_HALL_VOICE_MODE,warmRallyHubVoiceInventory,unlockRallyHubAudio,playRallyHubSignal,speakRallyHub} from '@/lib/rallyHubHallAudio.js';
import {createSocialAnnouncementChannel} from '@/lib/socialAnnouncementPriority.mjs';
import SocialAnnouncementControls from '@/components/tournival/SocialAnnouncementControls';
import {RALLYHUB_BRAND} from '@/lib/rallyhubBrand';
import {DEFAULT_SOCIAL,FORMATS,makeSocialSetup,forecastSocial,socialTable,needsSocialKnockoutRebuild,socialQualificationOptions,socialTimedMinutes,SOCIAL_TIMING_KEYS} from '@/lib/socialTournivalExperience.mjs';

const brand={name:'RallyHub',logo:RALLYHUB_BRAND.primary,footerLogo:RALLYHUB_BRAND.reversed,navy:RALLYHUB_BRAND.navy,green:RALLYHUB_BRAND.green};
const base='/social-tournival';
const SOCIAL_MEDAL_SHEET='https://media.base44.com/images/public/6a01dc00702b7dd2a2978c28/fe83d863947db537fba793d6f89d9055_rallyhub-social-pickleball-medals.png';
const hostHref=id=>base+'/host/'+id;
const playerHref=id=>base+'/player/'+id;
const windows=new Intl.Collator('en-IE',{sensitivity:'base'});
const defaults={...DEFAULT_SOCIAL,name:'Christmas Social Tournival'};
const hostTabs=[{key:'setup',label:'Event Setup'},{key:'seeds',label:'Seed Order'},{key:'draw',label:'Draw'},{key:'run',label:'Live Scoring'},{key:'standings',label:'Standings'},{key:'knockout',label:'Knockout'}];
const box='rounded-2xl border bg-card p-4 space-y-3';
const errText=e=>e?.response?.data?.error||e?.message||'Cannot open the rehearsal.';
const accessDenied=e=>[401,403,404].includes(e?.response?.status||e?.status);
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

function Setup({form,set,busy,preview,onSubmit,onError,onSaveTiming,editingDraw}){
 const num=(title,key,min,max,fallback='')=><label className="grid min-w-0 grid-cols-1 gap-1">{title}<Input className="min-w-0" type="number" min={min} max={max} value={form[key]??fallback} onChange={e=>set(key,e.target.value)}/></label>;
 const info=preview&&forecastSocial(preview), players=form.names.split(/\n/).filter(n=>n.trim()).length;
 let nextStageIndex=info?.qualificationWaves??0;
 const stageMinutes=(first,count)=>info.lengths.slice(first,first+count).reduce((sum,m)=>sum+m,0);
 const plannedStages=preview?.slots.map(({type,matches})=>{
  const n=Math.ceil(matches/preview.effectiveCourts), minutes=stageMinutes(nextStageIndex,n);
  nextStageIndex+=n;
  const title=preview.settings.playoffFormat==='compass'?{quarter:'Compass quarter-finals',semi:'Cup and Plate semis',medals:'gold, bronze, 5th/6th and 7th/8th'}[type]:{quarter:'quarter-final',semi:'semi-final',medals:matches===1?'final':'gold final + bronze'}[type];
  return minutes+' min '+title+' ('+n+' '+(n===1?'wave':'waves')+')';
 }).join(' · ');
 const options=socialQualificationOptions(players,form.courts), byWaves=form.qualificationBasis==='waves';
 const waveValid=options.some(o=>o.waves===Number(form.qualificationWaves));
 const format=Number(form.knockoutPairs);
 const shownKnockout=format*2>players;
 const compassSelected=form.playoffFormat==='compass';
 const compassAvailable=players===16&&Number(form.courts)===4;
 const chooseKnockout=value=>{
  set('playoffFormat',value==='compass'?'compass':'standard');
  set('knockoutPairs',value==='compass'?8:value);
 };
 const chooseBasis=value=>{
  set('qualificationBasis',value);
  if(value==='waves')set('qualificationWaves',preview?.rounds.length??'');
 };
 const newWorkbook=async()=>{
  const {Workbook,default:excel}=await import('exceljs');
  return new (Workbook||excel.Workbook)();
 };
 const downloadTemplate=async()=>{
  try{
   const workbook=await newWorkbook();
   const sheet=workbook.addWorksheet('Players');
   sheet.getColumn(1).width=36;
   sheet.getCell('A1').value='Name';
   sheet.getRow(1).font={bold:true};
   const guide=workbook.addWorksheet('Instructions');
   guide.getColumn(1).width=88;
   guide.addRows([
    ['Social Tournival: Excel player template'],
    ['On the Players sheet, leave the Name heading in A1.'],
    ['Starting in A2, enter one full display name per row, such as Alex Murphy.'],
    ['Put the whole name in column A. Do not split first and last names into columns.'],
    ['Enter 8 to 16 different names, then save as .xlsx and upload it in Event Setup.'],
   ]);
   guide.getRow(1).font={bold:true};
   const data=await workbook.xlsx.writeBuffer();
   const url=URL.createObjectURL(new Blob([data],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
   const link=document.createElement('a');
   link.href=url;link.download='Social-Tournival-Players.xlsx';
   document.body.appendChild(link);
   link.click();link.remove();
   setTimeout(()=>URL.revokeObjectURL(url),30_000);
   onError('');
  }catch(e){onError(errText(e));}
 };
 const spreadsheet=async file=>{
  if(!file)return;
  try{
   if(file.size>500000||!/\.xlsx$/i.test(file.name))throw Error('Use an .xlsx file under 500 KB with names in the first column.');
   const workbook=await newWorkbook();await workbook.xlsx.load(await file.arrayBuffer());
   const sheet=workbook.worksheets[0];if(!sheet)throw Error('No worksheet found.');
   const names=[];
   for(let i=1;i<=Math.min(sheet.rowCount,50);i++){
    const name=sheet.getRow(i).getCell(1).text.trim();
    if(!name||(!names.length&&/^(?:name|player|full name|player name)$/i.test(name)))continue;
    names.push(name);
   }
   if(names.length<8||names.length>16)throw Error('Put 8 to 16 different player names in column A of the first sheet.');
   if(new Set(names.map(name=>name.toLowerCase())).size!==names.length)throw Error('Each player needs a different display name. Check column A for duplicates.');
   if(names.some(name=>name.length>40))throw Error('Keep each display name to 40 characters or fewer.');
   set('names',names.join('\n'));onError('');
  }catch(e){onError(errText(e));}
 };
 return <section className={box+' min-w-0'} data-testid="social-event-setup">
   <h2 className="text-xl font-black">Set up your event</h2>
   <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
    <label className="grid gap-1">Event name<Input value={form.name} maxLength={90} onChange={e=>set('name',e.target.value)}/></label>
    {num('Booked courts','courts',2,4)}
    <label className="grid gap-1">Plan qualification by<select className="h-11 w-full min-w-0 max-w-full rounded border bg-background px-2 text-base" value={byWaves?'waves':'games'} onChange={e=>chooseBasis(e.target.value)}>
     <option value="games">Games per player</option><option value="waves">Qualification waves</option>
    </select></label>
    {byWaves?<><label className="grid gap-1">Qualification waves<select className="h-11 w-full min-w-0 max-w-full rounded border bg-background px-2 text-base" value={waveValid?form.qualificationWaves:''} onChange={e=>set('qualificationWaves',e.target.value)}>
     <option value="">Choose fair waves</option>{options.map(o=><option key={o.waves} value={o.waves}>{o.waves} waves · {o.games} games each{preview?' · '+forecastSocial({...preview,rounds:Array(o.waves).fill(null),waves:[]}).total+' min est.':''}</option>)}
    </select></label><p className="text-sm">Only counts that give every player equal games are shown. Change courts or player count for other options.</p></>:num('Qualifying games per player','games',2,6)}
    <label className="grid gap-1">Knockout<select className="h-11 w-full min-w-0 max-w-full rounded border bg-background px-2 text-base" value={compassSelected?'compass':form.knockoutPairs} onChange={e=>chooseKnockout(e.target.value)}>
     <option value="2">Straight final</option><option value="4">Semi-finals, gold and bronze</option><option value="8" disabled={players<16}>Quarter-finals, semi-finals, gold and bronze (16 players)</option>
     <option value="compass" disabled={!compassAvailable}>Compass · everyone keeps playing (16 players, 4 courts)</option>
    </select></label>
    {compassSelected&&!compassAvailable&&<p role="status" className="text-sm">Compass needs 16 players and four courts. Change the setup or choose standard knockouts.</p>}
    {shownKnockout&&<p className="text-sm">Choose a knockout with enough players. Semi-finals need 8; quarter-finals need 16.</p>}
    <label className="grid gap-1">Scoring<select className="h-11 w-full min-w-0 max-w-full rounded border bg-background px-2 text-base" value={form.format} onChange={e=>set('format',e.target.value)}>{Object.entries(FORMATS).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>
    {form.format==='timed'?<>
     {num('Minutes per timed qualifying wave','minutes',2,60)}
     {num('Timed semi-final / quarter-final wave (minutes)','semiMinutes',2,60,form.minutes)}
     {num('Timed final / medal wave (minutes)','finalMinutes',2,60,form.minutes)}
    </>:<>
     {num('Qualifying wave estimate (minutes)','pointWave',2,60)}
     {num('Semi-final / quarter-final estimate (minutes)','earlyWave',2,60,form.pointWave)}
     {num('Final / medal wave estimate (minutes)','medalWave',2,60)}
    </>}
    <label className="grid gap-1">Start time<Input type="time" value={form.start} onChange={e=>set('start',e.target.value)}/></label>
    <label className="grid gap-1">Booking finish (optional)<Input type="time" value={form.end} onChange={e=>set('end',e.target.value)}/></label>
   </div>
   <p className="text-sm">Next, review Seed Order. You can save original seeds for the optional 75/25 knockout pairing rule or continue with standings only.</p>
   <label className="grid gap-1">Player names, one per line<Textarea rows={6} value={form.names} maxLength={800} onChange={e=>set('names',e.target.value)}/></label>
   <div className="space-y-2">
    <label className="grid gap-1">Load names from Excel (.xlsx)<Input type="file" accept=".xlsx" aria-describedby="social-excel-format" onChange={e=>spreadsheet(e.target.files?.[0])}/></label>
    <p id="social-excel-format" className="text-sm text-muted-foreground">In column A of the first sheet, enter 8–16 different names, one full display name per row, e.g. Alex Murphy. Don’t split first and last names. A Name heading is optional. Use .xlsx, not .xls.</p>
    <Button type="button" className="min-h-11" variant="outline" onClick={()=>void downloadTemplate()}>Download Excel template</Button>
   </div>
   <p className="text-sm text-muted-foreground">Names stay in this event. Nothing is imported into a club roster.</p>
   <details><summary className="cursor-pointer">Planning assumptions</summary><div className="mt-2 grid gap-2 sm:grid-cols-2">
    {num('Setup, nets and warm-up (minutes)','prep',0,45)}{num('Changeover and score entry (minutes)','changeover',0,15)}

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
    <Button type="button" variant={onSaveTiming?'outline':'default'} disabled={busy||!preview} onClick={onSubmit}>{editingDraw?'Review setup changes and seeds':'Continue to Seed Order'}</Button>
   </div>
 </section>;
}
function CurrentWave({state,now,next,setNext,inputs,enter,run,busy}){
 const [editing,setEditing]=useState(null);
 if(state.done)return <section className={box}><h2 className="font-bold">Event complete</h2><p>All scores are confirmed.</p></section>;
 const rolling=state.rollingQualification;
 if(rolling){
  const active=rolling.matches.filter(m=>m.status==='playing').sort((a,b)=>a.court-b.court);
  const completed=rolling.matches.filter(m=>m.status==='completed');
  return <section className={box} aria-label="Live scoring">
   <h2 className="text-xl font-black">Rolling qualification</h2>
   <p>{completed.length} of {rolling.matches.length} matches finished. A free court loads its next match when all four players are available.</p>
   <div className="flex flex-wrap gap-2">{rolling.closing?<><Button variant="outline" onClick={()=>run('resume_rolling',{})}>Resume calling matches</Button>
    <Button disabled={busy||active.length>0} onClick={()=>{if(window.confirm('End qualification on saved scores and leave uncalled matches unplayed?'))run('finish_rolling_early',{confirmed:true});}}>End qualification &amp; review knockouts</Button></>:
    <Button variant="outline" onClick={()=>{if(window.confirm('Stop calling new matches? Courts already playing should finish and save their scores.'))run('pause_rolling',{confirmed:true});}}>Stop calling new matches</Button>}</div>
   {rolling.closing&&<p role="status">No new matches will be called. Save the scores on courts already playing.</p>}
   <TournivalCourtGrid numCourts={state.effectiveCourts}>{Array.from({length:state.effectiveCourts},(_,i)=>{
    const court=i+1,m=active.find(item=>item.court===court), values=m?(inputs[m.id]||{}):{};
    return <article className="rounded-2xl border p-3" key={m?.id||'waiting-'+court}>
     <h3 className="font-bold">Court {court}{m?' · Round '+m.round:''}</h3>
     {!m?<p>{rolling.closing?'No match being called':'Waiting for available players'}</p>:<>
      {['A','B'].map((side,j)=><label key={side} className="grid grid-cols-[minmax(0,1fr)_65px] gap-2">
       <span>{labelFor(state,j?m.teamB:m.teamA)}</span>
       <TournivalScoreField aria-label={'Court '+court+' Team '+side+' score'} value={values[side.toLowerCase()]??''} onScoreChange={value=>enter(m.id,side.toLowerCase(),value)}/>
      </label>)}
      <Button disabled={busy||String(values.a??'')===''||String(values.b??'')===''} aria-label={'Save score for Court '+court}
       onClick={()=>run('save_rolling_court',{court,matchId:m.id,matchRevision:m.revision,score:values})}>Save score</Button>
     </>}
    </article>;
   })}</TournivalCourtGrid>
   {completed.length>0&&<details><summary>Saved qualifying scores</summary>{completed.map(m=>{
    const editingHere=editing?.id===m.id&&editing?.rolling;
    return <article className="border-b py-2" key={m.id}>
     <p>Round {m.round} · {labelFor(state,m.teamA)} {m.result.scoreA}–{m.result.scoreB} {labelFor(state,m.teamB)}</p>
     {editingHere?<div className="flex flex-wrap items-end gap-2">{['a','b'].map(side=><label key={side}>Correct team {side.toUpperCase()}<TournivalScoreField value={inputs[m.id]?.[side]??''} onScoreChange={v=>enter(m.id,side,v)}/></label>)}
      <Button disabled={busy} onClick={async()=>{if(await run('correct_rolling_court',{matchId:m.id,matchRevision:editing.revision,score:inputs[m.id]}))setEditing(null);}}>Save correction</Button>
      <Button variant="ghost" onClick={()=>setEditing(null)}>Cancel correction</Button></div>:
      <Button variant="ghost" onClick={()=>{enter(m.id,'a',String(m.result.scoreA));enter(m.id,'b',String(m.result.scoreB));setEditing({rolling:true,id:m.id,revision:m.revision});}}>Correct score</Button>}
    </article>;
   })}</details>}
  </section>;
 }
 const wave=state.waves[state.index],c=state.current;
 const paused=c?.pausedRemainingMs!=null, timed=state.settings.format==='timed';
 const timing=timed&&c&&(paused||c.endAt>now);
 const timerAction=(action,confirmed)=>run(action,{waveStartedAt:c.startedAt,confirmed});
 const bench=wave.bench??state.ids.filter(id=>!wave.courts.some(m=>m.teamA.includes(id)||m.teamB.includes(id)));
 return <section className={box} aria-label="Live scoring">
  <h2 className="text-xl font-black">{wave.title}</h2>
  <p>{wave.courts.length*4} on court · {bench.length} sitting out{bench.length?': '+bench.map(id=>state.guests[id]).join(', '):''}</p>
  {state.settings.format==='timed'?<>
   <label className="grid max-w-xs gap-1">Next unstarted wave (minutes)<Input type="number" min="2" max="60" value={next} onChange={e=>setNext(e.target.value)}/></label>
   <p role="timer" aria-label="Seconds remaining" className="text-3xl font-bold tabular-nums">{state.current?state.current.minutes+' minutes on the courts · '+modeLabel(paused?now+c.pausedRemainingMs:c.endAt,now)+(paused?' remaining · paused':' remaining'):Number(next)+':00 · ready'}</p>
   {timing&&<div className="flex flex-wrap gap-2">
    {paused?<Button variant="outline" className="min-h-12" disabled={busy} onClick={()=>timerAction('resume_clock')}>Resume timer</Button>
      :<Button variant="outline" className="min-h-12" disabled={busy||c.endAt-now<=5000} onClick={()=>timerAction('pause_clock')}>Pause timer</Button>}
    <Button variant="outline" className="min-h-12" disabled={busy} onClick={()=>{if(window.confirm('End this timed wave on all courts? Enter and save the scores next. Existing results will not change.'))timerAction('end_clock_early',true);}}>End wave early → Scores</Button>
   </div>}
   {state.current&&!paused&&state.current.endAt-now>5000&&<div className="flex gap-2"><Button variant="outline" disabled={state.current.minutes<=2||state.current.endAt-now<=65000} aria-label="Reduce active wave by one minute" onClick={()=>run('adjust_clock',{delta:-1})}>−1 min active</Button><Button variant="outline" disabled={state.current.minutes>=60} aria-label="Increase active wave by one minute" onClick={()=>run('adjust_clock',{delta:1})}>+1 min active</Button></div>}
   {!state.current&&<div className="flex gap-2"><Button variant="outline" aria-label="Reduce next wave by one minute" onClick={()=>setNext(Math.max(2,Number(next)-1))}>−1 min</Button><Button variant="outline" aria-label="Increase next wave by one minute" onClick={()=>setNext(Math.min(60,Number(next)+1))}>+1 min</Button><Button variant="outline" onClick={()=>setNext(socialTimedMinutes(state.settings,wave.type))}>Reset next wave</Button></div>}
   <p className="text-sm">If it’s tied at the whistle, the serving team wins. The score stays level.</p>
  </>:<p>{FORMATS[state.settings.format]}</p>}
  {!state.current&&!timed&&wave.type==='qualification'&&<Button className="min-h-12 w-full sm:w-auto" onClick={()=>run('start_rolling',{})}>Start rolling qualification</Button>}
  {!state.current&&(timed||wave.type!=='qualification')&&<Button className="min-h-12 w-full sm:w-auto" onClick={()=>run('start',{minutes:next})}>Start this wave</Button>}
  {state.current&&<p role="status" className="font-semibold">{timed&&paused?'Timer paused on all courts.':timed&&now>=c.endAt?((c.endedEarlyAt!=null?'Wave ended early. ':'Time is up. ')+'Enter and save the scores.'):'Wave started on all listed courts.'}</p>}
  <TournivalCourtGrid numCourts={state.effectiveCourts}>{wave.courts.map(m=>{
   const saved=c?.savedScores?.[m.id], edit=editing?.id===m.id&&editing.wave===c?.startedAt;
   const values=inputs[m.id]||{}, maySave=!!c&&!timing;
   const tied=state.settings.format==='timed'&&values.a!==undefined&&values.b!==undefined&&values.a!==''&&values.b!==''&&Number(values.a)===Number(values.b);
   return <article key={m.id} className="rounded-2xl border overflow-hidden" data-testid={'trial-court-'+m.court}>
    <h3 className="px-3 py-2 font-bold text-white" style={{backgroundColor:m.compassPath==='plate'?'#51408a':brand.navy}}>Court {m.court}{m.label?' · '+m.label:m.stage==='Final'?' · Gold final':m.stage==='3rd'?' · Bronze playoff':''}</h3>
    <div className="space-y-2 p-3">
    {['A','B'].map((side,i)=><label key={side} className="grid grid-cols-[minmax(0,1fr)_65px] items-center gap-2">
      <span>{labelFor(state,i===0?m.teamA:m.teamB)}</span>{c&&(!saved||edit)&&<TournivalScoreField aria-label={'Court '+m.court+' Team '+side+' score'}
       value={values[side.toLowerCase()]??''} onScoreChange={value=>enter(m.id,side.toLowerCase(),value)}/>}</label>)}
    {c&&(!saved||edit)&&tied&&<label className="grid gap-1">Serving at the whistle<select className="rounded border bg-background p-2" value={values.serving||''} onChange={e=>enter(m.id,'serving',e.target.value)}>
     <option value="">Choose team</option><option value="A">Team A</option><option value="B">Team B</option></select></label>}
    {saved&&!edit&&<div className="space-y-2"><p role="status" className="font-semibold text-green-700">Court {m.court} saved: {saved.scoreA}–{saved.scoreB}{saved.servingSideAtHorn?' · '+saved.servingSideAtHorn+' served':''}</p>
     <Button variant="outline" aria-label={'Correct score for Court '+m.court} disabled={busy||!maySave} onClick={()=>{enter(m.id,'a',saved.scoreA);enter(m.id,'b',saved.scoreB);enter(m.id,'serving',saved.servingSideAtHorn||'');setEditing({id:m.id,wave:c.startedAt,expected:saved});}}>Correct score</Button></div>}
    {c&&(!saved||edit)&&<Button disabled={busy||!maySave||String(values.a??'')===''||String(values.b??'')===''||(tied&&!values.serving)}
     aria-label={(edit?'Save correction for Court ':'Save score for Court ')+m.court}
     onClick={async()=>{if(await run(edit?'correct_court':'save_court',{waveIndex:state.index,startedAt:c.startedAt,matchId:m.id,expected:edit?editing.expected:null,score:values})){if(edit)setEditing(null);}}}>{edit?'Save correction':'Save score'}</Button>}
    {edit&&<Button type="button" variant="ghost" onClick={()=>setEditing(null)}>Cancel correction</Button>}
    </div>
   </article>;
  })}</TournivalCourtGrid>
  {c&&<Button disabled={busy||timing||editing?.wave===c.startedAt||!wave.courts.every(m=>c.savedScores?.[m.id])}
   onClick={()=>run('advance_scored_wave',{waveIndex:state.index,startedAt:c.startedAt})}>Next: confirm wave</Button>}
 </section>;
}
function HostTrial({event,navigate,invoke}){
 const [snapshot,saveSnapshot]=useState(null),[form,setForm]=useState(defaults),[tab,select]=useState('run'),[error,setError]=useState(''),[notice,N]=useState('');
 const [saving,S]=useState(false),[next,M]=useState(DEFAULT_SOCIAL.minutes),[inputs,I]=useState({}),[now,T]=useState(Date.now);
 const [email,E]=useState(''),[guestLink,G]=useState(''),[share,P]=useState(''),[reload,Q]=useState(0),[stale,Z]=useState(false);
 const [copiedPreview,setCopiedPreview]=useState(null);
 const lock=useRef(false),audio=useRef(null),announcement=useRef(null),setupDraft=snapshot?.event===event?snapshot.setupDraft:null,state=setupDraft?null:snapshot?.state;
 if(!announcement.current)announcement.current=createSocialAnnouncementChannel({speak:(text,options)=>speakRallyHub(text,{voiceMode:NATIVE_HALL_VOICE_MODE,...options}),signal:playRallyHubSignal,cancelSpeech:()=>window.speechSynthesis?.cancel?.()});
 const stopAudio=()=>{announcement.current.stop();audio.current=null;};
 const draftSeeds=useMemo(()=>{
  if(!setupDraft)return null;
  const {id,ids,guests,settings}=makeSocialSetup(setupDraft.settings,event);
  const roster={id,ids,guests,settings,index:0};
  return setupDraft.order?changeSocialSeedMode(confirmSocialSeeds(roster,setupDraft.order,setupDraft.order,true),setupDraft.mode):roster;
 },[event,setupDraft]);
 const observation=useRef(null);
 const scoringScope=snapshot?.mode==='single_event'&&snapshot.courtScorers?.length&&tab==='run'&&!stale
  ?socialScoringObservationScope(state):null;
 observation.current={scoringScope,snapshot};
 useEffect(()=>{
  if(!scoringScope)return;
  let active=true,timer;
  const interval=12000;
  const next=ms=>{if(active)timer=setTimeout(check,ms);};
  async function check(){
   const visible=document.visibilityState==='visible';
   const current=observation.current;
   if(!visible||lock.current||current?.scoringScope!==scoringScope)return next(interval);
   const revision=current.snapshot.revision;
   let delay=interval;
   try{
    const observed=await invoke({action:'observe_scores',event,scope:scoringScope,revision});
    if(!active||lock.current||document.visibilityState!=='visible'||observation.current?.scoringScope!==scoringScope||
      observed?.event!==event||!Number.isSafeInteger(observed.revision)||observed.revision<=revision||
      socialScoringObservationScope(observed.state)!==scoringScope)return;
    // Court input and knockout/draw drafts are local state and are never
    // replaced here; never let a response overtake a local write.
    saveSnapshot(old=>old?.event===event&&old.revision===revision?{...old,...observed}:old);
   }catch(e){
    if([429,503,504].includes(e?.response?.status||e?.status))delay=30000;
   }finally{next(delay);}
  }
  next(interval);
  return ()=>{active=false;clearTimeout(timer);};
 },[event,invoke,scoringScope]);

 useEffect(()=>warmRallyHubVoiceInventory(),[]);
 useEffect(()=>()=>stopAudio(),[event]);
 useEffect(()=>{
  const cue=audio.current;
  const c=state?.current;
  if(!cue||saving)return;
  if(cue.startedAt!==c?.startedAt){stopAudio();return;}
  if(cue.ended)return;
  if(c.pausedRemainingMs!=null){if(!cue.paused){cue.paused=true;announcement.current.stop();}return;}
  if(cue.paused||c.endAt!==cue.endAt){cue.paused=false;cue.endAt=c.endAt;cue.last=6;}
  const left=Math.ceil((cue.endAt-now)/1000);
  if(left<=0){cue.ended=true;announcement.current.end(cue.ctx);}
  else if(left<=5&&left<cue.last){cue.last=left;announcement.current.countdown(left);}
 },[state?.current,now,saving]);
 useEffect(()=>{
  let active=true;
  stopAudio();saveSnapshot(null);setForm(defaults);I({});P('');G('');setError('');Z(false);select('run');
  invoke({action:'load',event}).then(row=>{
   if(!active)return;
   saveSnapshot(row);
   if(row.guestHandoff?.status==='ready')G(getURL(hostHref(row.guestHandoff.event)));
   setForm(old=>({...old,...(row.mode==='single_event'?{names:''}:{}),...row.defaults,...row.state?.settings,...row.setupDraft?.settings,name:row.setupDraft?.settings.name||row.state?.settings.name||row.title}));
   M(row.state?socialTimedMinutes(row.state.settings,row.state.waves[row.state.index]?.type):row.defaults?.minutes||DEFAULT_SOCIAL.minutes);
   if(row.setupDraft)select('seeds');
   else if(!row.state)select('setup');
   else if(row.state?.done)select('podium');
   else if(row.state&&!row.state.current&&!row.state.rollingQualification&&row.state.index===0)select('draw');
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
   let row;
   try{row=await invoke({action,event,revision:snapshot.revision,...extras});}
   catch(e){
    if(!['save_court','correct_court','advance_scored_wave'].includes(action)||!isConflict(e))throw e;
    const latest=await invoke({action:'load',event});
    saveSnapshot(latest);
    const latestState=latest.state, active=latestState?.current;
    const expected=action==='correct_court'?extras.expected:null;
    const untouched=JSON.stringify(active?.savedScores?.[extras.matchId]||null)===JSON.stringify(expected);
    if(action==='advance_scored_wave'||!active||latestState.index!==extras.waveIndex||active.startedAt!==extras.startedAt||!untouched){
     setError('The event changed. The latest scores are shown; your other entries are kept.');return false;
    }
    try{row=await invoke({action,event,revision:latest.revision,...extras});}
    catch(retry){if(!isConflict(retry))throw retry;saveSnapshot(await invoke({action:'load',event}));setError('The court changed again. Review the saved results and recheck your entries.');return false;}
   }
   if(action==='create_guest_event'){
    const handoff=row.pending?{status:'pending'}:{status:'ready',event:row.event};
    saveSnapshot(old=>({...old,revision:row.sourceRevision??old.revision,guestHandoff:handoff}));
    if(row.pending)N('Still verifying the same handoff. No new event will be created on retry.');
    else G(getURL(hostHref(row.event)));
    return;
   }
   saveSnapshot(row);
   if(row.playerToken)P(getURL(playerHref('shared')+'#'+row.playerToken));
   if(['setup','create_saved_draw','reset_rehearsal','finish','advance_scored_wave'].includes(action))I({});
   if(action==='pause_clock'&&audio.current){audio.current.paused=true;announcement.current.stop();}
   if(row.state?.done)select('podium');
   else if(row.state?.pendingKnockout)select('run');
   if(action==='publish_knockout')select('run');
   if(['setup','create_saved_draw','update_timing','finish','publish_knockout'].includes(action)&&row.state&&!row.state.done&&!row.state.pendingKnockout)
    M(socialTimedMinutes(row.state.settings,row.state.waves[row.state.index]?.type));
   if(action==='update_timing')N('Timing saved. The draw is unchanged.');
   if(action==='save_event_setup'||action==='create_saved_draw'){
    select(action==='save_event_setup'?'seeds':'draw');
    requestAnimationFrame(()=>window.scrollTo(0,0));
   }else if(action==='setup')select('draw');
   if(action==='reset_rehearsal')select('setup');
   if(action==='start'){
    T(Date.now());
    const endAt=row.state?.current?.endAt;
    if(hostCue&&Number.isFinite(endAt)&&endAt>Date.now()){
     stopAudio();
     const cue={ctx:null,startedAt:row.state.current.startedAt,endAt,last:6,ended:false,paused:false};
     audio.current=cue;
     void unlocked.then(ctx=>{
      if(audio.current!==cue||cue.ended||cue.paused)return;
      cue.ctx=ctx;announcement.current.start(ctx);
     });
    }
   }
   if(action==='revoke_host')P('');
   return true;
  }catch(e){if(accessDenied(e)){saveSnapshot(null);I({});P("");stopAudio();}setError(errText(e));if(isConflict(e))Z(true);}
  finally{lock.current=false;S(false);}
 };
 const copy=async value=>{try{await navigator.clipboard.writeText(value);N('Link copied. Nothing was sent.');}catch{N('Open the link to copy it from the address bar.');}};
 const name=state?.settings.name||snapshot?.title||'Social Tournival';
 const editSetup=!state||(!state.current&&!state.rollingQualification&&state.index===0);
 const resultsBoard=useMemo(()=>state?.done?socialPlayerProjection(state,name):null,[state,name]);
 const tabs=resultsBoard?[...hostTabs,{key:'podium',label:'Results'}]:state?hostTabs:hostTabs.filter(x=>x.key==='setup'||(setupDraft&&x.key==='seeds'));
 const helpTimed=(editSetup&&(tab==='setup'||!state)?form.format:state?.settings.format)==='timed';
 const journey=socialHostJourney(state,tab,state?socialSeedsConfirmed(state):false,!!setupDraft);
 const visit=step=>{if(journey.canVisit(step)&&journey.tabs[step])select(journey.tabs[step]);};
 return <BrandedHostFrame brand={brand} wide title="Social Tournival" subtitle={name} hostName={snapshot?.manager?'Super Admin':'Event host'} hostTabs={tabs} activeTab={tab} onTab={select}>
  {snapshot?.repeatHosting&&<div className="flex flex-wrap gap-2 mb-3"><Button variant="outline" className="min-h-11" asChild><Link to={base}>My Social Tournaments</Link></Button>{state&&!state.done&&<Button className="min-h-11" onClick={()=>select('run')}>Return to live scoring</Button>}</div>}
  {snapshot&&<div className="mb-3"><DelegatedHostHelp mode="social" rehearsal={snapshot.mode==='rehearsal'} controls={{sharedTimer:helpTimed,servingTie:helpTimed,pause:helpTimed,endEarly:helpTimed,scorePerCourt:true,podium:true,playerLink:true}}/></div>}
  {snapshot?.mode==='rehearsal'&&<section aria-label="Rehearsal player link" className="mb-3 space-y-2 rounded-lg border p-3 text-sm">
   <p className="font-semibold">Private rehearsal · RallyHub only</p>
   <p>Only people with rehearsal access can open this link. It doesn’t create a live player link.</p>
   {state&&<div className="flex flex-wrap gap-2">
    <Button type="button" className="min-h-11" onClick={async()=>{try{await navigator.clipboard.writeText(getURL(playerHref(event)));setCopiedPreview({event,message:'Rehearsal player link copied.'});}catch{setCopiedPreview({event,message:'Open the preview and copy its address.'});}}}>Copy player link</Button>
    <Button variant="outline" className="min-h-11" asChild><Link to={playerHref(event)} target="_blank" rel="noopener noreferrer">Open player preview</Link></Button>
   </div>}
   {state&&<p role="status">{copiedPreview?.event===event?copiedPreview.message:''}</p>}
  </section>}
  <ErrorLine value={error}/>
  {stale&&<Button className="mt-2" variant="outline" onClick={()=>Q(n=>n+1)}>Reload this event</Button>}
  {!snapshot&&!error&&<p role="status">Opening Social Tournival…</p>}
  {snapshot&&<TournivalHostJourney compact labels={socialJourneySteps} current={journey.current} viewing={journey.viewing}
   finished={journey.finished} canVisit={journey.canVisit} isComplete={journey.complete} isSkipped={journey.skipped} onVisit={visit}>
   <p className="text-sm font-medium">{journey.next}</p>
   {journey.current===3&&<Button type="button" size="sm" variant="outline" className="mt-2 min-h-11" onClick={()=>visit(4)}>Open Live Scoring</Button>}
  </TournivalHostJourney>}
  {snapshot&&<CompetitionSafetyControl rehearsal={snapshot.mode==='rehearsal'} sessionLabel={name}/>}
  {snapshot&&<fieldset disabled={saving||stale} className="min-w-0 w-full space-y-4">
   <nav aria-label="Event links" className="flex flex-wrap gap-2">
    {state&&snapshot.mode!=='rehearsal'&&<Button variant="outline" asChild><Link to={playerHref(event)} target="_blank" rel="noopener noreferrer">Open player preview</Link></Button>}
    {!snapshot.manager&&<span className="self-center text-sm">Host access is limited to this event.</span>}
   </nav>
   {resultsBoard&&tab==='podium'&&<SocialResults board={resultsBoard} allMatchesOnly/>}
   {(tab==='setup'||(!state&&!setupDraft))&&editSetup&&<Setup form={form} set={(key,value)=>setForm(old=>({...old,[key]:value}))} busy={saving}
    preview={preview} onError={setError} onSubmit={()=>call('save_event_setup',{settings:form})} editingDraw={!!snapshot.state} onSaveTiming={state?()=>call('update_timing',{timing:Object.fromEntries(SOCIAL_TIMING_KEYS.filter(k=>Object.hasOwn(form,k)).map(k=>[k,form[k]]))}):undefined}/>}
   {state&&tab==='setup'&&!editSetup&&<section className={box}><h2 className="font-bold">Saved event setup</h2><p>{name} · {state.effectiveCourts} courts · {FORMATS[state.settings.format]}{state.settings.playoffFormat==='compass'?' · Compass':''}</p><p>Event setup is locked after play starts.</p></section>}
   {state&&<div hidden={tab!=='draw'}><SocialQualificationDraw state={state} saving={saving} save={allocations=>call('edit_qualification',{allocations})} goLive={()=>select('run')}/></div>}
   {(draftSeeds||state)&&<div hidden={tab!=='seeds'}><SocialSeedSetup key={JSON.stringify([event,!!draftSeeds,(draftSeeds||state).ids.map(id=>[id,(draftSeeds||state).guests[id]])])}
    state={draftSeeds||state} saving={saving} act={call} onCreate={draftSeeds?withoutSeeds=>{
     const replacing=!!snapshot.state;
     if(!replacing||window.confirm('Replace this unstarted draw? Saved court edits would be replaced.'))void call('create_saved_draw',{withoutSeeds,replaceConfirmed:replacing});
    }:undefined}/></div>}
   {state&&tab==='run'&&state.pendingKnockout&&needsSocialKnockoutRebuild(state)&&<section className={box}>
    <h2 className="text-xl font-black">Review knockout draft</h2>
    <p>This unpublished draft used an unconfirmed seed order. Rebuild it from standings to preserve results and use verified qualification only.</p>
    <Button onClick={()=>call('rebuild_legacy_knockout',{confirmed:true})}>Rebuild draft from standings</Button>
   </section>}
   {state&&tab==='run'&&state.pendingKnockout&&!needsSocialKnockoutRebuild(state)&&<SocialKnockoutReview pending={state.pendingKnockout} names={state.guests} saving={saving} onPublish={players=>call('publish_knockout',{players})}/>}
   {state&&tab==='run'&&!state.pendingKnockout&&!state.current&&!state.rollingQualification&&state.index>0&&state.index<state.rounds.length&&<div className={box}>
    <Button variant="outline" onClick={()=>{if(window.confirm('End qualification on saved scores only? Players may have played different numbers of games. Rankings will use wins and points difference per game, and players with no results cannot qualify.'))void call('end_qualification',{confirmed:true});}}>End qualification &amp; review knockouts</Button>
   </div>}
   {state&&tab==='run'&&!state.done&&!state.pendingKnockout&&state.settings.format==='timed'&&<SocialAnnouncementControls allowTest={!saving&&!stale&&!state.current} onToggle={value=>{if(!value)announcement.current.releasePriority();}}/>}
   {state&&tab==='run'&&!state.pendingKnockout&&<CurrentWave busy={saving||stale} state={state} now={now} next={next} setNext={M} inputs={inputs}
    enter={(id,key,value)=>I(old=>({...old,[id]:{...old[id],[key]:value}}))} run={call}/>}
   {state&&tab==='standings'&&<QualificationStandingsTable leaderboard={socialTable(state)} earlyQualification={state.earlyQualification} accentColor={brand.navy}/>}
   {state&&tab==='knockout'&&<section className={box}><h2 className="text-xl font-black">Knockout</h2>
     {!state.bracket.length?<p>Finish the qualifying waves to make the knockout draw.</p>:state.waves.filter(w=>w.type!=='qualification').map(w=><div key={w.title}><h3 className="font-bold">{w.title}</h3>{w.courts.map(m=><p key={m.id}>{labelFor(state,m.teamA)} vs {labelFor(state,m.teamB)}{m.result?' · '+m.result.scoreA+'–'+m.result.scoreB:''}</p>)}</div>)}
    </section>}
   {snapshot.mode!=='rehearsal'&&state&&<Button asChild variant="outline"><Link to={base+'/court-help/'+encodeURIComponent(event)}>Manage court scorers</Link></Button>}
   {snapshot.repeatHosting&&state?.done&&<Button asChild><Link to={base+'?from='+encodeURIComponent(event)}>Run another tournament</Link></Button>}
   {snapshot.mode==='rehearsal'&&state?.done&&snapshot.manager&&<section className={box} aria-label="Prepare a clean guest event">
    <h2 className="text-xl font-black">Create a clean host link</h2><p>Use your guest’s own existing RallyHub sign-in. The new event keeps the setup but not the practice names or scores. No email is sent.</p>
    <label className="grid gap-1">Guest’s RallyHub email<Input type="email" autoComplete="off" value={email} onChange={e=>E(e.target.value)}/></label>
    {snapshot.guestHandoff?.status==='pending'&&<p role="status">A handoff is pending. Enter the same account to check it. This will not create another event.</p>}
    <Button disabled={saving||!email.trim()||!!guestLink} onClick={()=>{if(snapshot.guestHandoff?.status==='pending'||window.confirm('Create a separate clean event for this RallyHub account? No email will be sent.'))void call('create_guest_event',{email});}}>{snapshot.guestHandoff?.status==='pending'?'Check existing handoff':'Create event-only host link'}</Button>
    {guestLink&&<div className="flex flex-wrap gap-2"><Button variant="outline" onClick={()=>copy(guestLink)}>Copy host link</Button><Button asChild variant="outline"><a href={guestLink}>Open guest event as Super Admin</a></Button></div>}
   </section>}
   {snapshot.mode==='single_event'&&state&&<section className={box}><h2 className="font-bold">Player link</h2><p>Read-only scores and fixtures. You can replace an active link explicitly.</p>
    {snapshot.playerLinkActive
      ?<><p role="status">A player link is active. {share?'Copy it here without replacing it.':'The original link was not saved on this screen. Links already shared still work until they expire or are replaced.'}</p>
         {share&&<Button variant="outline" onClick={()=>copy(share)}>Copy player link</Button>}
         <Button variant="outline" disabled={saving} onClick={()=>{if(window.confirm('Replace the player link? Anyone with the old link will lose access.'))void call('issue_player',{confirmedReplace:true});}}>Replace player link</Button></>
      :<Button disabled={saving} onClick={()=>call('issue_player')}>Generate player link</Button>}
   </section>}
   {snapshot.mode==='single_event'&&snapshot.manager&&snapshot.hasHost&&<Button variant="outline" onClick={()=>{if(window.confirm('End this guest’s host access and revoke their player link?'))void call('revoke_host');}}>Revoke guest access</Button>}
   {snapshot.mode==='rehearsal'&&snapshot.manager&&(state||setupDraft)&&<Button variant="outline" onClick={()=>{if(window.confirm('Reset only this private rehearsal and remove its practice scores?'))void call('reset_rehearsal',{confirmed:true});}}>Reset private rehearsal</Button>}
   {notice&&<p role="status">{notice}</p>}
  </fieldset>}
  {!event&&<Button variant="link" onClick={()=>navigate(base)}>Back to trial start</Button>}
 </BrandedHostFrame>;
}

function dataForPlayer(board,pid,stage){
 const pairs=(m,i)=>({seed:i+1,player1:{id:m.players[i*2],name:m.teams[i]?.[0]},player2:{id:m.players[i*2+1],name:m.teams[i]?.[1]}});
 const all=board.waves.flatMap((w,i)=>w.courts.map(m=>{
  const underway=i===board.currentIndex;
  return {...m,round:i+1,teamA:m.players.slice(0,2),teamB:m.players.slice(2),court:underway||(m.stage&&i===board.nextIndex)?m.court:null,
   completedCourt:m.result?m.court:null,actualMatchStartedAt:underway?1:undefined,status:m.result?'completed':underway?'playing':'pending'};
 }));
 const qualifiers=all.filter(m=>!m.stage),bracket=all.filter(m=>m.stage).map(m=>({...m,pair1:pairs(m,0),pair2:pairs(m,1)}));
 const mine=m=>m.players.includes(pid);
 return {event:{name:board.title},stage,playoffFormat:board.playoffFormat,
  medalArtwork:SOCIAL_MEDAL_SHEET,
  straightFinal:board.medals.length===2&&bracket.length===1&&bracket[0].stage==='Final',
  qualificationStageLabel:({QF:'quarter-finals',SF:'semi-finals',Final:'final'})[bracket[0]?.stage],finalised:board.medals.length>0,player:{id:pid},displayNames:Object.fromEntries(board.players.map(x=>[x.id,x.name])),
  allMatches:qualifiers,matches:qualifiers.filter(mine),bracket,knockout:bracket.filter(mine)};
}
function SocialResults({board,pid='spectator',allMatchesOnly=false}){
 return <PlayerSport data={dataForPlayer(board,pid,'results')} tab="results" allMatchesOnly={allMatchesOnly} accentColor={brand.navy}/>;
}

const socialStageName={QF:'Quarter-final',SF:'Semi-final',Final:'Gold Final','3rd':'Bronze playoff'};
function SocialPlayerCourtCards({matches,round,playerId,activeMatches,rolling=false,current=false,next=false,paused=false,endedEarly=false}){
 return <TournivalCourtGrid numCourts={matches.length}>{matches.map(m=>{
  const active=activeMatches?.get(m.id);
  const court=rolling&&!m.result?active?.court:m.court;
  // A planned court must not be presented as an assignment during rolling play.
  const playing=!m.result&&(rolling?!!active:current&&!endedEarly);
  const mention=round||m.round?'Round '+(round||m.round):m.label||socialStageName[m.stage];
  const heading=court?'Court '+court+(mention?' · '+mention:''):mention?'Court to be assigned · '+mention:'Court to be assigned';
  const ids=m.players??m.teams.flatMap((team,i)=>team.map((_,j)=>m.id+':'+i+':'+j));
  const names=Object.fromEntries(ids.map((id,i)=>[id,m.teams[Math.floor(i/2)][i%2]]));
  const status=m.result?(current?'Score saved':'Confirmed'):endedEarly?'Awaiting score':playing?(paused?'Paused':'In play'):rolling?'Waiting for a court':next?'Up next':'Scheduled';
  return <TournivalMatchCard key={m.id} match={{...m,court,teamA:ids.slice(0,2),teamB:ids.slice(2),actualMatchStartedAt:playing?1:undefined}} names={names}
    pid={playerId} mine={!!playerId&&ids.includes(playerId)} heading={heading} statusLabel={status}/>;
 })}</TournivalCourtGrid>;
}

function PlayerTrial({event,token,invoke}){
 const shared=event==='shared';
 const [board,B]=useState(null),[err,E]=useState(''),[chosen,C]=useState(''),[tab,T]=useState(shared?'fixtures':'live');
 useEffect(()=>{
  let keep=true,timer;
  const poll=async()=>{
   let delay=5000;
   try{
    const r=await invoke(shared?{action:'player_public',token}:{action:'player_preview',event});
    if(!keep)return;B(r.board);E('');
    delay=r.board.medals.length?15000:5000;
   }catch(e){if(!keep)return;B(null);E(errText(e));delay=e?.response?.status===404?0:15000;}
   if(keep&&delay)timer=setTimeout(poll,delay);
  };
  B(null);E('');C('');T(shared?'fixtures':'live');poll();
  return()=>{keep=false;clearTimeout(timer);};
 },[event,token,invoke,shared]);
 const hasResults=!!board?.waves.some(w=>w.courts.some(m=>m.result));
 const scoresReady=board?.currentIndex!=null&&board.waves[board.currentIndex]?.courts.every(m=>m.result);
 const stage=board?.medals.length?'results':board?.waves.some(w=>w.courts.some(m=>m.stage))?'knockout':'live';
 useEffect(()=>{if(stage!=='live')T(stage);},[stage]);
 return <BrandedPlayerFrame brand={brand} wide hideEmptyInfoTabs title="Social Tournival" event={{name:board?.title||'Player view'}} stage={stage} activeTab={tab} onTab={T} hasResults={hasResults} standings={!!board?.players.length}>
  <ErrorLine value={err}/>
  {!board&&!err&&<p role="status">Opening fixtures…</p>}
  {board&&<>
   {!shared&&<label className="grid gap-1">Choose your name<select className="rounded border bg-background p-2" value={chosen} onChange={e=>C(e.target.value)}><option value="">All players</option>
     {[...board.players].sort((a,b)=>windows.compare(a.name,b.name)).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
   {board.timedWave?.pausedRemainingMs!=null&&<p role="status">The host has paused the wave.</p>}
   {board.timedWave?.endedEarlyAt!=null&&<p role="status">Wave ended early. {scoresReady?'All scores are saved. Waiting for host confirmation.':'Waiting for court scores.'}</p>}
   {board.rollingCourts&&<section className={box} aria-label="Playing now"><h2 className="font-bold">Playing now</h2>
     {!board.rollingCourts.length?<p>No courts in play.</p>:<SocialPlayerCourtCards matches={[...board.rollingCourts].sort((a,b)=>a.court-b.court)} current/>}
   </section>}
   {board.waves.length>0&&tab==='fixtures'&&<details className={box} open><summary className="font-bold">All waves and court assignments</summary>
     <div className="space-y-5">{board.waves.map((w,j)=>{
      const waiting=w.bench||[],current=j===board.currentIndex,next=j===board.nextIndex;
      return <section key={w.title} aria-label={w.title} className="space-y-2 border-t pt-3">
       <h3 className="font-bold">{w.title}{current?(scoresReady?' · All scores saved':board.timedWave?.endedEarlyAt!=null?' · Awaiting scores':board.timedWave?.pausedRemainingMs!=null?' · Paused':' · Playing now'):next?' · Up next':''}</h3>
       <p className="text-sm text-muted-foreground">{w.courts.length*4} {board.rollingCourts?'scheduled':'on court'} · {waiting.length} sitting out{waiting.length?': '+waiting.join(', '):''}</p>
       <SocialPlayerCourtCards matches={w.courts} round={w.courts.some(m=>m.stage)?null:j+1} playerId={shared?'':chosen}
        rolling={!!board.rollingCourts} activeMatches={new Map(board.rollingCourts?.map(m=>[m.id,m])??[])}
        current={current} next={next} paused={current&&board.timedWave?.pausedRemainingMs!=null} endedEarly={current&&board.timedWave?.endedEarlyAt!=null}/>
      </section>;
     })}</div>

     {board.plannedKnockouts?.length>0&&<p>Next stages: {board.plannedKnockouts.join(' → ')}. Pairings to be decided by results.</p>}
    </details>}
   {tab==='standings'?<QualificationStandingsTable leaderboard={board.standings} earlyQualification={board.earlyQualification} accentColor={brand.navy}/>:!board.waves.length?<p>Waiting for the host to create the draw.</p>:(board.rollingCourts||(shared&&tab==='fixtures'))?null:tab==='results'?
     <SocialResults board={board} pid={shared?'spectator':chosen||'spectator'} allMatchesOnly={shared}/>:['fixtures','live','knockout'].includes(tab)?
     <PlayerSport data={dataForPlayer(board,shared?'spectator':chosen||'spectator',stage)} tab={tab} allMatchesOnly={shared} accentColor={brand.navy}/>:
     <p>Social Tournival on RallyHub. Follow the published fixtures and scores.</p>}
  </>}
 </BrandedPlayerFrame>;
}
function SocialHostApproval({invoke}){
 const [email,E]=useState(''),[decision,D]=useState(null),[error,X]=useState(''),[busy,B]=useState(false);
 const change=async next=>{
  if(next==='revoked'&&!window.confirm('Revoke Social Host approval for '+email.trim()+'? Existing host links for this account will stop working.'))return;
  X('');D(null);B(true);
  try{D(await invoke({action:'host_approval',email,decision:next}));}catch(e){X(errText(e));}finally{B(false);}
 };
 return <section className={box}><h2 className="text-xl font-black">RallyHub Social Host approval</h2>
  <p>Approve an existing RallyHub account once. This does not grant Clare Pickleball membership, club access or platform privileges.</p>
  <label className="grid gap-1">RallyHub sign-in email<Input type="email" autoComplete="off" value={email} onChange={e=>{E(e.target.value);D(null);}}/></label>
  <div className="flex flex-wrap gap-2"><Button disabled={busy||!email.trim()} onClick={()=>change('approved')}>Approve Social Host</Button>
  <Button disabled={busy||!email.trim()} variant="outline" onClick={()=>change('revoked')}>Revoke Social Host</Button>
  <Button disabled={busy||!email.trim()} variant="ghost" onClick={()=>change('status')}>Check approval</Button></div>
  {decision&&<p role="status">{decision.email} · {decision.decision.replaceAll('_',' ')}</p>}<ErrorLine value={error}/>
 </section>;
}
function ShareSocialHostLink(){
 const [notice,setNotice]=useState('');
 const link='https://rallyhub.ie/social-tournival';
 const copy=async()=>{
  try{await navigator.clipboard.writeText(link);setNotice('Host link copied. Nothing was sent.');}
  catch{setNotice('Select and copy the address below.');}
 };
 return <section className={box+' mb-3'} aria-labelledby="share-social-host-title">
  <h2 id="share-social-host-title" className="text-xl font-black">Share the host link</h2>
  <p>This is the same link for every Social Tournival host. Approved hosts sign in and open their own tournaments. This link does not grant access or open your private rehearsal.</p>
  <div className="flex flex-wrap items-center gap-2">
   <Button type="button" className="min-h-11" onClick={()=>void copy()}>Copy host link</Button>
   <Input readOnly value={link} aria-label="Social Tournival host link" className="min-w-0 w-full max-w-sm sm:w-80" onFocus={e=>e.currentTarget.select()}/>
  </div>
  {notice&&<p role="status">{notice}</p>}
 </section>;
}
function StartTrial({navigate,invoke,monitorInvoke}){
 const location=useLocation();
 const [home,H]=useState(null),[homeError,HE]=useState(''),[title,T]=useState(''),[copy,C]=useState('blank');
 const requestedFrom=new URLSearchParams(location.search).get('from')||'';
 useEffect(()=>{let alive=true;invoke({action:'my_tournaments'}).then(data=>{if(alive)H(data);}).catch(e=>{if(alive)HE(errText(e));});return()=>{alive=false;};},[invoke]);
 useEffect(()=>{C(requestedFrom?'setup':'blank');},[requestedFrom]);

 const [err,E]=useState(''),[busy,B]=useState(false),[removing,R]=useState(''),[notice,N]=useState('');
 const remove=async(e,discard)=>{
  const verb=discard?'Discard':'Delete';
  const warning=discard?'This unused draft will be removed.':'This removes the tournament and its saved results from your history and disables shared player/scorer links.';
  if(!window.confirm(verb+' '+e.title+'? '+warning+' You cannot undo this here.'))return;
  R(e.event);E('');N('');
  try{
   const result=await invoke({action:discard?'discard_tournament':'delete_tournament',event:e.event,revision:e.revision,confirmed:true});
   if(!result.removed||result.event!==e.event)throw Error('Removal could not be verified. Refresh your list.');
   H(old=>({...old,events:old.events.filter(x=>x.event!==e.event)}));
   N(e.title+' removed from your tournaments.');
   if(requestedFrom===e.event)navigate(base,{replace:true});
  }catch(error){
   E(errText(error));
   try{H(await invoke({action:'my_tournaments'}));}catch{/* preserve current visible list */}
  }finally{R('');}
 };
 const eventCard=(e)=> <article key={e.event} aria-label={e.title} className="space-y-2 rounded-xl border p-3">
  <h3 className="font-bold break-words">{e.title}</h3>
  {e.updatedDate&&Number.isFinite(Date.parse(e.updatedDate))&&<p className="text-sm text-muted-foreground">Last saved {new Date(e.updatedDate).toLocaleString('en-IE',{dateStyle:'medium',timeStyle:'short'})}</p>}
  <div className="flex flex-wrap gap-2">
   <Button asChild className="min-h-12 max-w-full whitespace-normal break-words"><Link to={hostHref(e.event)}>{e.done?'View results':e.stage==='draft'?'Edit draft':'Resume'}{e.done?'':' '+e.title}</Link></Button>
   <Button asChild variant="outline" className="min-h-12"><Link to={base+'?from='+e.event}>Run another</Link></Button>
  </div>
  {(e.canDiscard||e.canDelete)&&<div className="flex flex-wrap gap-2">
   {e.canDiscard&&<Button type="button" variant="outline" className="min-h-11" disabled={!!removing||busy} onClick={()=>remove(e,true)}>Discard</Button>}
   {e.canDelete&&<Button type="button" variant="destructive" className="min-h-11" disabled={!!removing||busy} onClick={()=>remove(e,false)}>Delete</Button>}
  </div>}
  {e.stage==='in_progress'&&!e.canDelete&&<p className="text-sm text-muted-foreground">Finish the active round before removing this tournament.</p>}
 </article>;
 const start=async()=>{
  B(true);E('');
  try{const row=await invoke({action:'create_rehearsal',title:'Christmas Social Tournival — private rehearsal'});navigate(hostHref(row.event));}
  catch(e){E(errText(e));}finally{B(false);}
 };
 const from=home?.events?.find(e=>e.event===requestedFrom);
 const create=async event=>{
  event.preventDefault();B(true);E('');
  try{const row=await invoke({action:'new_tournament',title,...(from&&copy!=='blank'?{fromEvent:from.event,copyPlayers:copy==='players'}:{})});navigate(hostHref(row.event));}
  catch(e){E(errText(e));}finally{B(false);}
 };
 if(!home?.admin)return <BrandedHostFrame brand={brand} title="My Social Tournaments" subtitle="RallyHub" hostTabs={[]} onTab={()=>{}}>
  <ErrorLine value={homeError||err}/>
  {!home&&!homeError&&<p role="status">Checking Social Host access…</p>}
  {home&&!home.approved&&<p>Social Host approval is required to create tournaments. Register with your own RallyHub account and ask the organiser to approve it.</p>}
  {home?.approved&&<>
   {notice&&<p role="status" className="font-semibold text-green-700">{notice}</p>}
   {home.events.some(e=>['in_progress','ready'].includes(e.stage))&&<section className={box} aria-label="Resume saved tournament"><h2 className="text-xl font-black">Resume your tournament</h2><p>Open your saved draw and scores. You don't need to create the tournament again.</p>
    {['in_progress','ready'].map(stage=>{const events=home.events.filter(e=>e.stage===stage);return events.length>0&&<div key={stage} className="space-y-2"><h3 className="font-bold">{stage==='in_progress'?'In progress':'Ready to play'} ({events.length})</h3>{events.map(eventCard)}</div>;})}
   </section>}
   <form onSubmit={create} className={box}><h2 className="text-xl font-black">{from?'Run another tournament':'New tournament'}</h2>
    <label className="grid gap-1">Tournament name<Input value={title} required maxLength={90} onChange={e=>T(e.target.value)}/></label>
    {from&&<label className="grid gap-1">Starting point<select value={copy} onChange={e=>C(e.target.value)}>
     <option value="blank">Start blank</option><option value="setup">Copy setup only</option><option value="players">Copy setup and players</option>
    </select></label>}
    {from&&<p>Review and edit names before making the draw. Seeds must be confirmed again. Scores, draws and links never carry over.</p>}
    <Button disabled={busy||!!removing||!title.trim()} type="submit">{busy?'Creating…':'Create draft'}</Button>
   </form>
   {['draft','completed'].map(stage=>{const events=home.events.filter(e=>e.stage===stage);return <section className={box} key={stage} aria-label={stage==='draft'?'Drafts':'Completed'}><h2 className="text-xl font-black">{stage==='draft'?'Drafts':'Completed'} ({events.length})</h2>
    {!events.length&&<p>{stage==='draft'?'No unused drafts.':'No completed tournaments.'}</p>}{events.map(eventCard)}
   </section>;})}
  </>}
 </BrandedHostFrame>;
 return <BrandedHostFrame brand={brand} wide title="Social Tournival" subtitle="Super Admin · RallyHub" hostTabs={[]} onTab={()=>{}}>
  <ShareSocialHostLink/>
  <SocialHostApproval invoke={invoke}/>
  <SocialAdminMonitor invoke={monitorInvoke}/>
  <section className={box}><h2 className="text-xl font-black">Create a private rehearsal</h2>
   <p>Run a RallyHub-branded Social Tournival using sample names. Nothing is added to Clare Pickleball.</p>
   <p>Default: 10 players, two courts, five timed qualifying waves, then semi-finals, gold and bronze.</p>
   <ErrorLine value={err}/><Button disabled={busy} onClick={start}>{busy?'Preparing…':'Start private rehearsal'}</Button>
   <Button asChild variant="link"><Link to="/app/admin">Back to Super Admin</Link></Button>
  </section>
 </BrandedHostFrame>;
}

function SocialTournivalSeo(){
 const {title,description}=RALLYHUB_SHARE.socialTournival;
 return <Seo title={title} description={description} path={base} robots="noindex,follow"/>;
}
export function SocialTournivalWelcome(){
 const returnTo=encodeURIComponent(base);
 return <div className="min-h-screen bg-[#f7faf9] text-[#07184c]">
  <SocialTournivalSeo/>
  <main className="mx-auto max-w-xl px-4 py-10 sm:py-16">
   <section className="space-y-4 rounded-2xl border border-[#dbe6e8] bg-white p-5 sm:p-8">
    <img src={brand.logo} alt="RallyHub" className="w-56 max-w-full"/>
    <p className="text-sm font-bold uppercase tracking-widest text-[#078e48]">Play · Connect · Belong</p>
    <h1 className="text-3xl font-black">Social Tournival</h1>
    <p>Sign in with the RallyHub email approved for hosting.</p>
    <div className="flex flex-wrap gap-2">
     <Button asChild className="min-h-11 bg-[#078e48] text-white hover:bg-[#067b3f]"><Link to={'/login?returnTo='+returnTo}>Sign in to host</Link></Button>
     <Button asChild variant="outline" className="min-h-11"><Link to={'/register?returnTo='+returnTo}>Create a RallyHub account</Link></Button>
    </div>
    <p className="text-sm text-[#52647d]">New accounts need Social Host approval before they can run a tournament.</p>
   </section>
  </main>
  <PublicCopyrightFooter maxWidthClass="max-w-xl"/>
 </div>;
}

export default function SocialTournivalTrial({view='start',invoke=request,monitorInvoke}){
 const {event}=useParams(),navigate=useNavigate(),location=useLocation();
 useEffect(()=>{
  const meta=view==='start'?null:document.createElement('meta');
  if(meta){meta.name='robots';meta.content='noindex, nofollow';document.head.appendChild(meta);}
  const ref=document.createElement('meta');ref.name='referrer';ref.content='no-referrer';document.head.appendChild(ref);
  return()=>{meta?.remove();ref.remove();};
 },[view]);
 if(view==='player')return <PlayerTrial event={event} token={location.hash.slice(1)} invoke={invoke}/>;
 if(view==='host')return <HostTrial event={event} navigate={navigate} invoke={invoke}/>;
 return <><SocialTournivalSeo/><StartTrial navigate={navigate} invoke={invoke} monitorInvoke={monitorInvoke}/></>;
}
