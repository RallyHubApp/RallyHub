import {courtPairKey} from './tournivalQualificationCourtEditor.js';
import {tournivalUnavailableIds} from './tournivalRecovery.js';
import {verifyCourtIntegrity} from './tournivalScheduler.js';

export {QUALIFICATION_COURT_EDIT_REASON} from '../../base44/shared/tournivalQualificationCourtPermission.js';
const players=m=>[...m.teamA,...m.teamB];
const lockedMatch=m=>!m||m.actualMatchStartedAt!=null||!!m.result||m.status!=='playing';
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

export function qualificationLiveBoard(state){
 const matches=(state.matches||[]).filter(m=>m.status==='playing').sort((a,b)=>a.court-b.court);
 const locks=Object.fromEntries((state.rounds||[]).map(r=>[r.roundNumber,r.hostLockedPairs||[]]));
 const unavailable=tournivalUnavailableIds(state);
 const eligible=(state.playerIds||[]).filter(id=>!unavailable.includes(id));
 const signature=JSON.stringify([matches.map(m=>[m.id,m.revision,m.court,m.round,m.actualMatchStartedAt,!!m.result,m.teamA,m.teamB]),locks,eligible,state.currentRound,!!state.knockoutState]);
 return {matches,locks,eligible,signature};
}

export function qualificationLiveSlots(board){
 return board.matches.flatMap(m=>['A','B'].flatMap(side=>m['team'+side].map((id,index)=>({
  id:m.id+':'+side+':'+index,participant_id:id,ladder_court_rank:m.court,
  matchId:m.id,team_side:side,slot_number:index+1
 }))));
}
const matchAt=(board,slot)=>board.matches.find(m=>m.id===slot?.matchId);
const lockFor=(board,m,team)=>!!m&&team?.length===2&&(board.locks[m.round]||[]).includes(courtPairKey(team));
export function qualificationLiveLockedTeam(board,team){
 const m=board.matches.find(m=>[m.teamA,m.teamB].some(ids=>courtPairKey(ids)===courtPairKey(team)));
 return lockFor(board,m,team);
}
const writeTeams=(board,changes)=>({...board,matches:board.matches.map(m=>{
 const matching=changes.filter(({slot})=>slot.matchId===m.id);
 if(!matching.length)return m;
 const n={...m,teamA:[...m.teamA],teamB:[...m.teamB]};
 for(const {slot,id} of matching)n['team'+slot.team_side][slot.slot_number-1]=id;
 return n;
})});

export function swapLiveQualificationPlayers(board,first,second){
 if(first===second)return board;
 const slots=qualificationLiveSlots(board),a=slots.find(x=>x.id===first),b=slots.find(x=>x.id===second);
 const ma=matchAt(board,a),mb=matchAt(board,b);
 if(lockedMatch(ma)||lockedMatch(mb))throw Error('Choose two players whose matches have not started.');
 if(ma.round!==mb.round)throw Error('Choose players from the same qualification round. To change court assignments across rounds, move the whole match.');
 const team=(slot)=>slots.filter(s=>s.matchId===slot.matchId&&s.team_side===slot.team_side);
 const ta=team(a),tb=team(b);
 if(lockFor(board,ma,ta.map(s=>s.participant_id))||lockFor(board,mb,tb.map(s=>s.participant_id))){
  if(a.matchId===b.matchId&&a.team_side===b.team_side)return board;
  return writeTeams(board,[...ta.map((slot,i)=>({slot,id:tb[i].participant_id})),...tb.map((slot,i)=>({slot,id:ta[i].participant_id}))]);
 }
 return writeTeams(board,[{slot:a,id:b.participant_id},{slot:b,id:a.participant_id}]);
}

export function swapLiveQualificationBench(board,slotId,benchId){
 const slot=qualificationLiveSlots(board).find(x=>x.id===slotId),m=matchAt(board,slot);
 if(lockedMatch(m)||!board.eligible.includes(benchId)||board.matches.some(x=>players(x).includes(benchId)))throw Error('Choose an eligible bench player and a match that has not started.');
 if(lockFor(board,m,m['team'+slot.team_side]))throw Error('Unlock the pair before swapping a player with the bench.');
 return writeTeams(board,[{slot,id:benchId}]);
}

export function toggleLiveQualificationPair(board,ids){
 if(ids.length!==2)return board;
 const key=courtPairKey(ids);
 const m=board.matches.find(m=>[m.teamA,m.teamB].some(team=>courtPairKey(team)===key));
 if(lockedMatch(m))throw Error('Only unstarted pairs can be changed.');
 const entry=board.locks[m.round]||[];
 return {...board,locks:{...board.locks,[m.round]:entry.includes(key)?entry.filter(k=>k!==key):[...entry,key]}};
}

export function moveLiveQualificationCourt(board,courtCount,sourceIndex,targetIndex){
 if(sourceIndex===targetIndex)return board;
 if(!Number.isInteger(sourceIndex)||!Number.isInteger(targetIndex)||Math.min(sourceIndex,targetIndex)<0||Math.max(sourceIndex,targetIndex)>=courtCount)throw Error('Choose a court in this session.');
 const ordered=Array.from({length:courtCount},(_,i)=>board.matches.find(m=>m.court===i+1)||null);
 if(lockedMatch(ordered[sourceIndex]))throw Error('Only unstarted matches can be moved.');
 const span=ordered.slice(Math.min(sourceIndex,targetIndex),Math.max(sourceIndex,targetIndex)+1);
 if(span.some(m=>m&&lockedMatch(m)))throw Error('A match in that move has already started.');
 const [source]=ordered.splice(sourceIndex,1);ordered.splice(targetIndex,0,source);
 return {...board,matches:ordered.flatMap((m,index)=>m?[{...m,court:index+1}]:[])};
}

export function applyLiveQualificationCourts(state,draft){
 if(!state.actualStartedAt||state.knockoutState||state.status==='Completed')throw Error('Qualification edits are closed.');
 const previous=qualificationLiveBoard(state);
 if(previous.signature!==draft.signature)throw Error('The court layout changed. Review the current courts before saving.');
 if(previous.matches.length!==draft.matches.length||new Set(draft.matches.map(m=>m.id)).size!==draft.matches.length)throw Error('Court edits cannot add or remove a fixture.');
 if(Object.keys(draft.locks).some(r=>!(r in previous.locks)))throw Error('Unknown qualification round.');
 const changedTeams=new Map(),updated=new Map();
 for(const prev of previous.matches){
  const next=draft.matches.find(m=>m.id===prev.id);
  if(!next)throw Error('Missing fixture.');
  const teams=!same(prev.teamA,next.teamA)||!same(prev.teamB,next.teamB);
  const moved=prev.court!==next.court;
  if(!teams&&!moved)continue;
  if(lockedMatch(prev))throw Error('Started matches and scores are protected.');
  if(next.teamA.length!==2||next.teamB.length!==2||new Set(players(next)).size!==4||
    players(next).some(id=>!players(prev).includes(id)&&!previous.eligible.includes(id)))throw Error('Each court needs four distinct, eligible players.');
  const revised={...prev,teamA:next.teamA,teamB:next.teamB,court:next.court,revision:prev.revision+1};
  updated.set(prev.id,revised);
  if(teams)changedTeams.set(prev.round+':'+prev.order,revised);
 }
 const matches=state.matches.map(m=>updated.get(m.id)||m);
 verifyCourtIntegrity(matches,state.numCourts);
 const rounds=state.rounds.map(r=>{
  const locks=draft.locks[r.roundNumber]||[];
  const touches=r.courts.some((c,index)=>changedTeams.has(r.roundNumber+':'+index));
  if(!touches&&same(locks,r.hostLockedPairs||[]))return r;
  const courts=r.courts.map((c,index)=>{const next=changedTeams.get(r.roundNumber+':'+index);return next?{...c,teamA:next.teamA,teamB:next.teamB}:c;});
  const assigned=courts.flatMap(players);
  if(new Set(assigned).size!==assigned.length)throw Error('A player already belongs to another match in that qualification round.');
  if(!same([...assigned].sort(),r.courts.flatMap(players).sort()))throw Error('A bench swap would change who qualifies in this round. Use Roster Management to replace a player without changing the game counts.');
  const survivingPairs=new Set(courts.flatMap(c=>[c.teamA,c.teamB].map(courtPairKey)));
  if(locks.some(key=>!survivingPairs.has(key)))throw Error('Keep each locked pair together.');
  return {...r,courts,hostLockedPairs:locks};
 });
 return {...state,matches,rounds};
}
