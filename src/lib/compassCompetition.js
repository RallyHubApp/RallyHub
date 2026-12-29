// Private candidate: complete classification Compass, with the same court/score command engine as RR.
import {buildEntries,generateSingleElimination} from './drawEngine.js';
import {applyRoundRobinCommand,ROUND_ROBIN_SCORING,estimateRoundRobinBooking,roundRobinCourtState} from './roundRobinCompetition.js';
import {recommendRoundRobinFormats} from './roundRobinFormatPlanner.js';
const sizes=[4,8,16,32], integer=(n,a,b)=>Number.isInteger(n)&&n>=a&&n<=b;
const ids=e=>[e.player1_id,e.player2_id].filter(Boolean);
const names=['East','North','West','South']; // path W-W, W-L, L-W, L-L
const section=path=>path.length===0?'Opening draw':path.length===1?(path==='W'?'East':'West'):path.length===2?names[['WW','WL','LW','LL'].indexOf(path)]:`Places branch ${path}`;
function rankRange(n,path){const width=n/2**path.length;let start=1;for(let i=0;i<path.length;i++)if(path[i]==='L')start+=n/2**(i+1);return [start,start+width-1]}
function entryById(state,id){const e=state.entries.find(x=>x.id===id);if(!e)throw Error('Missing draw entry');return e;}
function fixture(state,round,path,i,a,b,index){const A=entryById(state,a),B=entryById(state,b),[first,last]=rankRange(state.entries.length,path);return {id:`comp-r${round}-${path||'opening'}-${i+1}`,tournament_id:state.id,round,match_number:index,section:section(path),stage:`Compass round ${round} · places ${first}–${last}`,placementRange:[first,last],compassPath:path,entryIds:[a,b],team1_player_ids:ids(A),team2_player_ids:ids(B),team1_names:A.name,team2_names:B.name,status:'Scheduled',scores:[],court:null,revision:0,club_team1:A.club,club_team2:B.club};}
export function createCompassCompetition({tournament,players,courtCount,firstCourt=1,matchFormat='first_11_by1',duprEnabled=false,sandbox=false}){
 if(tournament?.format!=='Compass Draw'||!tournament.id||!Array.isArray(players)||!Array.isArray(tournament.player_ids)||!['Singles','Fixed Partners'].includes(tournament.partnership_type))throw Error('Choose a fixed-pair or singles Compass draw.');
 if(!integer(courtCount,1,20)||!integer(firstCourt,1,20)||firstCourt+courtCount-1>20)throw Error('Choose valid physical courts.');
 if(!ROUND_ROBIN_SCORING.includes(matchFormat)||duprEnabled&&(sandbox||!matchFormat.startsWith('first_')))throw Error('Use individual points scoring for rated events.');
 const entries=buildEntries(tournament,players),fixed=tournament.partnership_type==='Fixed Partners';
 if(!sizes.includes(entries.length))throw Error('Use exactly 4, 8, 16 or 32 complete entries without byes.');
 const roster=new Set(tournament.player_ids),all=new Set(),entryIds=new Set(),master=new Set(players.map(p=>p.id));
 if(roster.size!==tournament.player_ids.length||roster.size!==entries.length*(fixed?2:1)||master.size!==players.length)throw Error('Incomplete or duplicate roster.');
 for(const e of entries){if(ids(e).length!==(fixed?2:1)||entryIds.has(e.id)||ids(e).some(id=>!roster.has(id)||!master.has(id)||all.has(id))||new Set(ids(e)).size!==ids(e).length)throw Error('Each player must belong to exactly one complete entry.');entryIds.add(e.id);ids(e).forEach(id=>all.add(id));}
 if(all.size!==roster.size)throw Error('Incomplete roster.');
 // Existing standard seeded opening draw, no placeholder rounds or byes.
 const byRoster=new Map(entries.map(e=>[JSON.stringify(ids(e)),e.id]));
 const opening=generateSingleElimination(tournament.id,entries);
 if(opening.length!==entries.length/2||opening.some(m=>m.is_bye||!m.team2_player_ids.length))throw Error('Incomplete opening draw.');
 let state={id:tournament.id,format:'Compass Draw',entries,matchFormat,sandbox:sandbox===true,duprEnabled:duprEnabled===true,courts:Array.from({length:courtCount},(_,i)=>firstCourt+i),round:1,totalRounds:Math.log2(entries.length),matches:[],revision:0,status:'Ready',placements:null};
 state.matches=opening.map((m,i)=>fixture(state,1,'',i,byRoster.get(JSON.stringify(m.team1_player_ids)),byRoster.get(JSON.stringify(m.team2_player_ids)),i+1));return state;
}
export function applyCompassCommand(state,command,clock=()=>new Date().toISOString()){
 if(state?.format!=='Compass Draw'||command.expectedRevision!==state.revision)throw Error('The Compass draw changed. Refresh first.');
 if(command.kind==='finalise'){if(!state.placements||state.placements.length!==state.entries.length)throw Error('Every placement match must finish.');return applyRoundRobinCommand(state,command,clock)}
 if(!['allocate','start','score','moveCourt','defer'].includes(command.kind))throw Error('Use the shared court and scoring controls. Reshuffle only before the draw.');
 const m=state.matches.find(m=>m.id===command.matchId);
 if(!m||m.round!==state.round||state.placements)throw Error('Only the current Compass round is editable.');
 let next=applyRoundRobinCommand(state,command,clock);
 const current=next.matches.filter(x=>x.round===state.round);
 if(!current.every(x=>x.status==='Completed'))return next;
 const branches=new Map();
 for(const x of current){if(!['team1','team2'].includes(x.winner_team)||x.entryIds.length!==2)throw Error('A confirmed winner is required.');const idx=x.winner_team==='team1'?0:1;for(const [direction,id] of [['W',x.entryIds[idx]],['L',x.entryIds[1-idx]]]){const branch=x.compassPath+direction;const g=branches.get(branch)||[];g.push(id);branches.set(branch,g);}}
 if(state.round===state.totalRounds){const placements=[...branches].map(([path,x])=>{if(x.length!==1)throw Error('Incomplete final places.');const entry=entryById(next,x[0]);return {rank:rankRange(next.entries.length,path)[0],entryId:entry.id,name:entry.name,playerIds:ids(entry),path}}).sort((a,b)=>a.rank-b.rank);if(placements.length!==next.entries.length||new Set(placements.map(p=>p.rank)).size!==next.entries.length||new Set(placements.map(p=>p.entryId)).size!==next.entries.length)throw Error('Incomplete final places.');return {...next,placements};}
 const round=state.round+1,newMatches=[];let index=next.matches.length+1;
 for(const [path,list] of [...branches].sort((a,b)=>rankRange(next.entries.length,a[0])[0]-rankRange(next.entries.length,b[0])[0])){if(list.length%2)throw Error('Placement branch has an odd number of entries.');for(let i=0;i<list.length;i+=2)newMatches.push(fixture(next,round,path,i/2,list[i],list[i+1],index++));}
 if(newMatches.length!==next.entries.length/2||new Set(newMatches.flatMap(x=>x.entryIds)).size!==next.entries.length)throw Error('Everyone must play in every round.');
 return {...next,round,matches:[...next.matches,...newMatches]};
}
export function compassCourtState(state){const c=roundRobinCourtState(state);return {...c,waiting:c.waiting.filter(m=>m.round===state.round),placements:state.placements};}
export function recommendCompassFormat({playerCount,courtCount,mode='Fixed Partners',booking=90,setupTakedown=15,warmUp=5,changeover=2,minutesPerWave=18,finishBuffer=0,scoring='first_11_by1',duprRated=false}={}){
 const invalid=message=>({status:'unsupported',message,recommended:null});
 if(!integer(playerCount,4,64)||!integer(courtCount,1,20)||!['Fixed Partners','Singles'].includes(mode))return invalid('Compass needs complete fixed pairs or singles; use rotating partners for social play.');
 const entries=mode==='Fixed Partners'?playerCount/2:playerCount;if(!sizes.includes(entries))return invalid('Choose 4, 8, 16 or 32 complete entries. No byes in this format.');
 if(!ROUND_ROBIN_SCORING.includes(scoring)||duprRated&&!scoring.startsWith('first_'))return invalid('For DUPR review, use independent points-scored matches.');
 if(![booking,setupTakedown,warmUp,changeover,minutesPerWave,finishBuffer].every(Number.isFinite)||finishBuffer<0)return invalid('Review booking time.');
 if(scoring.startsWith('timed_')&&Number(scoring.split('_')[1])!==minutesPerWave)return invalid('Match duration must agree with the timed score rule.');
 const rounds=Math.log2(entries),matchesPerRound=entries/2,wavesPerRound=Math.ceil(matchesPerRound/courtCount),waves=rounds*wavesPerRound;
 const timing=estimateRoundRobinBooking({booking,setupTakedown,warmUp,changeover,minutesPerWave,waves});if(!timing)return invalid('Review booking time.');
 const totalMinutes=timing.total+finishBuffer,spareMinutes=booking-totalMinutes,allPlaySimultaneously=courtCount>=matchesPerRound;
 return {status:'ok',recommended:{key:'compass',format:'Compass Draw',mode,entries,rounds,matchesPerRound,guaranteedGames:rounds,totalMatches:rounds*matchesPerRound,wavesPerRound,totalWaves:waves,allPlaySimultaneously,maxSittingOut:Math.max(0,playerCount-courtCount*(mode==='Fixed Partners'?4:2)),totalMinutes,spareMinutes,fit:spareMinutes>=0,engineReady:true,advisories:[...(allPlaySimultaneously?['Every player is on court in every round.']:['Not enough courts for simultaneous play; some players will wait between waves.']),...(scoring.startsWith('first_')?['Points match times are estimates, not guaranteed finish times.']:[]),...(duprRated?['Every settled result must pass the existing DUPR identity, consent and score review.']:[])]}};
}
export function recommendCompetitionFormats(input){const rr=recommendRoundRobinFormats(input),compass=recommendCompassFormat(input),c=compass.recommended;return {roundRobin:rr,compass,recommended:c?.fit&&c.allPlaySimultaneously?c:rr.recommended?{...rr.recommended,format:'Round Robin'}:c?.fit?c:null};}
