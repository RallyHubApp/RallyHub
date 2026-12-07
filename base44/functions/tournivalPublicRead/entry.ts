import {decodeSportState,encodeSportState} from './sportStorage.ts';
import {computeLeaderboard} from './ranking.ts';
import {createClientFromRequest} from 'npm:@base44/sdk@0.8.29';
const clean=(v:any,max=120)=>String(v??'').trim().slice(0,max);
Deno.serve(async(req)=>{
 if(req.method!=='POST')return Response.json({error:'POST required'},{status:405});
 try{
  const body=await req.json().catch(()=>({}));
  const id=clean(body.tournamentId,100);
  if(!id)return Response.json({error:'Event ID required'},{status:400});
  const base44=createClientFromRequest(req);
  const tournaments=await base44.asServiceRole.entities.Tournament.filter({id});
  const tournament=tournaments?.[0];
  if(!tournament||String(tournament.format).toLowerCase()!=='tournival'||
    !['In Progress','Completed'].includes(tournament.status))
    return Response.json({error:'Live Hall is not published for this event'},{status:404});
  const sessions=await base44.asServiceRole.entities.TournivalSession.filter({
   tournament_id:tournament.id,tenant_id:tournament.tenant_id
  },'-created_at',5);
  if(sessions?.length>1)return Response.json({error:'Tournament state requires reconciliation'},{status:409});
  let state:any;
  try {
   const raw=sessions?.[0]?.state_json??tournament.tournival_state??tournament.kotc_state;
   state=raw?await decodeSportState(raw):null;
  }catch {state=null}
  if(!state)return Response.json({error:'Confirmed sporting state is unavailable'},{status:404});
  const revision=Number(state.revision||0);
  if(Number(body.clientRevision)===revision&&body.clientRevision!==undefined)
   return Response.json({success:true,unchanged:true,revision});
  const publicPair=(p:any)=>p?{player1:{id:p.player1?.id,name:p.player1?.name},player2:{id:p.player2?.id,name:p.player2?.name}}:null;
  const publicState={
   spotPrize:{live:state.spotPrize?.live===true,winners:(state.spotPrize?.winners||[]).map((w:any)=>({playerId:w.playerId,at:w.at,revealAt:w.revealAt}))},revision,currentRound:state.currentRound||1,
   numCourts:state.numCourts||4,numRounds:state.numRounds||4,
   matchFormat:state.matchFormat||'first_11_by1',
   playerIds:Array.isArray(state.playerIds)?state.playerIds.slice(0,200).sort():[],
   rounds:(state.rounds||[]).map((r:any)=>({
    roundNumber:r.roundNumber,
    courts:(r.courts||[]).map((c:any)=>({
     courtNumber:c.courtNumber,teamA:c.teamA,teamB:c.teamB
    }))
   })),
   matches:(state.matches||[]).map((m:any)=>({id:m.id,round:m.round,order:m.order,court:m.court,status:m.status,actualMatchStartedAt:m.actualMatchStartedAt,finishedAt:m.finishedAt,result:m.result,teamA:m.teamA,teamB:m.teamB})),
   results:state.results||{},
   knockoutState:state.knockoutState?{
    currentStage:state.knockoutState.currentStage,
    bracket:(state.knockoutState.bracket||[]).map((m:any)=>({
     id:m.id,label:m.label,stage:m.stage,court:m.court,actualMatchStartedAt:m.actualMatchStartedAt,finishedAt:m.finishedAt,pair1:publicPair(m.pair1),pair2:publicPair(m.pair2),liveScore:m.refereeScore?{scoreA:m.refereeScore.scoreA,scoreB:m.refereeScore.scoreB}:null,result:m.result
    }))
   }:null
  };
  const roster=publicState.playerIds;
  const players=roster.length?await base44.asServiceRole.entities.Player.filter({
   tenant_id:tournament.tenant_id
  },'-created_date',500):[];
  const names=Object.fromEntries((players||[]).filter((p:any)=>roster.includes(p.id)).map((p:any)=>[p.id,clean(p.full_name,120)]));
  const club=tournament.host_club_id?(await base44.asServiceRole.entities.Club.filter({id:tournament.host_club_id,tenant_id:tournament.tenant_id}))[0]:null;
  return Response.json({success:true,revision,
   event:{id:tournament.id,name:clean(tournament.name,180),date:tournament.start_date||'',
    venue:clean(tournament.location,180),status:tournament.status,host_club_id:tournament.host_club_id,host_club:club?{name:club.name,logo_url:club.logo_url,primary_colour:club.primary_colour,secondary_colour:club.secondary_colour}:null},
   state:publicState,playerMap:names
  });
 }catch(e){
  console.error('tournivalPublicRead failed',(e as any)?.message||e);
  return Response.json({error:'Live Hall temporarily unavailable'},{status:500});
 }
});
