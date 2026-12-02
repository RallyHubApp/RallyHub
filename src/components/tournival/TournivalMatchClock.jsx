import React,{useEffect,useState} from 'react';
export default function TournivalMatchClock({startedAt,finishedAt}){
 const [now,setNow]=useState(Date.now);
 useEffect(()=>{if(!Number.isFinite(startedAt)||Number.isFinite(finishedAt))return;setNow(Date.now());const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[startedAt,finishedAt]);
 if(!Number.isFinite(startedAt))return null;
 const seconds=Math.max(0,Math.floor(((finishedAt??now)-startedAt)/1000));
 return <span aria-label="Match elapsed time" className="font-bold tabular-nums text-emerald-700 dark:text-emerald-300">{String(Math.floor(seconds/60)).padStart(2,'0')}:{String(seconds%60).padStart(2,'0')}</span>;
}
