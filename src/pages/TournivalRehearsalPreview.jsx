import React,{useEffect,useState} from 'react';
import {useParams} from 'react-router-dom';
import {base44} from '@/api/base44Client';
import TournivalHall from '@/components/tournival/TournivalHall';
import PublicTournivalPlayer from './PublicTournivalPlayer';
export default function TournivalRehearsalPreview(){
 const {id,view,playerId}=useParams(),[data,setData]=useState(null),[error,setError]=useState('');
 useEffect(()=>{let alive=true,timer;async function load(){try{
 const r=await base44.functions.invoke('legacyTournamentManager',{action:'rehearsal_preview',tournamentId:id,view,playerId});
 if(!r.data?.preview)throw Error(r.data?.error||'Rehearsal unavailable');
 if(alive){setData(r.data.preview);setError('');}
 }catch(e){if(alive){setData(null);setError(e.message);}}finally{if(alive)timer=setTimeout(load,5000);}}load();return()=>{alive=false;clearTimeout(timer)}},[id,view,playerId]);
 return <main className="p-3"><p className="bg-amber-100 text-amber-950 font-bold p-3">REHEARSAL ONLY — authorised host preview, not a live participant link</p>{error?<p role="alert">{error}</p>:!data?<p>Loading rehearsal…</p>:view==='hall'?<TournivalHall {...data}/>:<PublicTournivalPlayer previewData={data}/>}</main>;
}
