import {PrizeNotice} from '@/components/tournival/PrizeDrum';
import {personDisplayName,displayNameMap} from '@/lib/personDisplayName.mjs';
import {LivePrizeScreen} from '@/components/tournival/PrizeDrum';
import PlayerSport from '@/components/tournival/PlayerSport';
import {withConfirmedPlayerPodium} from '@/lib/tournivalPlayerPodium';
import React,{useEffect,useState,useRef} from 'react';
import {useParams} from 'react-router-dom';
import {Button} from '@/components/ui/button';
import {base44} from '@/api/base44Client';
import TournamentEtiquette from '@/components/sporting/TournamentEtiquette';
import BrandedPlayerFrame from '@/components/sporting/BrandedPlayerFrame';
import {CalendarDays,Clock3,MapPin,Phone,Info,Trophy} from 'lucide-react';
export default function PlayerAccess(props){
 const {token}=useParams();
 return /^event_[a-f0-9]{24}$/.test(token||'')?<MyTournival key={token} token={token}/>:<PublicTournivalPlayer {...props}/>;
}
function MyTournival({token}){
 const [roster,setRoster]=useState(null),[error,setError]=useState(''),[selected,setSelected]=useState(()=>sessionStorage.getItem('my-tournival:'+token)||'');
 useEffect(()=>{let active=true;base44.functions.invoke('tournivalPlayerPortal',{token,action:'shared_roster'}).then(r=>{if(!active)return;if(r.data?.error)throw Error(r.data.error);setRoster(r.data);}).catch(e=>{if(active)setError(e.message)});return()=>{active=false}},[token]);
 const valid=roster?.players?.some(p=>p.id===selected);
 return <>{valid?<><div className="p-2 text-center"><Button variant="outline" onClick={()=>{sessionStorage.removeItem('my-tournival:'+token);setSelected('')}}>Change player</Button></div><PublicTournivalPlayer key={selected} sharedPlayerId={selected}/></>:<main className="max-w-md mx-auto p-6 space-y-4"><h1 className="text-2xl font-bold">My Tournival</h1><p>{roster?.name||'Select your name to access live tournament information.'}</p>{error&&<p role="alert">{error}</p>}{roster&&<select aria-label="Select your name" className="w-full border rounded-lg p-3" value="" onChange={e=>{sessionStorage.setItem('my-tournival:'+token,e.target.value);setSelected(e.target.value)}}><option value="">Select your name</option>{[...roster.players].sort((a,b)=>a.name.localeCompare(b.name)).map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>}</main>}</>;
}
function PublicTournivalPlayer({previewData=null,previewRegistrationId=null,sharedPlayerId=null}){
 const {token}=useParams(),[data,setData]=useState(()=>withConfirmedPlayerPodium(previewData)),[error,setError]=useState(''),[loading,setLoading]=useState(!previewData);
 const version=useRef(null),lastRequest=useRef(0),inFlight=useRef(false),recentPresentation=useRef(0),lastPlayerStage=useRef(null);
 const [refreshCounter,setRefreshCounter]=useState(0);
 const [activeTab,setActiveTab]=useState('registration');
 const lastStage=useRef(null);
 useEffect(()=>{const stage=data?.stage;if(stage&&stage!==lastStage.current){lastStage.current=stage;setActiveTab(stage);}},[data?.stage]);
 useEffect(()=>{
  if(previewData&&!previewRegistrationId){setData(withConfirmedPlayerPodium(previewData));setLoading(false);return;}
  let mounted=true,timeout,failures=0;
  if(refreshCounter===0)version.current=null;
  async function load(){
    if(inFlight.current){timeout=setTimeout(load,1000);return;}
    inFlight.current=true;lastRequest.current=Date.now();
    try{
     const response=await base44.functions.invoke('tournivalPlayerPortal',previewRegistrationId?{action:'organiser_preview',tournamentId:previewData.event.id,registrationId:previewRegistrationId,clientVersion:version.current}:{token,action:'get',playerId:sharedPlayerId,clientVersion:version.current});
     const next=response?.data||{};
     if(!mounted)return;
     if(next.error)throw Error(next.error);
     if(!next.unchanged){setData(withConfirmedPlayerPodium(next));version.current=next.version||null;}failures=0;setError('');setLoading(false);
     const latest=next.unchanged?null:next;
     const finalTimes=(latest?.bracket||[]).filter(m=>['Final','3rd'].includes(m.stage)).map(m=>new Date(m.finishedAt||0).getTime());
     const lastPrize=(latest?.spotPrizeWinners||[]).at(-1);
     if(latest){
      lastPlayerStage.current=latest.stage;
      const previousPresentation=Math.max(0,...finalTimes.filter(Number.isFinite),new Date(lastPrize?.at||0).getTime());
      recentPresentation.current=latest.spotPrizeLive?Date.now()+60000:previousPresentation+180000;
     }
     const visibleDelay=recentPresentation.current>Date.now()?12000:lastPlayerStage.current==='results'?60000:15000;
     timeout=setTimeout(load,(document.hidden?120000:visibleDelay)+Math.floor(Math.random()*2600));
    }catch(e){
     if(!mounted)return;
     setError(/429|rate.limit/i.test(e?.message||'')?'Connection busy — retrying automatically':e?.message||'Cannot retrieve player information');setLoading(false);
     failures++;timeout=setTimeout(load,Math.min(180000,30000*2**Math.min(failures,3))+Math.floor(Math.random()*10000));
    }finally{inFlight.current=false;}
  }
  timeout=setTimeout(load,refreshCounter?0:Math.floor(Math.random()*2500));
  return ()=>{mounted=false;clearTimeout(timeout);};
 },[token,refreshCounter,previewData,previewRegistrationId]);
 const prizeLive=!!data?.spotPrizeLive,prize=data?.spotPrizeWinners?.at(-1);
 const prizeKey=prize?String(prize.revealAt||prize.at||'')+':'+prize.playerId:null;
 const previousPrize=useRef({live:false,key:null});
 useEffect(()=>{
  const prev=previousPrize.current;
  if(data?.finalised&&prizeLive&&(!prev.live||prizeKey!==prev.key))setActiveTab('prizes');
  else if(!prizeLive&&prev.live)setActiveTab(current=>current==='prizes'?(data?.finalised?'results':data?.stage||'registration'):current);
  previousPrize.current={live:prizeLive,key:prizeKey};
 },[prizeLive,prizeKey,data?.finalised,data?.stage]);
 const player=data?.player,upcoming=data?.matches?.find(m=>m.status==='playing')||data?.matches?.find(m=>['waiting','scheduled'].includes(m.status));
 const stageIndex=['registration','fixtures','live','knockout','results'].indexOf(data?.stage||'registration');
 const available=['registration','fixtures','live','knockout','results'];
 const hasResults=stageIndex>=2&&!!data?.allMatches?.some(m=>m.result);
 const hasPrizes=prizeLive;
 const effectiveTab=(activeTab==='prizes'&&hasPrizes)||['venue','info'].includes(activeTab)||(activeTab==='results'&&hasResults)||(available.includes(activeTab)&&available.indexOf(activeTab)<=Math.max(0,stageIndex))?activeTab:'registration';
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

 return <BrandedPlayerFrame event={data?.event} stage={data?.stage||'registration'} hasResults={hasResults} hasPrizes={hasPrizes} activeTab={effectiveTab} onTab={setActiveTab}>
  {error&&<p role="alert" className="text-amber-600">Updates delayed. {data?'Last confirmed information shown; follow host instructions.':error}</p>}
  {loading?<p>Loading your tournament…</p>:data&&<>
   <div className="flex flex-wrap justify-between gap-1 px-1 py-1">
    <span className="text-xs font-extrabold tracking-wider text-blue-800">{sharedPlayerId?'MY TOURNIVAL':'PERSONAL LINK'}</span>
    <span className="text-xs text-[#314563]">{data.finalised?'Tournament completed':'Read-only tournament updates'}</span>
   </div>
   {prizeLive&&!data.finalised&&effectiveTab!=='prizes'&&<PrizeNotice draw={{live:true,winners:data.spotPrizeWinners,prizeNumber:data.spotPrizeNumber,candidateIds:data.spotPrizeCandidateIds}} playerMap={displayNameMap(data.displayNames)} onOpen={()=>setActiveTab('prizes')}/>}
   {effectiveTab==="prizes"&&<LivePrizeScreen live={prizeLive} winners={data.spotPrizeWinners} prizeNumber={data.spotPrizeNumber} candidateIds={data.spotPrizeCandidateIds} names={displayNameMap(data.displayNames)} playerId={player?.id}/>}
   {effectiveTab==="registration"&&<section className="glass rounded-xl p-5"><h1 className="text-xl font-bold">{data.event.name}</h1>
    <p className="mt-2 flex items-center gap-2 text-sm"><CalendarDays className="h-4 w-4 shrink-0"/> {dateText}</p>
    <p className="mt-1 flex items-center gap-2 text-sm"><Clock3 className="h-4 w-4 shrink-0"/> {data.event.startTime||'Time to be confirmed'}{data.event.endTime?'–'+data.event.endTime:''}</p>
    <p className="mt-2 font-semibold">{personDisplayName(player.name)}</p>
    {!sharedPlayerId&&<><p className="text-sm">Registration: {player.registrationStatus?.replaceAll('_',' ')}</p>
    <p className="text-sm">Payment: {player.paymentStatus?.replaceAll('_',' ')}</p>
    {stageIndex>=2&&<p className="text-sm">Check-in: {player.checkedIn?'Checked in':'Awaiting check-in'}</p>}</>}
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
   {effectiveTab==="info"&&<><section className="rounded-2xl border bg-card p-5 space-y-3"><h1 className="text-xl font-black">Event Briefing & Rules</h1><h2 className="font-bold">When & Where</h2><p>{dateText} · {data.event.startTime}–{data.event.endTime}</p><p>{data.event.venue}</p><h2 className="font-bold">Tournament Format</h2><p>Qualification matches with rotating partners, followed by knockout stages as configured by the organiser. Record both scores, including losing points. Courts are allocated dynamically. Follow the published scoring format.</p><h2 className="font-bold">Qualification & Knockout</h2><p>Qualification rankings are determined by points, then point difference, then points for. Exact ties are resolved by original seed order. The final and bronze play-off determine medals.</p><h2 className="font-bold">Connection loss</h2><p>Record scores on paper and reconnect using your personal link.</p><h2 className="font-bold">During the Event</h2><ul className="list-disc pl-5 space-y-2"><li>Be ready when your court is called</li><li>Keep to the published schedule</li><li>Change over promptly at the end of each round</li><li>Report scores to the host / desk</li><li>Tell the host immediately if you cannot continue</li></ul></section><TournamentEtiquette/></>}
   {effectiveTab==="registration"&&<section className="glass rounded-xl p-5 space-y-2">
    <h2 className="flex items-center gap-2 font-bold"><Info className="h-4 w-4"/> Event information & contact</h2>
    <p className="text-sm">Organised by {data.event.organiser?.name||'the tournament organiser'}.</p>
    {rawPhone&&<a href={'tel:'+tel} className="inline-flex min-h-11 items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold"><Phone className="h-4 w-4"/>Call event organiser: {rawPhone}</a>}
    <p className="text-xs text-muted-foreground">{stageIndex===0?'Your tournament details will appear here when the organiser publishes the next stage. Keep this link for updates.':'Updates will appear here as the event progresses.'}</p>
   </section>}
   {['fixtures','live','knockout','results'].includes(effectiveTab)&&<PlayerSport data={data} tab={effectiveTab} error={error}/>}
   <p className="text-xs text-[#314563]">{sharedPlayerId?'My Tournival — sporting information only.':'Personal link — do not share.'} Updates are read-only and do not affect scores.</p>
   {(!previewData||previewRegistrationId)&&<Button variant="outline" onClick={()=>{if(!inFlight.current&&Date.now()-lastRequest.current>=10000)setRefreshCounter(x=>x+1)}}>Refresh my information</Button>}
  </>}
 </BrandedPlayerFrame>;
}
