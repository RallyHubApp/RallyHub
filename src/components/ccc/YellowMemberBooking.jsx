import React,{useMemo,useState} from 'react';
import {Button} from '@/components/ui/button';
import MemberSessionsRehearsal from './MemberSessionsRehearsal';
import YellowSessionGroupPreview from './YellowSessionGroupPreview';
import {startYellowBooking,yellowBookingClient,yellowBookingPlayers} from '@/lib/ccc/yellowBookingBrowserStore.mjs';

const adminPath='/app/club-command-centre';
const playerPath='/app/play';
export function YellowMemberBookingAdmin({initialRoom='',baseAdmin=adminPath,basePlayer=playerPath}) {
 const [room,setRoom]=useState(initialRoom),[error,setError]=useState('');
 const client=useMemo(()=>room?yellowBookingClient(room,'admin'):null,[room]);
 function start(){
  try{
   const next=startYellowBooking();
   history.replaceState(null,'',baseAdmin+'?booking-rehearsal='+encodeURIComponent(next));
   setRoom(next);setError('');
  }catch(e){setError(e.message);}
 }
 return <main className="mx-auto max-w-7xl space-y-4 p-4 sm:p-6">
  <h1 className="text-2xl font-bold">Club Command Centre</h1>
  <section className="space-y-3 rounded-xl border border-amber-400 bg-amber-50 p-4 text-slate-950">
   <h2 className="text-lg font-bold">Session bookings · Yellow rehearsal</h2>
   <p className="text-sm">Open the dummy player in a second tab in this browser. No extra sign-in. These are practice bookings only.</p>
   <div className="flex flex-wrap gap-3">
    <Button onClick={start}>{room?'Start a fresh rehearsal':'Start booking rehearsal'}</Button>
    {room&&yellowBookingPlayers.map(p=><a key={p.id} className="inline-flex min-h-11 items-center rounded-md border border-amber-700 px-3 font-semibold" target="_blank" rel="noopener noreferrer"
      href={basePlayer+'?booking-rehearsal='+encodeURIComponent(room)+'&player='+encodeURIComponent(p.id)}>Open {p.name.toLowerCase()}</a>)}
   </div>
   {error&&<p role="alert">{error}</p>}
  </section>
  {client&&<><YellowSessionGroupPreview/><MemberSessionsRehearsal key={room} client={client} role="admin"/></>}
 </main>;
}
export function YellowMemberBookingPlayer({room,personId}) {
 const player=yellowBookingPlayers.find(p=>p.id===personId);
 const client=useMemo(()=>player?yellowBookingClient(room,'member',personId):null,[room,personId,player]);
 return <main className="mx-auto max-w-6xl space-y-4 p-4">
  <h1 className="text-2xl font-bold">My Sessions · Yellow rehearsal</h1>
  {player?<><p className="text-sm font-semibold">Viewing as {player.name.toLowerCase()}</p><MemberSessionsRehearsal client={client} role="member"/></>
   :<p role="alert">Open a dummy player link from the Yellow admin screen.</p>}
 </main>;
}
