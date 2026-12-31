import React,{useCallback,useEffect,useRef,useState} from 'react';
import {base44} from '@/api/base44Client';
import {Button} from '@/components/ui/button';
import {Link} from 'react-router-dom';
const origin='https://uat.dupr.gg';
export default function DuprPlayerUatPanel(){
 const [link,setLink]=useState(null),[frame,setFrame]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const iframe=useRef(null),pending=useRef(false);
 const call=useCallback(async(action,data={})=>{
  let r;
  try { r=await base44.functions.invoke('duprPlayerUatPrivate',{action,...data}); }
  catch(e) { throw Error(e.response?.data?.error || 'Private DUPR UAT request failed. Please report this message.'); }
  if(!r?.data?.success)throw Error(r?.data?.error||'DUPR test connection unavailable');
  return r.data;
 },[]);
 const refresh=useCallback(async()=>{const r=await call('uat_player_status');setLink(r);},[call]);
 useEffect(()=>{refresh().catch(e=>setError(e.message));},[refresh]);
 useEffect(()=>{
  if(!frame)return;
  const receive=async e=>{
   if(e.origin!==origin||e.source!==iframe.current?.contentWindow||pending.current)return;
   const p=e.data?.data&&typeof e.data.data==='object'?e.data.data:e.data;
   const accessToken=p?.accessToken||p?.userToken,refreshToken=p?.refreshToken;
   if(typeof accessToken!=='string'||typeof refreshToken!=='string')return;
   pending.current=true;setBusy(true);setError('');
   try{
    await call('uat_player_connect',{accessToken,refreshToken});
    setFrame('');await refresh();
    try{await call('uat_player_subscribe');await refresh();}
    catch{setError('Connected, but rating notifications could not be enabled. Retry below.');}
   }catch(err){setError(err.message);pending.current=false;}
   finally{setBusy(false);}
  };
  window.addEventListener('message',receive);return()=>window.removeEventListener('message',receive);
 },[frame,call,refresh]);
 const start=async()=>{setBusy(true);setError('');try{
  const r=await call('uat_player_start'),u=new URL(r.url);
  if(u.origin!==origin||!u.pathname.startsWith('/login-external-app/'))throw Error('Unexpected DUPR sign-in address');
  pending.current=false;setFrame(u.toString());
 }catch(e){setError(e.message);}finally{setBusy(false);}};
 const subscribe=async()=>{setBusy(true);setError('');try{await call('uat_player_subscribe');await refresh();}catch(e){setError(e.message);}finally{setBusy(false);}};
 return <section className="mt-4 rounded-lg border border-border p-3 space-y-3">
  <p className="text-xs font-semibold">DUPR connection · private UAT</p>
  <p className="text-sm">{link?.connected?'Verified DUPR '+link.duprId:'Connect your own DUPR account through DUPR sign-in.'}</p>
  {link?.connected&&!link.eligible&&<p role="status" className="text-sm">DUPR basic entitlement was not verified. Check your DUPR account and reconnect before rated play.</p>}
  {link?.connected&&<p className="text-xs text-muted-foreground">Singles {link.singles??'NR'} · Doubles {link.doubles??'NR'} · {link.ratingUpdatedAt?'Updated '+link.ratingUpdatedAt:'Awaiting rating notification'}</p>}
  {!frame&&<Button disabled={busy||!link} onClick={start}>{link?.connected?'Reconnect DUPR':'Connect DUPR'}</Button>}
  {link?.connected&&!link.subscribed&&<Button variant="outline" disabled={busy} onClick={subscribe}>Enable rating notifications</Button>}
  {frame&&<><iframe ref={iframe} title="DUPR UAT sign-in" src={frame} className="w-full h-[560px] bg-white rounded"/><Button variant="outline" disabled={busy} onClick={()=>{setFrame('');pending.current=false;}}>Close sign-in</Button></>}
  <p className="text-xs text-muted-foreground"><Link className="underline" to="/contact">Contact RallyHub about a DUPR match dispute</Link></p>
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
 </section>;
}
