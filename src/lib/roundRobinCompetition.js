import {validateRoundRobinPlayoff,generateRoundRobinSemis,advanceRoundRobinPlayoffs} from './roundRobinKnockout.js';
import {buildEntries,generateRoundRobin} from './drawEngine.js';
import {buildTournivalResult,validateTournivalScore,generateQualificationFixtures} from './tournivalEngine.js';
import {estimateAvailableRounds} from './kotcV2Phases.js';

export const ROUND_ROBIN_SCORING=['first_11_by1','first_11_by2','timed_10','timed_15'];
const keys=ids=>JSON.stringify([...ids].sort());
const shortText=x=>String(x??'').trim();
export function createRoundRobinCompetition({tournament,players,courtCount,firstCourt=1,matchFormat='first_11_by1',duprEnabled=false,sandbox=false,poolCount=1,playoffMode='none'}){
 const limit=Number(courtCount),start=Number(firstCourt);
 if(tournament?.format!=='Round Robin'||!tournament?.id)throw Error('Choose a Round Robin event.');
 if(!Number.isInteger(limit)||!Number.isInteger(start)||limit<1||start<1||start+limit-1>20)throw Error('Use one to twenty physical courts.');
 if(!ROUND_ROBIN_SCORING.includes(matchFormat))throw Error('Select a supported score rule.');
 const fixed=tournament.partnership_type==='Fixed Partners';
 if(!fixed&&tournament.partnership_type!=='Singles')throw Error('Use singles or fixed doubles pairs for Round Robin.');
 const entries=buildEntries(tournament,players);
 const expected=fixed?(tournament.partner_pairs||[]).length:(tournament.player_ids||[]).length;
 const count=Number(poolCount);
 if(!Number.isInteger(count)||count<1||count>Math.floor(entries.length/2)||entries.length<2||entries.length!==expected||
    entries.length>64||Math.ceil(entries.length/count)>24)throw Error('Use complete entries: 2 to 24 per pool, up to 64 entries in total.');

 const roster=new Map(players.map(p=>[p.id,p]));
 const used=new Set();
 const uniqueEntries=new Set();
 for(const entry of entries){
  const ids=[entry.player1_id,entry.player2_id].filter(Boolean);
  if(ids.length!==(fixed?2:1)||ids.some(id=>!roster.has(id)||used.has(id))||new Set(ids).size!==ids.length||uniqueEntries.has(entry.id))
    throw Error('Each player must belong to exactly one complete entry.');
  ids.forEach(id=>used.add(id));uniqueEntries.add(entry.id);
 }
 if(duprEnabled&&(!matchFormat.startsWith('first_')||sandbox))throw Error('DUPR reporting is only available for eligible official point-scored events.');
 // Preserve the original single pool draw exactly. For multiple pools, the
 // host's ordered entries are distributed in a snake so the groups are balanced.
 const ordered=entries.map((e,i)=>({e,i})).sort((a,b)=>(a.e.seed??999)-(b.e.seed??999)||a.i-b.i).map(x=>x.e);
 const pools=Array.from({length:count},()=>[]);
 ordered.forEach((entry,i)=>{const slot=i%count;const group=Math.floor(i/count)%2?count-1-slot:slot;pools[group].push(entry);});
 validateRoundRobinPlayoff(entries,pools,playoffMode);
 const matches=count===1?generateRoundRobin(tournament.id,entries).map(m=>({...m,id:'rr-'+m.match_number,court:null,revision:0})):
  pools.flatMap((pool,i)=>generateRoundRobin(tournament.id,pool).map(m=>({...m,id:'rr-p'+(i+1)+'-'+m.match_number,group:i+1,section:'Pool '+(i+1),court:null,revision:0})))
    .sort((a,b)=>a.round-b.round||a.group-b.group||a.match_number-b.match_number).map((m,i)=>({...m,match_number:i+1}));

 return {id:tournament.id,format:'Round Robin',entries,matchFormat,sandbox:sandbox===true,duprEnabled:duprEnabled===true,
  courts:Array.from({length:limit},(_,i)=>start+i),matches,revision:0,status:'Ready',...(count>1?{poolCount:count,poolEntries:pools.map(p=>p.map(e=>e.id))}:{}),...(playoffMode!=='none'?{playoff:{type:playoffMode,phase:'qualification'}}:{})};
}
// Rotating partners is an individual competition. Use the existing Tournival draw generator.
export function createRotatingRoundRobinCompetition({tournament,players,courtCount,firstCourt=1,matchFormat='first_11_by1',duprEnabled=false,sandbox=false,groupSize=8,games=3}){
 if(tournament?.partnership_type!=='Rotating Partners')throw Error('Select rotating partners.');
 const size=Number(groupSize),n=Number(games),ids=tournament.player_ids||[];
 if(![4,8,16].includes(size)||!Number.isInteger(n)||n<2||n>(size===16?5:size-1)||![4,8,16].includes(ids.length)||ids.length%size)
  throw Error('Use full groups of four or eight, or up to five rounds across 16.');
 const base=createRoundRobinCompetition({tournament:{...tournament,partnership_type:'Singles'},players,courtCount,firstCourt,matchFormat,duprEnabled,sandbox});
 const groups=[],names=new Map(players.map(p=>[p.id,p.full_name]));
 for(let i=0;i<ids.length;i+=size){
  const group=ids.slice(i,i+size),draw=generateQualificationFixtures(group,size/4,n);
  const partnerSets=new Map(group.map(id=>[id,new Set()]));
  const matches=draw.flatMap(w=>w.courts.map(m=>{
   for(const [a,b] of [m.teamA,m.teamB]){partnerSets.get(a)?.add(b);partnerSets.get(b)?.add(a);}
   return {id:'rr-g'+(groups.length+1)+'-r'+w.roundNumber+'-c'+m.courtNumber,tournament_id:tournament.id,round:w.roundNumber,group:groups.length+1,
    team1_player_ids:m.teamA,team2_player_ids:m.teamB,team1_names:m.teamA.map(id=>names.get(id)).join(' / '),team2_names:m.teamB.map(id=>names.get(id)).join(' / '),
    status:'Scheduled',scores:[],court:null,revision:0,section:'Rotating Round Robin'};
  }));
  if([...partnerSets.values()].some(p=>p.size!==n))throw Error('Could not guarantee different partners each round.');
  groups.push(matches);
 }
 const flat=groups.flat().sort((a,b)=>a.round-b.round||a.group-b.group);
 return {...base,mode:'rotating',groupSize:size,games:n,matches:flat.map((m,i)=>({...m,match_number:i+1}))};
}
export function estimateRoundRobinBooking({booking=90,setupTakedown=15,warmUp=5,changeover=2,minutesPerWave=14,waves}){
 const [bookingM,setup,warm,change,play,n]=[booking,setupTakedown,warmUp,changeover,minutesPerWave,waves].map(Number);
 if(![bookingM,setup,warm,change,play,n].every(Number.isFinite)||bookingM<=0||Math.min(setup,warm,change)<0||play<=0||!Number.isInteger(n)||n<1)return null;
 const availableMinutes=Math.max(0,bookingM-setup-warm);
 const {estimatedRounds}=estimateAvailableRounds({plannedDurationMinutes:availableMinutes+change,playMinutes:play,changeoverMinutes:change});
 const total=Math.ceil(setup+warm+play*n+change*(n-1)),spare=bookingM-total;
 return {availableMinutes,estimatedWaves:estimatedRounds,waves:n,total,spare,overrun:Math.max(0,-spare)};
}
export function roundRobinCourtState(state){
 const active=state.matches.filter(m=>m.status==='Assigned'||m.status==='In Progress');
 const waiting=state.matches.filter(m=>m.status==='Scheduled');
 const occupied=new Set(active.map(m=>m.court));
 return {availableCourts:state.courts.filter(c=>!occupied.has(c)),active,waiting,completed:state.matches.filter(m=>m.status==='Completed')};
}
export function applyRoundRobinCommand(state,command,clock=()=>new Date().toISOString()){
 const matches=state.matches.map(m=>({...m})),old=matches.find(m=>m.id===command.matchId),kind=command.kind;
 if(Number(command.expectedRevision)!==state.revision)throw Error('The event changed. Refresh first.');
 if(state.status==='Completed')throw Error('The event is already finalised.');
 if(kind==='generatePlayoffs'){
  const next=generateRoundRobinSemis(state,command,clock);
  return {...next,status:'In Progress',revision:state.revision+1};
 }
 if(kind==='finalise'){
  if(state.playoff&&state.playoff.phase!=='complete')throw Error('Complete the knockout stages before finalising.');
  if(!matches.length||matches.some(m=>m.status!=='Completed'))throw Error('Confirm every match before finalising.');
  return {...state,status:'Completed',revision:state.revision+1};
 }
 if(kind==='swapPlayers'){
  const [a,b]=command.playerIds||[];
  const byPlayer=new Map(state.entries.map(entry=>[entry.player1_id,entry]));
  const onCourt=id=>matches.some(m=>m.status==='Assigned'&&[...m.team1_player_ids,...m.team2_player_ids].includes(id));
  if(!a||!b||a===b)throw Error('Choose two different players.');
  if(state.entries.some(entry=>entry.player2_id))throw Error('Fixed partners stay together. Move their whole court instead.');
  if(!byPlayer.has(a)||!byPlayer.has(b)||!onCourt(a)||!onCourt(b))throw Error('Choose players on assigned courts.');
  if(matches.some(m=>['In Progress','Completed'].includes(m.status)&&[...m.team1_player_ids,...m.team2_player_ids].some(id=>id===a||id===b)))
   throw Error('A player who has already started a match cannot swap draw positions.');
  if(state.mode==='rotating'||state.poolCount>1){
   const groupFor=id=>matches.find(m=>[...m.team1_player_ids,...m.team2_player_ids].includes(id))?.group;
   if(groupFor(a)!==groupFor(b))throw Error('Players in different pools or rotating groups cannot swap.');
  }
  const swap=id=>id===a?b:id===b?a:id;
  for(const match of matches){
   if(![...match.team1_player_ids,...match.team2_player_ids].some(id=>id===a||id===b))continue;
   for(const side of ['team1','team2']){
    match[side+'_player_ids']=match[side+'_player_ids'].map(swap);
    match[side+'_names']=match[side+'_player_ids'].map(id=>byPlayer.get(id).name).join(' / ');
   }
   match.revision++;
  }
  return {...state,matches,status:'In Progress',revision:state.revision+1};
 }
 if(!old)throw Error('Match does not exist in this event.');
 if(kind==='moveCourt'){
  if(old.status!=='Assigned')throw Error('Only an unstarted match can move courts.');
  const court=Number(command.court);
  if(!state.courts.includes(court)||court===old.court)throw Error('Choose another physical court.');
  const target=matches.find(m=>m.court===court&&['Assigned','In Progress'].includes(m.status));
  if(target?.status==='In Progress')throw Error('That court has a match in progress.');
  if(target){target.court=old.court;target.revision++;}
  old.court=court;
 }else if(kind==='allocate'){
  if(!['Scheduled','Assigned'].includes(old.status))throw Error('A started or completed match cannot be moved.');
  const court=Number(command.court);
  if(!state.courts.includes(court)||matches.some(m=>m.id!==old.id&&m.court===court&&['Assigned','In Progress'].includes(m.status)))
   throw Error('Choose a free physical court.');
  const startingPlayers=new Set([...old.team1_player_ids,...old.team2_player_ids]);
  const unavailable=new Set(command.unavailablePlayerIds||[]);
  if([...startingPlayers].some(id=>unavailable.has(id))||matches.some(m=>m.id!==old.id&&['Assigned','In Progress'].includes(m.status)&&
      [...m.team1_player_ids,...m.team2_player_ids].some(id=>startingPlayers.has(id))))throw Error('All match players must be available.');
  old.status='Assigned';old.court=court;
 }else if(kind==='defer'){
  if(old.status!=='Assigned')throw Error('Only an unstarted match can go back into the queue.');
  old.court=null;old.status='Scheduled';
 }else if(kind==='start'){
  if(old.status!=='Assigned')throw Error('Allocate a court first.');
  old.status='In Progress';old.startedAt=clock();
 }else if(kind==='score'){
  if(old.status!=='In Progress')throw Error('Start the match before recording a score.');
  const check=validateTournivalScore(command.a,command.b,state.matchFormat,command.serving);
  if(!check.valid)throw Error(check.error);
  const score=buildTournivalResult(command.a,command.b,state.matchFormat,command.serving);
  old.scores=[{team1:score.scoreA,team2:score.scoreB}];old.winner_team=score.winner==='A'?'team1':'team2';
  old.finishMethod=score.method||'normal';if(score.servingSideAtHorn)old.servingSideAtHorn=score.servingSideAtHorn;old.status='Completed';old.completedAt=clock();
 }else throw Error('Unsupported Round Robin action.');
 old.revision++;
 return advanceRoundRobinPlayoffs({...state,status:'In Progress',revision:state.revision+1,matches});
}
export function roundRobinStandings(state){
 const rows=new Map(state.entries.map(p=>[keys([p.player1_id,p.player2_id].filter(Boolean)),{id:p.id,name:p.name,played:0,wins:0,losses:0,pointsFor:0,pointsAgainst:0}]));
 for(const m of state.matches.filter(m=>m.status==='Completed'&&m.scores.length&&!m.stage)){
  const s=m.scores[0], side=ids=>state.mode==='rotating'?ids.map(id=>rows.get(keys([id]))):[rows.get(keys(ids))];
  const a=side(m.team1_player_ids),b=side(m.team2_player_ids);
  if([...a,...b].some(r=>!r))continue;
  for(const [group,scored,conceded,winner] of [[a,s.team1,s.team2,'team1'],[b,s.team2,s.team1,'team2']]){
   for(const r of group){r.played++;r.pointsFor+=scored;r.pointsAgainst+=conceded;if(m.winner_team===winner)r.wins++;else r.losses++;}
  }
 }
 // Win count preserves the legacy table. Equal records remain tied until a
 // competition-level tiebreak rule is agreed, not silently decided by a name.
 const sortRank=list=>{
  const sorted=list.sort((a,b)=>b.wins-a.wins||shortText(a.name).localeCompare(shortText(b.name),'en-IE'));
  let rank=0;
  return sorted.map((r,i)=>{if(!i||r.wins!==sorted[i-1].wins)rank=i+1;return {...r,rank};});
 };
 if(state.poolCount>1&&state.poolEntries){
  const indexed=new Map([...rows.values()].map(r=>[r.id,r]));
  return state.poolEntries.flatMap((p,i)=>sortRank(p.map(id=>({...indexed.get(id),pool:i+1}))));
 }
 return sortRank([...rows.values()]);

}
