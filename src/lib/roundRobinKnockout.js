// Qualification -> knockout adapter. All changes remain in the existing pure
// competition revision command; never mutates the selected roster or old results.
const key=ids=>JSON.stringify([...ids].sort());
const teamIds=e=>[e.player1_id,e.player2_id].filter(Boolean);
const kval=m=>!m.stage;
const completed=m=>m.status==='Completed'&&m.scores?.length===1;
const signWinner=m=>m.winner_team==='team1'?0:m.winner_team==='team2'?1:-1;
export function validateRoundRobinPlayoff(entries,pools,type){
 if(type==null||type==='none')return;
 if(type!=='semis_gold_bronze')throw Error('Choose a supported knockout format.');
 if(!((pools.length===1&&entries.length>=4)||(pools.length===2&&pools.every(p=>p.length>=2))))throw Error('Semi-finals require one pool of at least four entries or two pools of at least two entries.');
}
export function roundRobinQualifierReview(state){
 if(!state.playoff||state.playoff.phase!=='qualification')throw Error('No qualification draw awaiting knockout.');
 const qualifying=state.matches.filter(kval);
 if(!qualifying.length||qualifying.some(m=>!completed(m)))throw Error('Confirm every qualification result first.');
 const index=new Map(state.entries.map(e=>[key(teamIds(e)),e.id]));
 const poolIds=state.poolEntries||[state.entries.map(e=>e.id)];
 const need=poolIds.length===1?4:2;
 const results=qualifying.map(m=>{
  const a=index.get(key(m.team1_player_ids)),b=index.get(key(m.team2_player_ids)),win=signWinner(m),score=m.scores[0];
  if(!a||!b||a===b||win<0||!Number.isInteger(score.team1)||!Number.isInteger(score.team2)||score.team1===score.team2||
    (score.team1>score.team2?0:1)!==win)throw Error('A qualification result needs review.');
  return {a,b,winner:win===0?a:b,sa:score.team1,sb:score.team2};
 });
 return poolIds.map((ids,i)=>{
  const rows=ids.map(id=>{
   const g=results.filter(m=>m.a===id||m.b===id);
   if(g.length!==ids.length-1||g.some(m=>!ids.includes(m.a)||!ids.includes(m.b)))throw Error('Pool qualification is incomplete.');
   const forPoints=g.reduce((n,m)=>n+(m.a===id?m.sa:m.sb),0),against=g.reduce((n,m)=>n+(m.a===id?m.sb:m.sa),0);
   return {id,name:state.entries.find(e=>e.id===id).name,wins:g.filter(m=>m.winner===id).length,forPoints,against,pointDiff:forPoints-against};
  });
  // Head-to-head mini-league within each tied wins cohort. Then overall point
  // differential, then points scored. An exact tie needs a host decision,
  // never alphabetic advancement. These are explicit private candidate rules.
  for(const row of rows){
   const cohort=new Set(rows.filter(r=>r.wins===row.wins).map(r=>r.id));
   row.headToHeadWins=results.filter(m=>cohort.has(m.a)&&cohort.has(m.b)&&m.winner===row.id).length;
   row.rankKey=[row.wins,row.headToHeadWins,row.pointDiff,row.forPoints].join('|');
  }
  rows.sort((a,b)=>b.wins-a.wins||b.headToHeadWins-a.headToHeadWins||b.pointDiff-a.pointDiff||b.forPoints-a.forPoints||a.id.localeCompare(b.id));
  const requiresReview=rows.slice(0,need).some((r,j)=>rows.some((other,k)=>k!==j&&other.rankKey===r.rankKey));
  return {pool:i+1,qualifiers:need,requiresReview,rows};
 });
}
const pair=(state,id1,id2,stage,id,round,match_number)=>{
 const a=state.entries.find(e=>e.id===id1),b=state.entries.find(e=>e.id===id2);
 if(!a||!b||a.id===b.id)throw Error('Invalid knockout entries.');
 return {id,tournament_id:state.id,round,match_number,team1_player_ids:teamIds(a),team2_player_ids:teamIds(b),team1_names:a.name,team2_names:b.name,
  section:stage,stage,status:'Scheduled',court:null,revision:0,scores:[],knockoutEntryIds:[a.id,b.id]};
};
export function generateRoundRobinSemis(state,command,clock){
 const review=roundRobinQualifierReview(state);const choice=command.qualifierOrderByPool||{};
 const required=review.some(p=>p.requiresReview),why=String(command.tieReason||'').trim();
 if(required&&(!why||why.length>300))throw Error('Resolve tied qualification positions and record the reason before generating semi-finals.');
 const selected=review.map(p=>{
  const ids=p.rows.map(r=>r.id);
  if(!p.requiresReview)return ids.slice(0,p.qualifiers);
  const actual=choice[p.pool];
  if(!Array.isArray(actual)||actual.length!==ids.length||new Set(actual).size!==ids.length||actual.some(id=>!ids.includes(id)))
   throw Error('Review the exact tied pool ordering.');
  const ranks=new Map(p.rows.map(r=>[r.id,r.rankKey]));
  if(actual.some((id,i)=>ranks.get(id)!==ranks.get(ids[i])))throw Error('Only tied entries may change order.');
  return actual.slice(0,p.qualifiers);
 });
 const semifinalPairs=selected.length===2?[[selected[0][0],selected[1][1]],[selected[1][0],selected[0][1]]]:
  [[selected[0][0],selected[0][3]],[selected[0][1],selected[0][2]]];
 const round=Math.max(...state.matches.map(m=>m.round))+1,n=state.matches.length;
 return {...state,matches:[...state.matches,...semifinalPairs.map(([a,b],i)=>pair(state,a,b,'Semi-final','rr-ko-semi-'+(i+1),round,n+i+1))],
  playoff:{...state.playoff,phase:'semis',decision:{selected,qualificationReview:review,tieReason:required?why:null,confirmedAt:clock()}}};
}
export function advanceRoundRobinPlayoffs(state){
 if(!state.playoff)return state;
 if(state.playoff.phase==='semis'){
  const semis=state.matches.filter(m=>m.stage==='Semi-final');
  if(semis.length!==2||semis.some(m=>!completed(m)))return state;
  const winner=m=>m.knockoutEntryIds[signWinner(m)],loser=m=>m.knockoutEntryIds[1-signWinner(m)];
  const [a,b]=semis,r=Math.max(a.round,b.round)+1,n=state.matches.length;
  return {...state,matches:[...state.matches,pair(state,winner(a),winner(b),'Gold final','rr-ko-gold',r,n+1),pair(state,loser(a),loser(b),'Bronze final','rr-ko-bronze',r,n+2)],playoff:{...state.playoff,phase:'placement'}};
 }
 if(state.playoff.phase==='placement'){
  const finals=state.matches.filter(m=>['Gold final','Bronze final'].includes(m.stage));
  if(finals.length===2&&finals.every(completed))return {...state,playoff:{...state.playoff,phase:'complete'}};
 }
 return state;
}
export function roundRobinPodium(state){
 if(state.playoff?.phase!=='complete')return null;
 const gold=state.matches.find(m=>m.id==='rr-ko-gold'),bronze=state.matches.find(m=>m.id==='rr-ko-bronze');
 if(!gold||!bronze||!completed(gold)||!completed(bronze))return null;
 return [gold.knockoutEntryIds[signWinner(gold)],gold.knockoutEntryIds[1-signWinner(gold)],bronze.knockoutEntryIds[signWinner(bronze)],bronze.knockoutEntryIds[1-signWinner(bronze)]].map((id,i)=>({place:i+1,id,name:state.entries.find(e=>e.id===id)?.name}));
}
