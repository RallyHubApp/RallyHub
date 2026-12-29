import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {Toaster} from 'sonner';
import {Button} from '../src/components/ui/button.jsx';
import KotcSetupPanel from '../src/components/kotc/KotcSetupPanel.jsx';
import KotcPlayerManagement from '../src/components/kotc/KotcPlayerManagement.jsx';
import {KotcCourtLayoutEditor,ScoreCard} from '../src/components/kotc/KotcV2SessionView.jsx';
import SpondImportModal from '../src/components/spond/SpondImportModal.jsx';
import TournivalCourtGrid from '../src/components/tournival/TournivalCourtGrid.jsx';
import {createRoundRobinCompetition,createRotatingRoundRobinCompetition,estimateRoundRobinBooking,applyRoundRobinCommand,roundRobinCourtState,roundRobinStandings} from '../src/lib/roundRobinCompetition.js';
import {roundRobinQualifierReview,roundRobinPodium} from '../src/lib/roundRobinKnockout.js';
import {recommendRoundRobinFormats} from '../src/lib/roundRobinFormatPlanner.js';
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
 [poolCount,PoolCount]=useState(1),[planPlayoffs,PlanPlayoffs]=useState(false),[duration,D]=useState(90),[scoreMode,S]=useState('first_to'),[minutes,M]=useState(10),[byTwo,W]=useState(false),
 [entryType,E]=useState('Fixed Partners'),[group,G]=useState(8),[rotationGames,RG]=useState(3),[dupr,U]=useState(false),[method,Method]=useState('SIDEOUT'),[sport,Sport]=useState(null),
 [tieOrders,SetTieOrders]=useState({}),[tieReason,SetTieReason]=useState(''),[editorSelection,EditSelect]=useState(null),[error,Err]=useState(''),[review,R]=useState(null),[selection,Select]=useState(''),[setupM,SetupM]=useState(15),[warmM,WarmM]=useState(5),[changeM,ChangeM]=useState(2),[waveM,WaveM]=useState(14);
 const tournament={...fakeTournament,player_ids:ids,kotc_guest_roster:guests,partnership_type:entryType};
 const roster=[...ids.map(byId).filter(Boolean),...guests.map(g=>({id:g.guest_id,full_name:g.display_name}))];
 const partners=entryType==='Fixed Partners'?Array.from({length:Math.floor(roster.length/2)},(_,i)=>({player1_id:roster[i*2].id,player2_id:roster[i*2+1].id,pair_name:roster[i*2].full_name+' / '+roster[i*2+1].full_name,seed:i+1})):[];
 const names=Object.fromEntries(roster.map(p=>[p.id,p.full_name]));
 const parseForm=()=>scoreMode==='timed'?('timed_'+Number(minutes)):'first_11_by'+(byTwo?'2':'1');
 const create=()=>{try{Err('');if(entryType==='Fixed Partners'&&roster.length%2)throw Error('Fixed doubles requires a complete partner for every player.');
  const build=entryType==='Rotating Partners'?createRotatingRoundRobinCompetition:createRoundRobinCompetition;
  if(planPlayoffs&&entryType==='Rotating Partners')throw Error('Rotating-person playoffs require a separate reviewed pairing policy.');
  Sport(build({playoffMode:planPlayoffs?'semis_gold_bronze':'none',poolCount:entryType==='Rotating Partners'?1:poolCount,groupSize:group,games:rotationGames,tournament:{...tournament,player_ids:roster.map(p=>p.id),partner_pairs:partners},players:roster,courtCount,firstCourt:courtStart,matchFormat:parseForm(),duprEnabled:dupr}));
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
 let qualifierReview=null;
 if(sport?.playoff?.phase==='qualification'&&queue.completed.length===sport.matches.length){try{qualifierReview=roundRobinQualifierReview(sport);}catch{}}
 const draftOrder=p=>tieOrders[p.pool]||p.rows.map(r=>r.id);
 const changeTie=(p,i,id)=>{const a=[...draftOrder(p)],j=a.indexOf(id);if(j<0)return;[a[i],a[j]]=[a[j],a[i]];SetTieOrders({...tieOrders,[p.pool]:a});};
 const podium=sport?roundRobinPodium(sport):null;
 const assigned=(queue?.active||[]).filter(m=>m.status==='Assigned');
 const editCourts=sport?.courts.filter(c=>!queue.active.some(m=>m.court===c&&m.status==='In Progress'))||[];
 const editorSlots=assigned.flatMap(m=>['A','B'].flatMap((side,i)=>m['team'+(i+1)+'_player_ids'].map((id,j)=>({
  id:m.id+'-'+side+j,participant_id:id,ladder_court_rank:m.court-Number(courtStart)+1,team_side:side,slot_number:j+1
 }))));
 const editorDraft=Object.fromEntries(editorSlots.map(x=>[x.id,x.participant_id]));
 const clickEditor=id=>{
  if(!editorSelection){EditSelect({type:'court',id});return;}
  if(editorSelection.id!==id)run('swapPlayers',null,{playerIds:[editorDraft[editorSelection.id],editorDraft[id]]});
  EditSelect(null);
 };
 const moveEditorCourt=(a,b)=>{
  if(a===b)return;
  const from=assigned.find(m=>m.court===editCourts[a]),to=assigned.find(m=>m.court===editCourts[b]);
  if(from)run('moveCourt',from.id,{court:editCourts[b]});
  else if(to)run('moveCourt',to.id,{court:editCourts[a]});
  EditSelect(null);
 };
 const entryCount=entryType==='Fixed Partners'?Math.floor(roster.length/2):roster.length;
 const roundCount=entryType==='Rotating Partners'?Number(rotationGames):entryCount-(entryCount%2===0?1:0);
 const perRound=entryType==='Rotating Partners'?Math.floor(roster.length/4):Math.floor(entryCount/2);
 const waves=perRound&&Number(courtCount)>0?roundCount*Math.ceil(perRound/Number(courtCount)):0;
 const params={playerCount:roster.length,courtCount,booking:duration,setupTakedown:setupM,warmUp:warmM,changeover:changeM,minutesPerWave:scoreMode==='timed'?minutes:waveM,mode:entryType,playoffs:planPlayoffs,scoring:parseForm(),duprRated:dupr};
 const plans=recommendRoundRobinFormats(params);
 const current=recommendRoundRobinFormats({...params,playoffs:false}).options.find(o=>entryType==='Rotating Partners'?(o.groupSize===group&&o.games===Number(rotationGames)):o.poolCount===Number(poolCount));
 const forecast=estimateRoundRobinBooking({booking:duration,setupTakedown:setupM,warmUp:warmM,changeover:changeM,minutesPerWave:scoreMode==='timed'?minutes:waveM,waves:current?.qualificationWaves??waves});
 const usePlan=plan=>{if(!plan.engineReady)return;if(entryType==='Rotating Partners'){G(plan.groupSize);RG(plan.games);}else PoolCount(plan.poolCount);};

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
    <label>Entry type <select value={entryType} onChange={e=>{E(e.target.value);PoolCount(1);PlanPlayoffs(false);}}><option>Fixed Partners</option><option>Singles</option><option>Rotating Partners</option></select></label>
    {entryType==='Rotating Partners'&&<div className="space-y-2"><label>Players per group <select value={group} onChange={e=>{G(Number(e.target.value));RG(3);}}><option value="4">4 players</option><option value="8">8 players</option><option value="16">16 players</option></select></label><label>Games per player <input type="number" min="2" max={group===4?3:group===8?7:5} value={rotationGames} onChange={e=>RG(e.target.value)}/></label><p>Every game has a different partner. Standings are individual.</p></div>}
    {entryType!=='Rotating Partners'&&entryCount>=2&&<label className="block">Number of pools <select value={poolCount} onChange={e=>PoolCount(Number(e.target.value))}>{Array.from({length:Math.floor(entryCount/2)},(_,i)=><option key={i+1} value={i+1}>{i+1}</option>)}</select></label>}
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
     <section aria-label="Format recommendations" className="rounded border bg-slate-50 p-3 space-y-3">
      <h3 className="font-bold">Recommended Round Robin setup</h3>
      <label className="flex items-center gap-2"><input type="checkbox" checked={planPlayoffs} onChange={e=>PlanPlayoffs(e.target.checked)}/> Include semi-finals, gold and bronze</label>
      <p className="text-sm">Based on your roster, courts, time and changeover allowance. Points scoring time is an estimate, not a guarantee.</p>
      {plans.recommended?<div className="space-y-2"><p className="font-semibold">{plans.recommended.poolCount} {plans.recommended.poolCount===1?'pool':'pools'} of {(new Set(plans.recommended.poolSizes).size===1?plans.recommended.poolSizes[0]:plans.recommended.poolSizes.join(' / '))} {entryType==='Fixed Partners'?'pairs':'players'}</p><p>{plans.recommended.minGames===plans.recommended.maxGames?plans.recommended.minGames:plans.recommended.minGames+'–'+plans.recommended.maxGames} qualifying games per entry · {plans.recommended.totalMatches} matches · {plans.recommended.totalWaves} waves</p><p>{plans.recommended.totalMinutes} minutes total · {plans.recommended.spareMinutes} minutes spare</p>
      {plans.recommended.advisories.map(s=><p key={s} className="text-sm">{s}</p>)}
      <Button type="button" disabled={!plans.recommended.engineReady} onClick={()=>usePlan(plans.recommended)}>Use recommended competition setup</Button>
      <details><summary>Other options</summary>{plans.options.filter(p=>p.key!==plans.recommended.key).slice(0,8).map(p=><div key={p.key} className="border-t py-2"><p>{p.poolSizes.join(' / ')} · {p.minGames} guaranteed · {p.totalMinutes} min · {p.fit?p.spareMinutes+' min spare':-p.spareMinutes+' min over'}</p>{p.engineReady&&<Button type="button" variant="outline" onClick={()=>usePlan(p)}>Use {p.poolCount} pools, {p.minGames} games</Button>}</div>)}</details></div>:<p>{plans.message||'No complete format fits this booking with the current allowances. Adjust the setup; do not silently cut matches.'}</p>}
     </section>
     {forecast&&<p role="status">{forecast.total} min estimated including setup · {forecast.overrun?`${forecast.overrun} min beyond booking`:`${forecast.spare} min spare`}. Estimate only.</p>}
     {dupr&&<label>Pickleball scoring type <select value={method} onChange={e=>Method(e.target.value)}><option value="SIDEOUT">Side-out</option><option value="RALLY">Rally</option></select></label>}</section>}/>
  </>}
  {sport&&<>
   <section className="rounded border p-3 space-y-2"><h2 className="font-bold">Court control</h2>
    <p>{queue.completed.length} of {sport.matches.length} matches complete · {queue.waiting.length} waiting</p>
    {!queue.availableCourts.length&&queue.waiting.length>0&&<p role="status">No free court. The next match stays in the queue.</p>}
    {queue.waiting.length>0&&queue.availableCourts.length>0&&<div className="flex flex-wrap gap-2"><label>Waiting match <select value={selection} onChange={e=>Select(e.target.value)}><option value="">Next eligible match</option>{queue.waiting.map(m=><option key={m.id} value={m.id}>{m.stage?m.stage+' · ':m.group?'Pool '+m.group+' · ':''}{m.team1_names} vs {m.team2_names}</option>)}</select></label>
      {queue.availableCourts.map(c=><Button key={c} onClick={()=>{if(run('allocate',selection||queue.waiting[0].id,{court:c}))Select('');}}>Call match to Court {c}</Button>)}</div>}
   </section>
   {assigned.length>0&&<KotcCourtLayoutEditor session={{court_start_number:Number(courtStart)}} editorId="round-robin"
    ordered={editorSlots} draft={editorDraft} selected={editorSelection} bench={[]} names={names}
    courts={editCourts.map(c=>c-Number(courtStart)+1)} moveWholeCourt={moveEditorCourt} clickCourt={clickEditor}
    lockFor={()=>false} allowPairLocks={false} showTopCourtCrown={false}
    courtEditorHint="Move unstarted matches by their court handles. In singles and rotating doubles, tap two eligible players to swap their unplayed draw positions. Fixed doubles partners stay together."/>}
   <TournivalCourtGrid numCourts={sport.courts.length}>{sport.courts.map(c=>{const m=queue.active.find(x=>x.court===c);
    return !m?<section key={c} className="rounded border p-3">Court {c} available</section>:m.status==='Assigned'?
     <section key={c} className="rounded border p-3 space-y-2"><p>Court {c}: {m.stage?m.stage+' · ':m.group?'Pool '+m.group+' · ':''}{m.team1_names} vs {m.team2_names}</p><Button onClick={()=>run('start',m.id)}>Start match on Court {c}</Button> <Button variant="outline" onClick={()=>run('defer',m.id)}>Return match to queue</Button></section>:
     <ScoreCard key={m.id} match={withScores(m)} names={names} session={{id:sport.id,court_start_number:Number(courtStart),scoring_mode:scoreMode,score_target:11,win_by_two:byTwo}}
      scoreWriter={async body=>{const next=doIt('score',m.id,{a:body.teamAScore,b:body.teamBScore,serving:body.servingSideAtHorn});return {data:{match:withScores(next.matches.find(x=>x.id===m.id))}};}}/>;
   })}</TournivalCourtGrid>
   {queue.completed.length>0&&<section aria-label="Completed results"><h2 className="font-bold">Completed results</h2>{queue.completed.map(m=><p key={m.id}>{m.stage?m.stage+' · ':m.group?'Pool '+m.group+' · ':''}{m.team1_names} vs {m.team2_names}: {m.scores[0].team1}–{m.scores[0].team2}</p>)}</section>}
   <section aria-label="Standings"><h2 className="font-bold">Standings</h2>{roundRobinStandings(sport).map(r=><p key={r.id}>{r.pool?'Pool '+r.pool+' · ':''}{r.rank}. {r.name} · {r.played} played · {r.wins} won</p>)}</section>
   {qualifierReview&&<section aria-label="Review knockout draw" className="rounded border p-3 space-y-3"><h2 className="font-bold">Review qualification and semi-finals</h2><p>Wins, head-to-head among tied entries, then point difference and points scored. Exact ties need a recorded host decision before play.</p>{qualifierReview.map(p=><div key={p.pool}><h3 className="font-semibold">Pool {p.pool} · top {p.qualifiers} qualify</h3>{p.rows.map((r,i)=><div key={r.id} className="py-1">{p.requiresReview&&p.rows.some((other,j)=>j!==i&&other.rankKey===r.rankKey)?<label>Position {i+1} <select aria-label={'Pool '+p.pool+' position '+(i+1)} value={draftOrder(p)[i]} onChange={e=>changeTie(p,i,e.target.value)}>{p.rows.filter(other=>other.rankKey===r.rankKey).map(other=><option key={other.id} value={other.id}>{other.name}</option>)}</select></label>:<p>{i+1}. {r.name} · {r.wins} wins</p>}</div>)}</div>)}{qualifierReview.some(p=>p.requiresReview)&&<label className="block">Reason for tied order <input className="border rounded p-2 w-full" value={tieReason} maxLength={300} onChange={e=>SetTieReason(e.target.value)}/></label>}<Button onClick={()=>run('generatePlayoffs',null,{qualifierOrderByPool:Object.fromEntries(qualifierReview.map(p=>[p.pool,draftOrder(p)])),tieReason})}>Confirm and generate semi-finals</Button></section>}
   {sport.playoff?.phase==='semis'&&<p role="status">Semi-finals: both confirmed results are needed before gold and bronze are generated.</p>}
   {sport.playoff?.phase==='placement'&&<p role="status">Gold and bronze finals are ready.</p>}
   {podium&&<section aria-label="Podium" className="rounded border p-3"><h2 className="font-bold">Podium</h2>{podium.map(r=><p key={r.id}>{r.place===1?'Gold':r.place===2?'Silver':r.place===3?'Bronze':'Fourth'} · {r.name}</p>)}</section>}
   {sport.status!=='Completed'&&<Button onClick={()=>run('finalise')} disabled={queue.completed.length!==sport.matches.length||!!sport.playoff&&sport.playoff.phase!=='complete'}>Finalise competition</Button>}
   {sport.status==='Completed'&&<section className="rounded border p-3" aria-label="DUPR review"><h2 className="font-bold">DUPR review</h2><p>{sport.duprEnabled?'Review enabled for this event':'DUPR is off for this event'}</p>
     {sport.duprEnabled&&<Button onClick={()=>R(reviewRoundRobinStoredResults(sport,{event:{name:fakeTournament.name,date:'2026-12-11',scoringType:method,clubAuthorised:true},identities:mockIdentities}))}>Preview eligible matches</Button>}
     {review&&<><p>{review.candidates.length} eligible · {review.excluded.length} skipped</p><p>No results sent to DUPR.</p><ul>{review.excluded.map(m=><li key={m.matchId}>{m.matchId}: {m.reason==='verified_dupr_id_missing'?'verified DUPR link missing':m.reason}</li>)}</ul></>}</section>}
  </>}
  <Toaster/>
 </main>;
}
createRoot(document.getElementById('pilot')).render(<App/>);
