import React,{useEffect,useRef,useState} from 'react';
import {useParams} from 'react-router-dom';
import {base44} from '@/api/base44Client';
import TournivalHall from '@/components/tournival/TournivalHall';
import RallyHubPublicBrand from '@/components/branding/RallyHubPublicBrand';
import {Button} from '@/components/ui/button';

export default function PublicTournivalHall(){
 const {id}=useParams(),[view,setView]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(true);
 const lastRequest=useRef(0),inFlight=useRef(false),rev=useRef(null),retries=useRef(0),[manual,setManual]=useState(0);
 useEffect(()=>{
  let mounted=true,timer,medals=false;
  const refresh=async()=>{
   if(inFlight.current){timer=setTimeout(refresh,1000);return;}
   inFlight.current=true;lastRequest.current=Date.now();
   try{
    const res=await base44.functions.invoke('tournivalPublicRead',{
     tournamentId:id,...(rev.current===null?{}:{clientRevision:rev.current})
    });
    if(!mounted)return;
    const data=res?.data||{};
    if(data.error)throw Error(data.error);
    if(!data.unchanged){
     rev.current=data.revision??null;
     const bracket=data.state?.knockoutState?.bracket||[];medals=bracket.some(m=>['Final','3rd'].includes(m.stage)&&m.actualMatchStartedAt&&!m.result);
     setView({event:data.event,state:data.state,playerMap:data.playerMap});
    }
    retries.current=0;setError('');setLoading(false);
   }catch(e){if(!mounted)return;setError(e.message||'Live Hall temporarily unavailable');
     retries.current=Math.min(6,retries.current+1);setLoading(false);
   }
   finally{inFlight.current=false;}
   if(mounted){
    const delay=retries.current?Math.min(120000,15000*2**retries.current):(document.hidden?90000:medals?2000:10000);
    timer=setTimeout(refresh,delay+Math.floor(Math.random()*(medals&&!retries.current?500:2000)));
   }
  };
  timer=setTimeout(refresh,manual?0:Math.floor(Math.random()*5000));
  return()=>{mounted=false;clearTimeout(timer);};
 },[id,manual]);
 return <main className="h-[100dvh] overflow-hidden bg-background text-foreground">
  <div className="w-full h-full">

   {loading?<p>Loading Live Hall…</p>:view?<TournivalHall tournament={view.event} state={view.state} playerMap={view.playerMap||{}} standalone />:null}
   {error&&<p className="bg-amber-100 text-amber-950 p-3 font-bold" role="alert">Connection interrupted — showing last confirmed state. {error}</p>}
   <Button className="fixed top-1 right-1 opacity-0 focus:opacity-100 hover:opacity-100" variant="outline" onClick={()=>{if(!inFlight.current&&Date.now()-lastRequest.current>=10000)setManual(n=>n+1)}}>Refresh confirmed scores</Button>
   
  </div>
 </main>;
}
