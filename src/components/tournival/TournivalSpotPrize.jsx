import React,{useEffect,useState,useRef} from 'react';
import {base44} from '@/api/base44Client';
import {Button} from '@/components/ui/button';
export default function TournivalSpotPrize({tournament,rehearsal,playerMap}){
 const [data,setData]=useState(null),[excluded,setExcluded]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[revealing,setRevealing]=useState(false);
 const lock=useRef(false),timer=useRef(null);
 const key='tournival-prize-pending:'+tournament.id+':'+!!rehearsal;
 const [pending,setPending]=useState(()=>{try{return JSON.parse(sessionStorage.getItem(key)||'null')}catch{return null}});
 const remember=p=>{setPending(p);try{p?sessionStorage.setItem(key,JSON.stringify(p)):sessionStorage.removeItem(key)}catch{}};
 async function request(prizeAction,extra={}){
  const r=await base44.functions.invoke('legacyTournamentManager',{action:'spot_prize',tournamentId:tournament.rehearsalEventId||tournament.id,rehearsal:!!rehearsal,prizeAction,...extra});
  if(r.data?.error||!r.data?.draw)throw Error(r.data?.error||'Draw unavailable');
  setData(r.data);setExcluded(r.data.draw.excluded);return r.data;
 }
 useEffect(()=>{request('read').catch(e=>setError(e.message));return()=>clearTimeout(timer.current)},[]);
 async function act(action){
  if(lock.current)return;lock.current=true;setBusy(true);setError('');
  try{const op=pending||{expectedRevision:data.revision,excluded,operationId:crypto.randomUUID()};if(action==='draw')remember(op);await request(action,op);if(action==='draw')remember(null);
   if(action==='draw'){setRevealing(true);timer.current=setTimeout(()=>setRevealing(false),4000)}
  }catch(e){setError(e.message);const recovered=await request('read').catch(()=>null);if(recovered&&pending&&recovered.draw.winners.some(w=>w.operationId===pending.operationId))remember(null)}finally{lock.current=false;setBusy(false)}
 }
 const winners=data?.draw.winners||[],won=new Set(winners.map(w=>w.playerId)),remaining=data?.pool.roster.filter(id=>!data.pool.medals.includes(id)&&!excluded.includes(id)&&!won.has(id)).length||0;
 return <section className="rounded-xl border p-4 space-y-3"><h2 className="text-xl font-bold">Spot Prize Draw</h2>{error&&<p role="alert">{error}</p>}{!data?<Button onClick={()=>request('read').catch(e=>setError(e.message))}>Refresh eligibility</Button>:<><p>{remaining} names in the hat · {winners.length} prizes drawn</p><div className="grid sm:grid-cols-2 gap-2">{data.pool.roster.map(id=>{const medal=data.pool.medals.includes(id),winner=won.has(id);return <label key={id} className="border rounded p-2 flex gap-2"><input type="checkbox" disabled={medal||winner||busy||revealing} checked={!medal&&!winner&&!excluded.includes(id)} onChange={e=>setExcluded(old=>e.target.checked?old.filter(x=>x!==id):[...old,id])}/>{playerMap[id]||id}{medal?' · Medallist':winner?' · Prize winner':''}</label>})}</div><Button disabled={busy||revealing||!!pending} onClick={()=>act('configure')}>Save eligibility</Button> <Button disabled={busy||revealing||(!pending&&(!remaining||JSON.stringify(excluded)!==JSON.stringify(data.draw.excluded)))} onClick={()=>act('draw')}>{pending?'Recover pending draw':'Draw next prize'}</Button>{revealing?<div role="status" className="p-6 text-center"><p className="animate-pulse text-xl">🎟 Drawing from the hat…</p><Button onClick={()=>{clearTimeout(timer.current);setRevealing(false)}}>Reveal winner now</Button></div>:winners.length>0&&<div className="p-4 border rounded text-center text-2xl font-bold">Congratulations! {playerMap[winners.at(-1).playerId]||winners.at(-1).playerId}</div>}<ol>{winners.slice(0,revealing?-1:undefined).map((w,i)=><li key={w.playerId}>Prize {i+1}: {playerMap[w.playerId]||w.playerId}</li>)}</ol></>}</section>
}
