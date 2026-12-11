import React,{useEffect,useState,useRef} from 'react';
import {base44} from '@/api/base44Client';
import PrizeDrum,{usePrizeSound} from './PrizeDrum';
import {prizeRevealDuration,currentPrizeRecord} from '@/lib/tournivalPrizeView';
import {personDisplayName} from '@/lib/personDisplayName.mjs';
import {Button} from '@/components/ui/button';

export default function TournivalSpotPrize({tournament,rehearsal,playerMap,onReturn,medalsReady=true,breakAvailable=true}){
 const [data,setData]=useState(null),[excluded,setExcluded]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[revealing,setRevealing]=useState(false);
 const [saveStatus,setSaveStatus]=useState('idle'),[drawNames,setDrawNames]=useState([]);
 const soundOutput=usePrizeSound(true,'draw');
 const lock=useRef(false),timer=useRef(null),panel=useRef(null);
 const key='tournival-prize-pending:'+(tournament.rehearsalEventId||tournament.id)+':'+!!rehearsal;
 const [pending,setPending]=useState(()=>{try{return JSON.parse(sessionStorage.getItem(key)||'null')}catch{return null}});
 const remember=p=>{setPending(p);try{p?sessionStorage.setItem(key,JSON.stringify(p)):sessionStorage.removeItem(key)}catch{}};
 async function request(prizeAction,extra={}){
  let timer;
  const selecting=prizeAction==='draw'||prizeAction==='redraw';
  let r;
  try{
   r=await Promise.race([
    base44.functions.invoke('legacyTournamentManager',{action:'spot_prize',tournamentId:tournament.rehearsalEventId||tournament.id,rehearsal:!!rehearsal,prizeAction,...extra}),
    new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(selecting?'Connection slow. Recover this prize before drawing another.':'Connection slow. Check the latest draw before trying again.')),prizeAction==='read'?7000:12000);})
   ]);
  }finally{clearTimeout(timer);}
  if(r.data?.error||!r.data?.draw)throw Error(r.data?.error||'Draw unavailable');
  setData(r.data);setExcluded(r.data.draw.excluded);return r.data;
 }
 useEffect(()=>{
  panel.current?.focus({preventScroll:true});
  panel.current?.scrollIntoView({block:'start'});
  request('read').catch(e=>setError(e.message));
  return()=>clearTimeout(timer.current);
 },[]);
 async function act(action){
  if(lock.current||!data)return false;
  lock.current=true;setBusy(true);setError('');if(action==='configure')setSaveStatus('saving');
  const selection=action==='draw'||action==='redraw';
  const targetNumber=draw=>draw.winners.length+(action==='draw'?1:0);
  let op=pending||{expectedRevision:data.revision,excluded,operationId:crypto.randomUUID(),kind:action,expectedPrizeNumber:targetNumber(data.draw),
    ...(action==='redraw'?{expectedPrizeOperation:currentPrizeRecord(data.draw)?.operationId||currentPrizeRecord(data.draw)?.playerId}:{})};
  const recorded=draw=>[...draw.winners,...(draw.absent||[])].some(w=>w.operationId===op.operationId);
  const candidates=source=>source.pool.roster.filter(id=>!source.pool.medals.includes(id)&&!source.draw.excluded.includes(id)&&
    !source.draw.winners.some(w=>w.playerId===id)&&!(source.draw.absent||[]).some(w=>w.playerId===id));
  const namedPool=ids=>[...new Set(ids.map(id=>personDisplayName(playerMap[id]||'')).filter(Boolean))];
  try{
   if(selection){
    const latest=await request('read');
    if(recorded(latest.draw)){remember(null);return true;}
    if(op.expectedPrizeNumber!==targetNumber(latest.draw)){
     remember(null);throw Error('The prize list changed. The confirmed results are shown; no extra prize was drawn.');
    }
    const current=currentPrizeRecord(latest.draw);
    if(action==='redraw'&&op.expectedPrizeOperation!==(current?.operationId||current?.playerId)){
     remember(null);throw Error('The active prize changed; review the draw before trying again.');
    }
    op={...op,expectedRevision:latest.revision,excluded:latest.draw.excluded};remember(op);
    setDrawNames(namedPool(candidates(latest)));
   }
   const committed=await request(action,op);if(action==='configure')setSaveStatus('saved');
   if(selection){if(committed.draw.spinIds?.length)setDrawNames(namedPool(committed.draw.spinIds));remember(null);setRevealing(true);timer.current=setTimeout(()=>setRevealing(false),prizeRevealDuration(currentPrizeRecord(committed.draw)));}
   return true;
  }catch(e){
   if(action==='configure')setSaveStatus('failed');setError(e.message);
   const recovered=await request('read').catch(()=>null);
   if(selection&&recovered){
    if(recorded(recovered.draw)){remember(null);setError('');return true;}
    const current=currentPrizeRecord(recovered.draw);
    const changed=action==='redraw'&&op.expectedPrizeOperation!==(current?.operationId||current?.playerId);
    if(changed||op.expectedPrizeNumber!==targetNumber(recovered.draw)||!candidates(recovered).length)remember(null);
    else remember({...op,expectedRevision:recovered.revision});
   }
   return false;
  }finally{lock.current=false;setBusy(false)}
 }
 const winners=data?.draw.winners||[],won=new Set(winners.map(w=>w.playerId));
 const absent=data?.draw.absent||[],absentIds=new Set(absent.map(w=>w.playerId));
 const remaining=data?.pool.roster.filter(id=>!data.pool.medals.includes(id)&&!excluded.includes(id)&&!won.has(id)&&!absentIds.has(id)).length||0;
 const current=currentPrizeRecord(data?.draw);
 const saving=busy||revealing,live=!!data?.draw?.live;
 const canReturn=!saving;
 const returnToHost=async()=>{if(canReturn&&(pending||!live||await act('finish')))onReturn?.();};
 return <section ref={panel} tabIndex={-1} aria-labelledby="tournival-spot-prize-title" className="scroll-mt-20 rounded-xl border bg-card p-3 md:p-4 space-y-3">
  <header className="flex flex-wrap items-center justify-between gap-2">
   <div><h2 id="tournival-spot-prize-title" className="text-xl font-bold">Spot Prize Draw</h2><p className="text-xs text-muted-foreground">{tournament.name}{rehearsal?' · Yellow rehearsal only':''}</p></div>
   {onReturn&&live&&<Button variant="ghost" disabled={busy} onClick={onReturn}>Back to Tournament (leave draw on screen)</Button>}
   {onReturn&&<Button variant="outline" disabled={!canReturn} onClick={returnToHost}>{live&&!pending?(medalsReady?'End Draw & Return':'Pause Draw & Return'):'Return to Match Control'}</Button>}
  </header>
  {error&&<p role="alert" className="rounded border border-destructive/50 p-2 text-sm">{error}</p>}
  {!data?<>{!error?<p role="status">Loading prize eligibility…</p>:<Button onClick={()=>request('read').then(()=>setError('')).catch(e=>setError(e.message))}>Refresh eligibility</Button>}</>:<>
   <div role="group" aria-label="Spot prize actions" className="flex flex-wrap items-center gap-2 rounded-lg border p-2">
    <Button size="sm" variant="outline" disabled={saving||!!pending||(!live&&!breakAvailable)} onClick={()=>act(live?'finish':'start')}>{live?(medalsReady?'End Prize Draw':'Pause Prize Draw'):'Start Live Prize Draw'}</Button>
    <Button size="sm" variant="outline" className={saveStatus==='saved'?'bg-green-100 text-green-900 border-green-300 disabled:opacity-100':''} disabled={saving||!!pending||saveStatus==='saved'} onClick={()=>act('configure')}>{saveStatus==='saving'?'Saving eligibility…':saveStatus==='saved'?'✓ Eligibility saved':saveStatus==='failed'?'Retry save eligibility':'Save eligibility'}</Button>
    <Button size="sm" disabled={saving||(!pending&&(!breakAvailable||!remaining||JSON.stringify(excluded)!==JSON.stringify(data.draw.excluded)))} onClick={()=>act(pending?.kind||'draw')}>{busy&&saveStatus!=='saving'?'Working…':pending?'Recover pending draw':'Draw Prize '+(winners.length+1)}</Button>
    {current&&<Button size="sm" variant="outline" disabled={saving||!!pending||!breakAvailable||!remaining||JSON.stringify(excluded)!==JSON.stringify(data.draw.excluded)} onClick={()=>{
     if(window.confirm('Mark '+(playerMap[current.playerId]||'this player')+' absent and redraw Prize '+winners.length+'?'))void act('redraw');
    }}>Redraw (winner absent)</Button>}
    {soundOutput.control}
    <p className="text-sm text-muted-foreground">{remaining} in the hat · {winners.length} {winners.length===1?'prize':'prizes'} drawn</p>
   </div>
   {pending&&!busy&&<p role="status" className="text-sm text-muted-foreground">Recover the saved prize before drawing again. You can return to Match Control without losing this recovery.</p>}
   {!breakAvailable&&<p role="status" className="text-sm text-muted-foreground">Wait for the courts to finish before drawing the next prize.</p>}
   <span role="status" className="sr-only">{saveStatus==='saved'?'Eligibility saved successfully':saveStatus==='saving'?'Saving eligibility':''}</span>
   {winners.length>0&&<div className="space-y-2 text-center">
    <PrizeDrum spinning={revealing} names={drawNames} winner={playerMap[winners.at(-1).playerId]||'Player'} number={winners.length}
      drawKey={current?.operationId||current?.at} duration={prizeRevealDuration(current)} soundOutput={soundOutput}/>
    {revealing&&<Button size="sm" variant="outline" onClick={()=>{clearTimeout(timer.current);setRevealing(false)}}>Reveal winner now</Button>}
   </div>}
   {(winners.length>(revealing?1:0)||absent.length>0)&&<details className="rounded-lg border p-3"><summary className="cursor-pointer font-semibold">Prize Winners <span className="font-normal text-muted-foreground">· Organiser only</span></summary><ol className="mt-2 space-y-1">
    {winners.slice(0,revealing?-1:undefined).map((w,i)=><li key={w.playerId}>Prize {i+1}: {playerMap[w.playerId]||w.playerId}</li>)}</ol>
    {absent.length>0&&<div className="mt-2 text-sm text-muted-foreground"><strong>Redrawn because absent</strong><ul>{absent.map(w=><li key={w.operationId||w.playerId}>Prize {w.prizeNumber}: {playerMap[w.playerId]||w.playerId}</li>)}</ul></div>}
   </details>}
   <details className="rounded-lg border p-3" data-testid="spot-prize-eligibility">
    <summary className="cursor-pointer font-semibold">Manage eligibility <span className="font-normal text-muted-foreground">· {remaining} eligible</span></summary>
    <div className="mt-2 grid gap-2 sm:grid-cols-2">{data.pool.roster.map(id=>{const medal=data.pool.medals.includes(id),winner=won.has(id);return <label key={id} className="flex gap-2 rounded border p-2"><input type="checkbox" disabled={medal||winner||absentIds.has(id)||saving||!!pending} checked={!medal&&!winner&&!absentIds.has(id)&&!excluded.includes(id)} onChange={e=>{setSaveStatus('idle');setExcluded(old=>e.target.checked?old.filter(x=>x!==id):[...old,id])}}/>{playerMap[id]||id}{medal?' · Medallist':winner?' · Prize winner':absentIds.has(id)?' · Absent':''}</label>})}</div>
   </details>
  </>}
 </section>;
}
