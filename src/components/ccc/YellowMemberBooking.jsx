import React,{useMemo,useState} from 'react';
import {Button} from '@/components/ui/button';
import MemberSessionsRehearsal from './MemberSessionsRehearsal';
import YellowSessionGroupPreview from './YellowSessionGroupPreview';
import YellowSessionGroupEditor from './YellowSessionGroupEditor';
import {scanYellowWeeklyInvites,startYellowBooking,yellowBookingClient,yellowBookingPlayers} from '@/lib/ccc/yellowBookingBrowserStore.mjs';

const adminPath='/app/club-command-centre';
const playerPath='/app/play';
function WeeklyInviteRehearsal({room}){
 const [result,setResult]=useState(null), [busy,setBusy]=useState(false), [error,setError]=useState('');
 async function run(){
  setBusy(true);setError('');
  try{setResult(await scanYellowWeeklyInvites(room));}
  catch{setResult(null);setError('The test scan could not run. Start a fresh rehearsal and try again.');}
  finally{setBusy(false);}
 }
 return <section className="space-y-3 rounded-xl border p-4" aria-label="Weekly invitation rehearsal">
   <h2 className="text-lg font-bold">Test weekly invitations</h2>
   <p className="text-sm">Uses practice sessions only. Run twice to check that no invitation is repeated. Nothing is sent to members.</p>
   <Button variant="outline" type="button" className="min-h-11" disabled={busy} onClick={run}>{busy?'Checking practice sessions…':'Run practice invite scan'}</Button>
   {error&&<p role="alert">{error}</p>}
   {result&&<dl className="grid gap-2 text-sm sm:grid-cols-3" aria-live="polite">
    <div><dt>Eligible invitations</dt><dd className="font-semibold">{result.eligible}</dd></div>
    <div><dt>Simulated this run</dt><dd className="font-semibold">{result.simulated}</dd></div>
    <div><dt>Already simulated</dt><dd className="font-semibold">{result.duplicates}</dd></div>
    {result.blocked>0&&<div><dt>Needs delivery review</dt><dd className="font-semibold">{result.blocked}</dd></div>}
   </dl>}
  </section>;
}
function WaitlistTimingRehearsal({client}){
 const [result,setResult]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 async function advance(){
  setBusy(true);setError('');setResult(null);
  try{setResult(await client.advanceWaitlistClock());}
  catch(e){setError(e.message);}
  finally{setBusy(false);}
 }
 return <section aria-label="Waitlist timing rehearsal" className="space-y-2 rounded-xl border p-4">
  <h2 className="text-lg font-bold">Test waiting list expiry</h2>
  <p className="text-sm">Advance practice time to check that an unclaimed place goes to the next eligible person. An unresolved payment keeps its place reserved.</p>
  <Button type="button" className="min-h-11" variant="outline" disabled={busy} onClick={advance}>{busy?'Checking places…':'Advance practice clock 3 minutes'}</Button>
  {result&&<p role="status">{result.expired} offers expired · {result.offered} places offered · {result.paymentReview} payments need review. No messages sent.</p>}
  {error&&<p role="alert">{error}</p>}
 </section>;
}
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
  {client&&<><WeeklyInviteRehearsal key={room} room={room}/><YellowSessionGroupPreview/><YellowSessionGroupEditor key={room} client={client}/><WaitlistTimingRehearsal key={room+'-waitlist'} client={client}/><MemberSessionsRehearsal key={room} client={client} role="admin"/></>}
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
