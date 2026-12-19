import React,{useEffect,useMemo,useState} from 'react';
import {QueryClient,QueryClientProvider,useQuery} from '@tanstack/react-query';
import NativeSessionBookingPanel from './NativeSessionBookingPanel';
import {subscribeYellowNative,yellowNativeRequest} from '@/lib/ccc/yellowNativeBookingBrowser.mjs';
import {Button} from '@/components/ui/button';
import MemberSessionsRehearsal from './MemberSessionsRehearsal';
import YellowSessionGroupPreview from './YellowSessionGroupPreview';
import YellowSessionGroupEditor from './YellowSessionGroupEditor';
import {scanYellowWeeklyInvites,startYellowBooking,yellowBookingClient,yellowBookingPlayers} from '@/lib/ccc/yellowBookingBrowserStore.mjs';

const adminPath='/app/club-command-centre';
const playerPath='/app/play';
const practiceSessions={mon7:'St Joseph’s · Monday 7pm',mon830:'St Joseph’s · Monday 8:30pm',
 wed7:'Ennistymon · Wednesday 7pm',wed8:'Ennistymon · Wednesday 8pm',thu7:'St Joseph’s · Thursday 7pm',
 thu830:'St Joseph’s · Thursday 8:30pm',corofin:'Corofin · Wednesday',shannon:'Shannon · Tuesday'};
function PracticeConfirmations({request,subscribe,host}){
 const [report,setReport]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 const query=useQuery({queryKey:['yellow-practice-confirmations',host],retry:false,queryFn:async()=>{
  const result=await request({action:'practice_confirmations'});
  if(!result.success)throw Error('Practice confirmations not available.');
  return result.rows;
 }});
 const {refetch}=query;
 useEffect(()=>subscribe(()=>{void refetch({cancelRefetch:false});}),[subscribe,refetch]);
 async function simulate(){
  setBusy(true);setError(false);
  try{
   const result=await request({action:'practice_simulate_confirmations'});
   if(!result.success)throw Error('Could not simulate.');
   setReport(result.counts);
  }catch{setError(true);}
  finally{await refetch();setBusy(false);}
 }
 const title=host?'Comms Centre practice confirmations':'My practice confirmations';
 return <section aria-label={title} className="space-y-3 rounded-xl border border-sky-300 bg-sky-50 p-4 text-sky-950">
  <h2 className="text-lg font-bold">{title}</h2>
  <p className="text-sm">{host?'Queued practice confirmations are not delivered until you run the simulation. No emails or messages are sent.':'Only simulated confirmations addressed to this dummy player are shown.'}</p>
  {host&&<Button type="button" className="min-h-11" variant="outline" disabled={busy} onClick={simulate}>Simulate confirmation delivery</Button>}
  {report&&<p role="status">{report.delivered} simulated · {report.suppressed} no longer due</p>}
  {(error||query.isError)&&<p role="alert">Could not verify the practice confirmations.</p>}
  {query.isSuccess&&!query.data.length&&<p className="text-sm">No practice confirmations yet.</p>}
  {!!query.data?.length&&<ul className="grid gap-2 lg:grid-cols-2">{query.data.map((n,i)=><li className="min-w-0 rounded-lg border border-sky-200 bg-white p-3" key={n.sessionId+':'+i}>
   <p className="font-semibold">{n.heading}</p><p>{n.title}</p>
   {n.to&&<p className="text-sm">To: {n.to}</p>}
   {n.payment&&<p className="text-sm">Practice receipt · {n.payment.amount}</p>}
   <p className="text-sm">{{simulated_delivery:'Simulated delivery',queued:'Queued',suppressed:'No longer due'}[n.status]}</p>
  </li>)}</ul>}
 </section>;
}
function NativePractice({room,player,Calendar}){
 const [cache]=useState(()=>new QueryClient());
 const [session,setSession]=useState('mon7');
 const account=player?.id??'practice_admin';
 const request=useMemo(()=>yellowNativeRequest(room,account),[room,account]);
 const subscribe=useMemo(()=>cb=>subscribeYellowNative(room,cb),[room]);
 const hostTools=useMemo(()=>{
  const run=async(body,key)=>{
   const response=await request(body);
   if(!response.success)throw Error(response.error||'Could not verify the practice change.');
   return response[key];
  };
  return {subscribe,groups:()=>run({action:'practice_groups'},'model'),
   changeGroup:command=>run({action:'practice_change_group',command},'model'),
   scanInvites:()=>run({action:'practice_run_invitations'},'counts'),
   advanceWaitlistClock:()=>run({action:'practice_advance_clock'},'counts')};
 },[request,subscribe]);
 const links=player?[['roster','My Club calendar'],['confirmations','Confirmations']]:
  [['roster','Session roster'],['groups','Session groups'],['waitlist','Waiting list test'],['weekly','Weekly invites'],['confirmations','Confirmations']];
 return <QueryClientProvider client={cache}>
  <p className="rounded-lg border border-sky-300 bg-sky-50 px-3 py-2 text-sm text-sky-950">Integrated practice · Dummy players only. Payments and messages are simulated.</p>
  <nav aria-label="Practice workspace" className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
   {links.map(([id,label])=><a key={id} href={'#practice-'+id}
    className="flex min-h-11 items-center justify-center rounded-lg border border-sky-300 bg-sky-50 px-3 py-2 text-center text-sm font-semibold text-sky-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-700">{label}</a>)}
  </nav>
  <div id="practice-roster" className="scroll-mt-4 space-y-3">
   {!player&&<label className="block text-sm font-semibold">Practice session
    <select className="mt-1 block min-h-11 w-full rounded-lg border bg-background px-3 sm:w-auto" value={session} onChange={e=>setSession(e.target.value)}>
     {Object.entries(practiceSessions).map(([id,title])=><option key={id} value={id}>{title}</option>)}
    </select></label>}
   {player&&Calendar?<Calendar previewData={{items:[],club:{name:'RallyHub Yellow'}}} practiceBooking={{
    tenantId:'yellow-fixture',clubId:'clare-fixture',viewerId:room+':'+account,request,subscribe,practice:true,
   }}/>:<NativeSessionBookingPanel role={player?'member':'host'} tenantId="yellow-fixture" clubId="clare-fixture"
    viewerId={room+':'+account} activityId={player?undefined:session} request={request} subscribe={subscribe} practice/>}
  </div>
  {!player&&<>
   <div id="practice-groups" className="scroll-mt-4"><YellowSessionGroupEditor client={hostTools}/></div>
   <div id="practice-weekly" className="scroll-mt-4"><IntegratedInvitePractice client={hostTools}/></div>
   <div id="practice-waitlist" className="scroll-mt-4"><WaitlistTimingRehearsal client={hostTools}/></div>
  </>}
  <div id="practice-confirmations" className="scroll-mt-4">
   <PracticeConfirmations request={request} subscribe={subscribe} host={!player}/>
  </div>
 </QueryClientProvider>;
}
function IntegratedInvitePractice({client}){
 const [report,setReport]=useState(null), [busy,setBusy]=useState(false),[error,setError]=useState(false);
 async function scan(){
  setBusy(true);setError(false);
  try{setReport(await client.scanInvites());}
  catch{setError(true);}
  finally{setBusy(false);}
 }
 return <section aria-label="Integrated weekly invitations" className="space-y-3 rounded-xl border border-sky-300 bg-sky-50 p-4 text-sky-950">
  <h2 className="text-lg font-bold">Weekly invitations</h2>
  <p className="text-sm">Shannon is the scheduled example. Add a dummy member to its group, then run the scan to open the invitation in My Sessions. Nothing is sent.</p>
  <Button type="button" className="min-h-11" variant="outline" disabled={busy} onClick={scan}>Run integrated invite scan</Button>
  {report&&<p role="status">{report.invitations} new invitations · {report.reminders} reminders prepared</p>}
  {error&&<p role="alert">Could not verify the practice scan.</p>}
 </section>;
}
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
 const [native,setNative]=useState(()=>new URLSearchParams(location.search).has('integrated'));
 const client=useMemo(()=>room?yellowBookingClient(room,'admin'):null,[room]);
 function start(){
  try{
   const next=startYellowBooking();
   history.replaceState(null,'',baseAdmin+'?booking-rehearsal='+encodeURIComponent(next)+(native?'&integrated=1':''));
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
      href={basePlayer+'?booking-rehearsal='+encodeURIComponent(room)+'&player='+encodeURIComponent(p.id)+(native?'&integrated=1':'')}>Open {p.name.toLowerCase()}</a>)}
   </div>
   {room&&<Button variant="outline" type="button" onClick={()=>{const params=new URLSearchParams(location.search);
    if(native)params.delete('integrated');else params.set('integrated','1');history.replaceState(null,'',baseAdmin+'?'+params);setNative(!native);
   }}>{native?'Return to earlier practice controls':'Open integrated host and player practice'}</Button>}
   {error&&<p role="alert">{error}</p>}
  </section>
  {client&&native&&<NativePractice key={room} room={room}/>}
  {client&&!native&&<><WeeklyInviteRehearsal key={room} room={room}/><YellowSessionGroupPreview/><YellowSessionGroupEditor key={room} client={client}/><WaitlistTimingRehearsal key={room+'-waitlist'} client={client}/><MemberSessionsRehearsal key={room} client={client} role="admin"/></>}
 </main>;
}
export function YellowMemberBookingPlayer({room,personId,Calendar}) {
 const player=yellowBookingPlayers.find(p=>p.id===personId);
 const client=useMemo(()=>player?yellowBookingClient(room,'member',personId):null,[room,personId,player]);
 return <main className="mx-auto max-w-6xl space-y-4 p-4">
  <h1 className="text-2xl font-bold">My Sessions · Yellow rehearsal</h1>
  {player?<><p className="text-sm font-semibold">Viewing as {player.name.toLowerCase()}</p>{new URLSearchParams(location.search).has('integrated')?<NativePractice key={room+personId} room={room} player={player} Calendar={Calendar}/>:<MemberSessionsRehearsal client={client} role="member"/>}</>
   :<p role="alert">Open a dummy player link from the Yellow admin screen.</p>}
 </main>;
}
