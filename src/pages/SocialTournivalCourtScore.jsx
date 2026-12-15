import React,{useEffect,useState} from 'react';
import {Link,useParams} from 'react-router-dom';
import {base44} from '@/api/base44Client';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';

export default function SocialTournivalCourtScore({manage=false,invoke=null}){
 const {event}=useParams(), [data,setData]=useState(null), [error,setError]=useState(''), [status,setStatus]=useState(0), [busy,setBusy]=useState(false);
 const [email,setEmail]=useState(''), [court,setCourt]=useState(1), [scores,setScores]=useState({a:'',b:'',serving:''});
 const request=async(action,body={})=>{
  if(invoke)return invoke({action,event,...body});
  const response=await base44.functions.invoke('socialTournivalTrial',{action,event,...body});
  if(response.data?.error)throw Error(response.data.error);
  return response.data;
 };
 const run=async fn=>{setBusy(true);setError('');setStatus(0);
  try{await fn();}catch(e){setStatus(e?.response?.status||e?.status||0);setError(e?.response?.data?.error||e.message||'Could not complete the request.');}finally{setBusy(false);}
 };
 const refresh=async()=>{
  const result=await request(manage?'load':'scorer_load');
  const next=manage?result:result.courtScore;
  if(!manage&&data?.match?.id!==next?.match?.id)setScores({a:'',b:'',serving:''});
  setData(next);
 };
 useEffect(()=>{setData(null);run(refresh);},[event,manage]);
 const appoint=action=>run(async()=>{try{setData(await request(action,{revision:data.revision,court,email}));setEmail('');}catch(e){
   if((e?.response?.status||e?.status)===409)await refresh();throw e;
 }});
 const save=()=>run(async()=>{
   const payload={revision:data.revision,matchId:data.match.id,matchRevision:data.match.revision,waveIndex:data.waveIndex,startedAt:data.startedAt,score:scores};
   try{setData((await request('scorer_save',payload)).courtScore);if(data.match.revision!=null)setScores({a:'',b:'',serving:''});}
   catch(e){if((e?.response?.status||e?.status)!==409)throw e;
    const latest=(await request('scorer_load')).courtScore;setData(latest);
    if(latest.score||latest.match?.id!==payload.matchId||latest.startedAt!==payload.startedAt||!latest.canScore)throw e;
    setData((await request('scorer_save',{...payload,revision:latest.revision})).courtScore);if(data.match.revision!=null)setScores({a:'',b:'',serving:''});
   }
 });
 const scorePath='/social-tournival/score/'+event;
 const signIn='/login?returnTo='+encodeURIComponent(manage?'/social-tournival/court-help/'+event:scorePath);
 const blocked=status===401||status===403||status===404;
 return <main className="mx-auto max-w-xl space-y-4 p-4 sm:p-8">
  <p className="text-sm font-bold uppercase tracking-wide text-primary">RallyHub Social Tournival</p>
  <h1 className="text-2xl font-black">{manage?'Court scorers':data?'Court '+data.court+' · Enter final score':'Court score entry'}</h1>
  {manage&&<Link className="text-sm underline" to={'/social-tournival/host/'+event}>Back to host controls</Link>}
  {data&&!blocked&&<h2 className="font-bold">{data.title}</h2>}
  {error&&<p role="alert" className="text-sm text-destructive">{error}</p>}
  {status===401&&<Link className="underline" to={signIn}>Sign in to RallyHub</Link>}
  {!manage&&!blocked&&<Button variant="outline" type="button" disabled={busy} onClick={()=>run(refresh)}>Refresh court</Button>}
  {manage&&data?.state&&!blocked&&<section className="space-y-3 rounded-xl border p-4">
   <p className="text-sm">Appoint one person per court using their own RallyHub sign-in email. They can enter final scores for that court only. Access expires within 24 hours.</p>
   <form className="space-y-3" onSubmit={e=>{e.preventDefault();appoint('appoint_scorer');}}>
    <label className="block text-sm">Court <select value={court} onChange={e=>setCourt(Number(e.target.value))} className="min-h-10 rounded border bg-background px-2">
     {Array.from({length:Number(data.state.settings.courts)},(_,i)=><option key={i+1} value={i+1}>{i+1}</option>)}
    </select></label>
    <label className="block text-sm">Helper’s RallyHub email <Input type="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label>
    <Button disabled={busy||data.state.done}>Appoint or replace scorer</Button>
   </form>
   {data.courtScorers?.map(g=><div key={g.court} className="flex flex-wrap items-center justify-between gap-2 text-sm"><span>Court {g.court}: {g.email}</span><Button variant="outline" disabled={busy||data.state.done} onClick={()=>run(async()=>setData(await request('remove_scorer',{revision:data.revision,court:g.court})))}>Revoke court {g.court}</Button></div>)}
   {data.courtScorers?.length>0&&<div><label className="block text-sm">Share this link only with your appointed helpers<Input readOnly value={window.location.origin+scorePath} onFocus={e=>e.target.select()}/></label><p className="text-xs text-muted-foreground">The link alone does not grant access.</p></div>}
  </section>}
  {!manage&&data&&!blocked&&<section className="space-y-3 rounded-xl border p-4">
   {data.wave&&<p className="font-semibold">{data.wave}</p>}
   {!data.match?<p>There is no match underway on your court. Refresh when the host starts the next wave.</p>:data.score?<p role="status">Saved: {data.score.a}–{data.score.b}</p>:<>
    {!data.canScore&&<p>Scoring opens after the timed wave ends. Refresh when play finishes.</p>}
    <form className="space-y-3" onSubmit={e=>{e.preventDefault();save();}}>
     {['a','b'].map((side,i)=><label className="block text-sm" key={side}>{data.match.teams[i].join(' & ')}
      <Input required type="text" inputMode="numeric" pattern="[0-9]{1,2}" maxLength={2} disabled={!data.canScore||busy} value={scores[side]}
       onChange={e=>setScores({...scores,[side]:e.target.value.replace(/[^0-9]/g,'').slice(0,2)})}/></label>)}
     {data.timed&&scores.a!==''&&scores.b!==''&&Number(scores.a)===Number(scores.b)&&<label className="block text-sm">Team serving at the horn <select required disabled={busy||!data.canScore} className="min-h-10 rounded border bg-background px-2" value={scores.serving} onChange={e=>setScores({...scores,serving:e.target.value})}><option value="">Choose team</option><option value="A">{data.match.teams[0].join(' & ')}</option><option value="B">{data.match.teams[1].join(' & ')}</option></select></label>}
     <Button disabled={busy||!data.canScore}>{busy?'Saving…':'Save final score'}</Button>
    </form>
   </>}
  </section>}
 </main>;
}
