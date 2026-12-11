import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Toaster} from 'sonner';
import {Button} from '../src/components/ui/button.jsx';
import KotcSetupPanel from '../src/components/kotc/KotcSetupPanel.jsx';
import KotcPlayerManagement from '../src/components/kotc/KotcPlayerManagement.jsx';
import {ScoreCard} from '../src/components/kotc/KotcV2SessionView.jsx';
import SpondImportModal from '../src/components/spond/SpondImportModal.jsx';
import TournivalCourtGrid from '../src/components/tournival/TournivalCourtGrid.jsx';
import {createRoundRobinCompetition,createRotatingRoundRobinCompetition,estimateRoundRobinBooking,applyRoundRobinCommand,roundRobinCourtState,roundRobinStandings} from '../src/lib/roundRobinCompetition.js';
import {reviewRoundRobinStoredResults} from '../base44/functions/duprIntegration/storedCompetitionMatchReview.ts';
import '../src/index.css';

const list=Array.from({length:16},(_,i)=>({id:'rehearsal-'+(i+1),full_name:'Rehearsal Player '+(i+1)}));
const useShortFixture=new URLSearchParams(location.search).get('small')==='1';
const fixture=useShortFixture?list.slice(0,8):list;
const fakeEventId='practice-spond-event';
const fakeTournament={id:'round-robin-practice',format:'Round Robin',name:'Round Robin practice',start_date:'2026-12-11',kotc_guest_roster:[]};
const facade={invalidateQueries:()=>Promise.resolve()};
const byId=id=>list.find(p=>p.id===id);
const mockIdentities=Object.fromEntries(list.map((p,i)=>[p.id,{verified:i!==fixture.length-1,consent:true,duprId:'MOCK'+(i+1)}]));

function App(){
 const [ids,setIds]=useState([]),[guests,setGuests]=useState([]),[spondOpen,O]=useState(false),[courtCount,C]=useState(useShortFixture?2:3),[courtStart,B]=useState(2),
 [duration,D]=useState(90),[scoreMode,S]=useState('first_to'),[minutes,M]=useState(10),[byTwo,W]=useState(false),
 [entryType,E]=useState('Fixed Partners'),[group,G]=useState(8),[rotationGames,RG]=useState(3),[dupr,U]=useState(false),[method,Method]=useState('SIDEOUT'),[sport,Sport]=useState(null),
 [error,Err]=useState(''),[review,R]=useState(null),[selection,Select]=useState(''),[setupM,SetupM]=useState(15),[warmM,WarmM]=useState(5),[changeM,ChangeM]=useState(2),[waveM,WaveM]=useState(14);
 const tournament={...fakeTournament,player_ids:ids,kotc_guest_roster:guests,partnership_type:entryType};
 const roster=[...ids.map(byId).filter(Boolean),...guests.map(g=>({id:g.guest_id,full_name:g.display_name}))];
 const partners=entryType==='Fixed Partners'?Array.from({length:Math.floor(roster.length/2)},(_,i)=>({player1_id:roster[i*2].id,player2_id:roster[i*2+1].id,pair_name:roster[i*2].full_name+' / '+roster[i*2+1].full_name,seed:i+1})):[];
 const names=Object.fromEntries(roster.map(p=>[p.id,p.full_name]));
 const parseForm=()=>scoreMode==='timed'?('timed_'+Number(minutes)):'first_11_by'+(byTwo?'2':'1');
 const create=()=>{try{Err('');if(entryType==='Fixed Partners'&&roster.length%2)throw Error('Fixed doubles requires a complete partner for every player.');
  const build=entryType==='Rotating Partners'?createRotatingRoundRobinCompetition:createRoundRobinCompetition;
  Sport(build({groupSize:group,games:rotationGames,tournament:{...tournament,player_ids:roster.map(p=>p.id),partner_pairs:partners},players:roster,courtCount,firstCourt:courtStart,matchFormat:parseForm(),duprEnabled:dupr}));
 }catch(e){Err(e.message);}};
 const doIt=(kind,matchId,extra={})=>{
  const next=applyRoundRobinCommand(sport,{kind,matchId,expectedRevision:sport.revision,...extra});
  Err('');Sport(next);return next;
 };
 const run=(...args)=>{try{return doIt(...args);}catch(e){Err(e.message);return null;}};
 const accept=(input)=>{
  if(input.action==='get_groups')return Promise.resolve({data:{groups:[{id:'mock-group',name:'Practice Club',memberCount:fixture.length}]}});
  if(input.action==='get_events')return Promise.resolve({data:{events:[{id:fakeEventId,heading:'Synthetic Round Robin Spond session',startTimestamp:'2026-12-11T19:00:00Z',endTimestamp:'2026-12-11T21:00:00Z',location:'Practice hall'}]}});
  if(input.action==='get_attendees'&&input.eventId===fakeEventId)return Promise.resolve({data:{sourceMembershipTrusted:true,waitingListCount:1,
   attendees:fixture.map(p=>({spondId:'sp-'+p.id,fullName:p.full_name,name:p.full_name,matchedPlayerId:p.id,status:'matched',playerId:p.id})),playerDirectory:fixture}});
  if(input.action==='import_attendees'&&input.eventId===fakeEventId)return Promise.resolve({data:{success:true,created:0,matched:fixture.length,player_ids:fixture.map(p=>p.id)}});
  throw Error('Unsupported request in the offline test provider');
 };
 const withScores=m=>({...m,status:m.status==='Completed'?'completed':'in_progress',ladder_court_rank:m.court-Number(courtStart)+1,
  team_a_participant_ids:m.team1_player_ids,team_b_participant_ids:m.team2_player_ids,team_a_score:m.scores[0]?.team1,team_b_score:m.scores[0]?.team2,winner_side:m.winner_team==='team1'?'A':m.winner_team==='team2'?'B':null});
 const syncImport=data=>{setIds(data.player_ids);O(false);};
 const queue=sport&&roundRobinCourtState(sport);
 const entryCount=entryType==='Fixed Partners'?Math.floor(roster.length/2):roster.length;
 const roundCount=entryType==='Rotating Partners'?Number(rotationGames):entryCount-(entryCount%2===0?1:0);
 const perRound=entryType==='Rotating Partners'?Math.floor(roster.length/4):Math.floor(entryCount/2);
 const waves=perRound&&Number(courtCount)>0?roundCount*Math.ceil(perRound/Number(courtCount)):0;
 const forecast=estimateRoundRobinBooking({booking:duration,setupTakedown:setupM,warmUp:warmM,changeover:changeM,minutesPerWave:scoreMode==='timed'?minutes:waveM,waves});
 return <main className="mx-auto max-w-5xl px-3 py-5 space-y-4">
  <h1 className="text-2xl font-bold">Round Robin private rehearsal</h1>
  <p>Synthetic Spond data and review-only DUPR. Nothing here changes a live record or a rating.</p>
  {error&&<p role="alert">{error}</p>}
  {!sport&&<>
   <section aria-label="Roster" className="rounded border p-3 space-y-2"><h2 className="font-bold">Roster · {roster.length} players</h2>
    <Button onClick={()=>{sessionStorage.setItem('rallyhub_spond_token','offline-roster-fixture');O(true);}}>Import from Spond</Button>
    {spondOpen&&<SpondImportModal open={spondOpen} onOpenChange={O} tournament={tournament} providerInvoke={accept} onImported={syncImport}/>}
    <KotcPlayerManagement tournament={tournament} players={roster} allPlayers={list} queryClient={facade}
      rosterWriter={async patch=>{if(patch.player_ids)setIds(patch.player_ids);if(patch.kotc_guest_roster)setGuests(patch.kotc_guest_roster);}}/>
    <label>Entry type <select value={entryType} onChange={e=>E(e.target.value)}><option>Fixed Partners</option><option>Singles</option><option>Rotating Partners</option></select></label>
    {entryType==='Rotating Partners'&&<div className="space-y-2"><label>Players per group <select value={group} onChange={e=>{G(Number(e.target.value));RG(3);}}><option value="4">4 players</option><option value="8">8 players</option><option value="16">16 players</option></select></label><label>Games per player <input type="number" min="2" max={group===4?3:group===8?7:5} value={rotationGames} onChange={e=>RG(e.target.value)}/></label><p>Every game has a different partner. Standings are individual.</p></div>}
    {partners.length>0&&<details><summary>Review locked pairs</summary>{partners.map(p=><p key={p.player1_id}>{p.pair_name}</p>)}</details>}
   </section>
   <KotcSetupPanel players={roster} courts={courtCount} requiredBench={0} venueCourts={courtCount} setVenueCourts={C} courtStartNumber={courtStart} setCourtStartNumber={B} duration={duration} setDuration={D}
    scoringMode={scoreMode} setScoringMode={v=>{S(v);if(v==='timed')U(false);}} playMinutes={minutes} setPlayMinutes={M} scoreTarget={11} winByTwo={byTwo} setWinByTwo={W}
    testMode={false} sandboxMode={true} countsTowardLeaderboard={false} seedingSource="roster" drawMethod="strict" kotcAggregates={[]} orderedPlayers={roster} benchIds={[]}
    competitionMode="round-robin" minimumPlayers={entryType==='Singles'?2:4} createSession={create}
    extraSessionControls={<section className="mt-4 rounded border p-3 space-y-2"><label><input type="checkbox" checked={dupr} disabled={scoreMode==='timed'} onChange={e=>U(e.target.checked)}/> Review DUPR reporting for this event</label><p>Off by default. This private rehearsal does not submit scores.</p>
     <details><summary>Booking and changeover allowance</summary>
      <label>Nets setup and takedown (minutes) <input aria-label="Nets setup and takedown" type="number" min="0" value={setupM} onChange={e=>SetupM(e.target.value)}/></label>
      <label>Warm-up (minutes) <input aria-label="Warm-up minutes" type="number" min="0" value={warmM} onChange={e=>WarmM(e.target.value)}/></label>
      <label>Changeover (minutes) <input aria-label="Changeover minutes" type="number" min="0" value={changeM} onChange={e=>ChangeM(e.target.value)}/></label>
      {scoreMode!=='timed'&&<label>Expected wave (minutes) <input aria-label="Expected wave minutes" type="number" min="1" value={waveM} onChange={e=>WaveM(e.target.value)}/></label>}
     </details>
     {forecast&&<p role="status">{forecast.total} min estimated including setup · {forecast.overrun?`${forecast.overrun} min beyond booking`:`${forecast.spare} min spare`}. Estimate only.</p>}
     {dupr&&<label>Pickleball scoring type <select value={method} onChange={e=>Method(e.target.value)}><option value="SIDEOUT">Side-out</option><option value="RALLY">Rally</option></select></label>}</section>}/>
  </>}
  {sport&&<>
   <section className="rounded border p-3 space-y-2"><h2 className="font-bold">Court control</h2>
    <p>{queue.completed.length} of {sport.matches.length} matches complete · {queue.waiting.length} waiting</p>
    {!queue.availableCourts.length&&queue.waiting.length>0&&<p role="status">No free court. The next match stays in the queue.</p>}
    {queue.waiting.length>0&&queue.availableCourts.length>0&&<div className="flex flex-wrap gap-2"><label>Waiting match <select value={selection} onChange={e=>Select(e.target.value)}><option value="">Next eligible match</option>{queue.waiting.map(m=><option key={m.id} value={m.id}>{m.team1_names} vs {m.team2_names}</option>)}</select></label>
      {queue.availableCourts.map(c=><Button key={c} onClick={()=>{if(run('allocate',selection||queue.waiting[0].id,{court:c}))Select('');}}>Call match to Court {c}</Button>)}</div>}
   </section>
   <TournivalCourtGrid numCourts={sport.courts.length}>{sport.courts.map(c=>{const m=queue.active.find(x=>x.court===c);
    return !m?<section key={c} className="rounded border p-3">Court {c} available</section>:m.status==='Assigned'?
     <section key={c} className="rounded border p-3 space-y-2"><p>Court {c}: {m.team1_names} vs {m.team2_names}</p><Button onClick={()=>run('start',m.id)}>Start match on Court {c}</Button> <Button variant="outline" onClick={()=>run('defer',m.id)}>Return match to queue</Button></section>:
     <ScoreCard key={m.id} match={withScores(m)} names={names} session={{id:sport.id,court_start_number:Number(courtStart),scoring_mode:scoreMode,score_target:11,win_by_two:byTwo}}
      scoreWriter={async body=>{const next=doIt('score',m.id,{a:body.teamAScore,b:body.teamBScore,serving:body.servingSideAtHorn});return {data:{match:withScores(next.matches.find(x=>x.id===m.id))}};}}/>;
   })}</TournivalCourtGrid>
   {queue.completed.length>0&&<section aria-label="Completed results"><h2 className="font-bold">Completed results</h2>{queue.completed.map(m=><p key={m.id}>{m.team1_names} vs {m.team2_names}: {m.scores[0].team1}–{m.scores[0].team2}</p>)}</section>}
   <section aria-label="Standings"><h2 className="font-bold">Standings</h2>{roundRobinStandings(sport).map(r=><p key={r.id}>{r.rank}. {r.name} · {r.played} played · {r.wins} won</p>)}</section>
   {sport.status!=='Completed'&&<Button onClick={()=>run('finalise')} disabled={queue.completed.length!==sport.matches.length}>Finalise competition</Button>}
   {sport.status==='Completed'&&<section className="rounded border p-3" aria-label="DUPR review"><h2 className="font-bold">DUPR review</h2><p>{sport.duprEnabled?'Review enabled for this event':'DUPR is off for this event'}</p>
     {sport.duprEnabled&&<Button onClick={()=>R(reviewRoundRobinStoredResults(sport,{event:{name:fakeTournament.name,date:'2026-12-11',scoringType:method,clubAuthorised:true},identities:mockIdentities}))}>Preview eligible matches</Button>}
     {review&&<><p>{review.candidates.length} eligible · {review.excluded.length} skipped</p><p>No results sent to DUPR.</p><ul>{review.excluded.map(m=><li key={m.matchId}>{m.matchId}: {m.reason==='verified_dupr_id_missing'?'verified DUPR link missing':m.reason}</li>)}</ul></>}</section>}
  </>}
  <Toaster/>
 </main>;
}
createRoot(document.getElementById('pilot')).render(<App/>);
