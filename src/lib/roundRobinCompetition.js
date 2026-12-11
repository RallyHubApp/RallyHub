import {buildEntries,generateRoundRobin} from './drawEngine.js';
import {buildTournivalResult,validateTournivalScore} from './tournivalEngine.js';

export const ROUND_ROBIN_SCORING=['first_11_by1','first_11_by2','timed_10','timed_15'];
const keys=ids=>JSON.stringify([...ids].sort());
const shortText=x=>String(x??'').trim();
export function createRoundRobinCompetition({tournament,players,courtCount,firstCourt=1,matchFormat='first_11_by1',duprEnabled=false,sandbox=false}){
 const limit=Number(courtCount),start=Number(firstCourt);
 if(tournament?.format!=='Round Robin'||!tournament?.id)throw Error('Choose a Round Robin event.');
 if(!Number.isInteger(limit)||!Number.isInteger(start)||limit<1||start<1||start+limit-1>20)throw Error('Use one to twenty physical courts.');
 if(!ROUND_ROBIN_SCORING.includes(matchFormat))throw Error('Select a supported score rule.');
 const fixed=tournament.partnership_type==='Fixed Partners';
 if(!fixed&&tournament.partnership_type!=='Singles')throw Error('Use singles or fixed doubles pairs for Round Robin.');
 const entries=buildEntries(tournament,players);
 const expected=fixed?(tournament.partner_pairs||[]).length:(tournament.player_ids||[]).length;
 if(entries.length<2||entries.length!==expected||entries.length>24)throw Error('Use 2 to 24 complete singles entries or fixed doubles pairs.');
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
 const matches=generateRoundRobin(tournament.id,entries).map(m=>({...m,id:'rr-'+m.match_number,court:null,revision:0}));
 return {id:tournament.id,format:'Round Robin',entries,matchFormat,sandbox:sandbox===true,duprEnabled:duprEnabled===true,
  courts:Array.from({length:limit},(_,i)=>start+i),matches,revision:0,status:'Ready'};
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
 if(kind==='finalise'){
  if(!matches.length||matches.some(m=>m.status!=='Completed'))throw Error('Confirm every match before finalising.');
  return {...state,status:'Completed',revision:state.revision+1};
 }
 if(!old)throw Error('Match does not exist in this event.');
 if(kind==='allocate'){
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
  old.finishMethod=score.method||'normal';old.status='Completed';old.completedAt=clock();
 }else throw Error('Unsupported Round Robin action.');
 old.revision++;
 return {...state,status:'In Progress',revision:state.revision+1,matches};
}
export function roundRobinStandings(state){
 const rows=new Map(state.entries.map(p=>[keys([p.player1_id,p.player2_id].filter(Boolean)),{id:p.id,name:p.name,played:0,wins:0,losses:0,pointsFor:0,pointsAgainst:0}]));
 for(const m of state.matches.filter(m=>m.status==='Completed'&&m.scores.length)){
  const a=rows.get(keys(m.team1_player_ids)),b=rows.get(keys(m.team2_player_ids)),s=m.scores[0];
  if(!a||!b)continue;
  a.played++;b.played++;a.pointsFor+=s.team1;a.pointsAgainst+=s.team2;b.pointsFor+=s.team2;b.pointsAgainst+=s.team1;
  if(m.winner_team==='team1'){a.wins++;b.losses++;}else if(m.winner_team==='team2'){b.wins++;a.losses++;}
 }
 // Win count preserves the legacy table. Equal records remain tied until a
 // competition-level tiebreak rule is agreed, not silently decided by a name.
 const sorted=[...rows.values()].sort((a,b)=>b.wins-a.wins||shortText(a.name).localeCompare(shortText(b.name),'en-IE'));
 return sorted.map((r,i)=>({...r,rank:i&&r.wins===sorted[i-1].wins?sorted[i].rank=sorted[i-1].rank:(sorted[i].rank=i+1)}));
}
