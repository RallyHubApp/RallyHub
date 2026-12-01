import React,{useEffect,useState,useRef} from 'react';
import {useParams} from 'react-router-dom';
import {Button} from '@/components/ui/button';
import {base44} from '@/api/base44Client';
import TournamentEtiquette from '@/components/sporting/TournamentEtiquette';
import BrandedPlayerFrame from '@/components/sporting/BrandedPlayerFrame';
import {CalendarDays,Clock3,MapPin,Phone,Info,Trophy} from 'lucide-react';
export default function PublicTournivalPlayer({previewData=null}){
 const {token}=useParams(),[data,setData]=useState(previewData),[error,setError]=useState(''),[loading,setLoading]=useState(!previewData);
 const version=useRef(null),lastRequest=useRef(0),inFlight=useRef(false);
 const [refreshCounter,setRefreshCounter]=useState(0);
 const [activeTab,setActiveTab]=useState('registration');
 useEffect(()=>{
  if(previewData){setData(previewData);setLoading(false);return;}
  let mounted=true,timeout,failures=0;
  if(refreshCounter===0)version.current=null;
  async function load(){
    if(inFlight.current){timeout=setTimeout(load,1000);return;}
    inFlight.current=true;lastRequest.current=Date.now();
    try{
     const response=await base44.functions.invoke('tournivalPlayerPortal',{token,action:'get',clientVersion:version.current});
     const next=response?.data||{};
     if(!mounted)return;
     if(next.error)throw Error(next.error);
     if(!next.unchanged){setData(next);version.current=next.version||null;}failures=0;setError('');setLoading(false);
     timeout=setTimeout(load,(document.hidden?90000:30000)+Math.floor(Math.random()*8000));
    }catch(e){
     if(!mounted)return;
     setError(e?.message||'Cannot retrieve player information');setLoading(false);
     failures++;timeout=setTimeout(load,Math.min(180000,30000*2**Math.min(failures,3))+Math.floor(Math.random()*10000));
    }finally{inFlight.current=false;}
  }
  timeout=setTimeout(load,refreshCounter?0:Math.floor(Math.random()*2500));
  return ()=>{mounted=false;clearTimeout(timeout);};
 },[token,refreshCounter,previewData]);
 const player=data?.player,upcoming=data?.matches?.find(m=>m.status==='playing')||data?.matches?.find(m=>['waiting','scheduled'].includes(m.status));
 const stageIndex=['registration','fixtures','live','knockout','results'].indexOf(data?.stage||'registration');
 const available=['registration','fixtures','live','knockout','results'];
 const effectiveTab=['venue','info'].includes(activeTab)||(available.includes(activeTab)&&available.indexOf(activeTab)<=Math.max(0,stageIndex))?activeTab:'registration';
 const mapLink=data?.event?.mapUrl||'';
 const rawPhone=data?.event?.contactPhone||'';
 const tel=rawPhone.replace(/[^+0-9]/g,'');
 const dateText=data?.event?.date?new Date(data.event.date+'T12:00:00Z').toLocaleDateString('en-IE',{
  weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'UTC'}):'Date to be confirmed';

 const describeTeams=(match)=>{
  if(!match||!player)return null;
  const ownA=(match.teamA||[]).includes(player.id);
  const team=ownA?match.teamA||[]:match.teamB||[];
  const other=ownA?match.teamB||[]:match.teamA||[];
  const labels=ids=>ids.map(id=>data?.displayNames?.[id]||'Participant').join(' & ');
  return {partner:labels(team.filter(id=>id!==player.id)),
    opponents:labels(other),side:ownA?'A':'B'};
 };

 return <BrandedPlayerFrame event={data?.event} stage={data?.stage||'registration'} activeTab={effectiveTab} onTab={setActiveTab}>
  {error&&<p role="alert" className="text-amber-600">Updates delayed. {data?'Last confirmed information shown; follow host instructions.':error}</p>}
  {loading?<p>Loading your tournament…</p>:data&&<>
   <div className="flex flex-wrap justify-between gap-2 rounded-lg border border-blue-500/30 bg-blue-500/10 px-3 py-2">
    <span className="text-xs font-extrabold tracking-wider text-blue-800">PLAYER VIEW · PERSONAL LINK</span>
    <span className="text-xs text-[#314563]">{data.finalised?'Tournament completed':'Read-only tournament updates'}</span>
   </div>
   {effectiveTab==="registration"&&<section className="glass rounded-xl p-5"><h1 className="text-xl font-bold">{data.event.name}</h1>
    <p className="mt-2 flex items-center gap-2 text-sm"><CalendarDays className="h-4 w-4 shrink-0"/> {dateText}</p>
    <p className="mt-1 flex items-center gap-2 text-sm"><Clock3 className="h-4 w-4 shrink-0"/> {data.event.startTime||'Time to be confirmed'}{data.event.endTime?'–'+data.event.endTime:''}</p>
    <p className="mt-2 font-semibold">{player.name}</p>
    <p className="text-sm">Registration: {player.registrationStatus?.replaceAll('_',' ')}</p>
    <p className="text-sm">Payment: {player.paymentStatus?.replaceAll('_',' ')}</p>
    {stageIndex>=2&&<p className="text-sm">Check-in: {player.checkedIn?'Checked in':'Awaiting check-in'}</p>}
   </section>}
   {effectiveTab==="venue"&&<section className="glass rounded-xl p-5 space-y-3">
    <h2 className="flex items-center gap-2 font-bold"><MapPin className="h-4 w-4"/> Venue & Contact</h2>
    <p className="text-sm">{data.event.venue||'Venue to be confirmed by the organiser'}</p>
    {mapLink&&<a href={mapLink} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 py-2 text-sm font-bold text-primary-foreground">Open directions in Google Maps</a>}
    {data.event.venue&&/st\.?\s*joseph|doora\s*barefield/i.test(data.event.venue)&&<img
      src="https://base44.app/api/apps/6a01dc00702b7dd2a2978c28/files/mp/public/6a01dc00702b7dd2a2978c28/3e5dfe5f6_StJosephsGAAParkingEntrance.png"
      alt="Parking and sports hall entrance directions at St Joseph’s Doora Barefield GAA"
      loading="lazy" className="w-full rounded-xl border bg-background object-contain"/>}
    {(data.event.arrivalInfo||/st\.?\s*joseph|doora\s*barefield/i.test(data.event.venue||''))&&<div className="rounded-lg border bg-secondary/30 p-4">
     <h3 className="text-sm font-bold">Parking & arrival information</h3>
     <p className="mt-2 whitespace-pre-line text-sm">{data.event.arrivalInfo||'Use the right-hand lane for the sports hall entrance and follow the parking directions shown above.'}</p>
    </div>}
   </section>}
   {effectiveTab==="venue"&&<section className="rounded-2xl border bg-card p-5 space-y-3"><h2 className="font-black">Need help?</h2><p>Organised by {data.event.organiser?.name||'the tournament organiser'}.</p><p className="text-sm text-muted-foreground">If you have a question, are having difficulty finding the venue, or are running late, contact the event organiser.</p>{tel&&<div className="flex flex-wrap gap-2"><a className="rounded-md border px-4 py-3 font-bold" href={'tel:'+tel}>Call {rawPhone}</a><a className="rounded-md bg-primary text-primary-foreground px-4 py-3 font-bold" href={'https://wa.me/'+tel.replace(/\D/g,'').replace(/^00/,'').replace(/^0/,'353')} target="_blank" rel="noreferrer">WhatsApp</a></div>}</section>}
   {effectiveTab==="info"&&<><section className="rounded-2xl border bg-card p-5 space-y-3"><h1 className="text-xl font-black">Event Briefing & Rules</h1><h2 className="font-bold">When & Where</h2><p>{dateText} · {data.event.startTime}–{data.event.endTime}</p><p>{data.event.venue}</p><h2 className="font-bold">Tournament Format</h2><p>Qualification matches with rotating partners, followed by knockout stages as configured by the organiser. Consult the published fixtures and event briefing for scoring, qualification and tie-break rules.</p><h2 className="font-bold">During the Event</h2><ul className="list-disc pl-5 space-y-2"><li>Be ready when your court is called</li><li>Keep to the published schedule</li><li>Change over promptly at the end of each round</li><li>Report scores to the host / desk</li><li>Tell the host immediately if you cannot continue</li></ul></section><TournamentEtiquette/></>}
   {effectiveTab==="registration"&&<section className="glass rounded-xl p-5 space-y-2">
    <h2 className="flex items-center gap-2 font-bold"><Info className="h-4 w-4"/> Event information & contact</h2>
    <p className="text-sm">Organised by {data.event.organiser?.name||'the tournament organiser'}.</p>
    {rawPhone&&<a href={'tel:'+tel} className="inline-flex min-h-11 items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold"><Phone className="h-4 w-4"/>Call event organiser: {rawPhone}</a>}
    <p className="text-xs text-muted-foreground">{stageIndex===0?'Your tournament details will appear here when the organiser publishes the next stage. Keep this link for updates.':'Updates will appear here as the event progresses.'}</p>
   </section>}
   {data.stage==='live'&&<section data-testid="live-match-card" className="glass rounded-xl p-5 space-y-2">
    {upcoming?.status==='playing'&&upcoming.court>0&&!error?<><h2 className="font-bold text-xl text-green-700" role="status">Proceed to Court {upcoming.court}</h2>
    <p className="text-sm">Round {upcoming.round} · Match confirmed</p>
    <p className="font-semibold">Your team: {player.name} (You) &amp; {describeTeams(upcoming)?.partner}</p>
    <p className="font-semibold">Opponents: {describeTeams(upcoming)?.opponents}</p></>:<><h2 role="status" className="font-bold">Waiting for your next match</h2><p className="text-sm">Remain near the courts. Follow the host's confirmed allocation.</p></>}
   </section>}
   {stageIndex>=1&&effectiveTab==="fixtures"&&<section className="glass rounded-xl p-5">
    <h2 className="font-semibold">Your qualification matches</h2>
    {data.matches?.length?data.matches.map(m=><div key={m.id} className="border-t border-border py-2 text-sm">
      Round {m.round} · Court {m.court||'TBC'} · {m.result?`${m.result.scoreA}–${m.result.scoreB}`:m.status||'scheduled'}
      {describeTeams(m)&&<p className="text-xs text-muted-foreground">Partner: {describeTeams(m).partner} · Opponents: {describeTeams(m).opponents}</p>}
    </div>):<p className="text-xs">Fixtures will appear after the draw is published.</p>}
   </section>}
   {stageIndex>=3&&effectiveTab==="knockout"&&<section className="glass rounded-xl p-5">
    <h2 className="font-semibold">Knockout and final</h2>
    {data.knockout?.length?data.knockout.map(m=><p key={m.id} className="text-xs">
      {m.stage}: {m.result?`${m.result.scoreA}–${m.result.scoreB}`:'Awaiting match'}
    </p>):<p className="text-xs">Qualifying places and knockout progress will appear here when confirmed.</p>}
   </section>}
   {stageIndex>=4&&effectiveTab==="results"&&<section className="glass rounded-xl p-5 space-y-3">
    <div className="text-center"><Trophy className="mx-auto h-8 w-8 text-amber-500"/><h2 className="font-extrabold text-lg mt-2">My Final Tournament Results</h2>
     <p className="text-xs text-muted-foreground">Your completed qualification and knockout matches</p></div>
    {(data.matches||[]).filter(m=>m.result).map(m=><div key={m.id} className="border-t pt-3 text-sm flex justify-between gap-3"><span>Round {m.round} · Court {m.court||'TBC'}</span><strong className="tabular-nums">{m.result.scoreA}–{m.result.scoreB}</strong></div>)}
    {(data.knockout||[]).map(m=><div key={m.id} className="border-t pt-3 text-sm flex justify-between gap-3"><span>{m.stage}</span><strong>{m.result?m.result.scoreA+'–'+m.result.scoreB:'Awaiting result'}</strong></div>)}
    {!data.matches?.some(m=>m.result)&&!data.knockout?.some(m=>m.result)&&<p className="text-sm text-muted-foreground">No final results published for your matches.</p>}
   </section>}
   <p className="text-xs text-[#314563]">Personal link — do not share. Updates are read-only and do not affect scores.</p>
   {!previewData&&<Button variant="outline" onClick={()=>{if(!inFlight.current&&Date.now()-lastRequest.current>=10000)setRefreshCounter(x=>x+1)}}>Refresh my information</Button>}
  </>}
 </BrandedPlayerFrame>;
}
