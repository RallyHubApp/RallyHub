import {inspectFullSumUpRefund,inspectSumUpRefundReceipt,settleExternalTournivalRefund} from './tournivalExternalRefund.mjs';
import {applyTournivalRefundToRegistration,isUnrefundedSumUpTransaction} from './tournivalRefundGuards.mjs';
import {isUnplayedPreparedDraw} from '../../shared/tournivalDraftEditing.mjs';
import {eligiblePlanCount,proposeTournivalHostSetup} from '../../shared/tournivalHostGuide.js';
import {rehearsalCommunication as simulateRehearsalCommunication} from './rehearsalCommunications.ts';
import {hasRehearsalHostAccess,rehearsalHostOperation} from './rehearsalHostOperations.ts';
import {saveRehearsalReplacement} from './rehearsalRoster.ts';
import {rehearsalAttendance} from './rehearsalAttendance.ts';
import {bulkRegistrationIds,rehearseBulkCheckIn,saveBulkCheckIn} from './tournivalBulkCheckIn.ts';
import {effectivePlayerStage} from './effectivePlayerStage.ts';
import {validateDelegatedTournivalHostEdit} from './rehearsalHostPermissions.ts';
import {decodeSportState,encodeSportState} from './sportStorage.ts';
import {knockoutOperation} from './knockoutOperation.ts';
import {eventContacts} from './eventContacts.ts';
import {nextPrize,prizePool} from './spotPrize.ts';
import {saveTournivalSchedule} from './tournivalSchedule.ts';
import {playerSport} from './playerSport.ts';
import {encodeRehearsalPayload,decodeRehearsalPayload,hydrateRehearsalRecord} from './rehearsalStorage.ts';
import {planYellowEndRoundEarly} from '../../shared/tournivalYellowEndRoundEarly.mjs';
import {currentYellowWaveClock} from '../../shared/tournivalYellowWaveClock.mjs';
import { validateTournivalStateTransition } from './tournivalStateValidation.ts';
import { createClientFromRequest } from 'npm:@base44/sdk@0.8.29';
import { safelyQueueTournivalNotice } from './tournivalNoticeBridge.ts';
import {resolveApprovedTournivalTemplate} from './tournivalTemplates.ts';
import {queueTournivalCommunication} from './tournivalDelivery.ts';
import {hasFreshTournivalResultsTrigger,initialiseTournivalResultsTrigger,runTournivalResultsNotice} from './tournivalResultsBulk.ts';
import {refundPayment,retrievePayment,retrieveSumUpTransaction,retrieveSumUpRefundReceipt,createCheckout,providerConfigured} from './payments.ts';

async function canManageTournivalRefunds(base44:any,user:any,tournament:any){
  if(user.role==='admin')return true;
  const [tenantGrants,clubGrants]=await Promise.all([
    base44.asServiceRole.entities.TenantUserAccess.filter({tenant_id:tournament.tenant_id,user_id:user.id,status:'active'}),
    base44.asServiceRole.entities.ClubUserAccess.filter({tenant_id:tournament.tenant_id,club_id:tournament.host_club_id,user_id:user.id,status:'active'})
  ]);
  return (tenantGrants||[]).some((g:any)=>activeNow(g)&&['owner','admin'].includes(g.role))||
    (clubGrants||[]).some((g:any)=>activeNow(g)&&g.permission_bundle==='club_admin');
}
function activeNow(access:any) {
  if (!access || access.status !== 'active') return false;
  const now = Date.now();
  if (access.starts_at && Date.parse(access.starts_at) > now) return false;
  if (access.ends_at && Date.parse(access.ends_at) < now) return false;
  return true;
}

function clean(value:any, max = 200) {
  return String(value ?? '').trim().slice(0, max);
}

async function canManageTournament(base44:any, user:any, tournament:any) {
  if (user?.role === 'admin') return true;
  if (!user || user.approval_status !== 'approved') return false;

  const grants = await base44.asServiceRole.entities.TournamentUserAccess.filter({
    tournament_id: tournament.id,
    user_id: user.id,
    status: 'active',
  });
  if ((grants || []).some((g:any) => activeNow(g) && ['event_manager', 'event_host'].includes(g.role))) {
    return true;
  }

  const tenantAccess = await base44.asServiceRole.entities.TenantUserAccess.filter({
    tenant_id: tournament.tenant_id,
    user_id: user.id,
    status: 'active',
  });
  if ((tenantAccess || []).some((g:any) => activeNow(g) && ['owner', 'admin'].includes(g.role))) {
    return true;
  }

  if (tournament.host_club_id) {
    const clubAccess = await base44.asServiceRole.entities.ClubUserAccess.filter({
      tenant_id: tournament.tenant_id,
      club_id: tournament.host_club_id,
      user_id: user.id,
      status: 'active',
    });
    if ((clubAccess || []).some((g:any) => activeNow(g) && g.permission_bundle === 'club_admin')) {
      return true;
    }
  }

  return false;
}

async function audit(base44:any, user:any, tournament:any, action:string, after:any) {
  try {
    await base44.asServiceRole.entities.AuditLog.create({
      tenant_id: tournament.tenant_id || 'platform',
      club_id: tournament.host_club_id || undefined,
      user_id: user.id,
      action,
      entity_type: 'Tournament',
      entity_id: tournament.id,
      scope_type: 'tournament',
      scope_id: tournament.id,
      after_state: JSON.stringify(after),
      reason: 'legacy_tournament_manager',
    });
  } catch (error) {
    console.warn('legacyTournamentManager audit failed', (error as any)?.message || error);
  }
}

Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const tournamentId = clean(body.tournamentId, 100);
    const action = clean(body.action, 40);
    if(action==='tournival_registration_summary'){
      const tenant=user.active_tenant_id,club=user.active_club_id;
      if(!tenant||!club)return Response.json({error:'Active club required'},{status:403});
      if(user.role!=='admin'){
        const grants=await base44.asServiceRole.entities.ClubUserAccess.filter({tenant_id:tenant,club_id:club,user_id:user.id,status:'active'});
        if(!grants.some((g:any)=>activeNow(g)&&g.permission_bundle==='club_admin'))return Response.json({error:'Forbidden'},{status:403});
      }
      const events=await base44.asServiceRole.entities.Tournament.filter({tenant_id:tenant,host_club_id:club,format:'Tournival'},'-start_date',100);
      const upcoming=events.filter((t:any)=>t.status==='Registration Open'||t.status==='In Progress');
      const rows=upcoming.length?await base44.asServiceRole.entities.TournivalRegistration.filter({tenant_id:tenant,club_id:club},'-registered_at',500):[];
      if(events.length===100||rows.length===500)return Response.json({error:'Summary requires pagination'},{status:409});
      return Response.json({success:true,events:upcoming.map((t:any)=>{
      const active=rows.filter((r:any)=>r.tournament_id===t.id&&['confirmed','pending_payment'].includes(r.registration_status));
        const paid=active.filter((r:any)=>['paid','not_required'].includes(r.payment_status)).length;
        return {id:t.id,name:t.name,capacity:Number(t.max_players||32),registered:active.length,paid,pending:active.length-paid};
      })});
    }
    if (!tournamentId || !action) {
      return Response.json({ error: 'tournamentId and action are required' }, { status: 400 });
    }

    const tournaments = await base44.asServiceRole.entities.Tournament.filter({ id: tournamentId });
    const tournament = tournaments?.[0];
    if (!tournament) return Response.json({ error: 'Tournament not found' }, { status: 404 });

    const organiser=await canManageTournament(base44,user,tournament);
    if (!organiser) {
      const rehearsalHost=['rehearsal_preview','rehearsal_referee','rehearsal_host_save'].includes(action)&&user?.id&&(await base44.asServiceRole.entities.TournivalAccessToken.filter({tournament_id:tournament.id,host_user_id:user.id,token_type:'host_account'})).some((g:any)=>!g.revoked_at&&(!g.expires_at||Date.parse(g.expires_at)>Date.now()));
      let simulatedHost=false;
      if(!rehearsalHost&&user?.id&&['rehearsal_preview','rehearsal_referee','rehearsal_host_save'].includes(action)){
        const records=await base44.asServiceRole.entities.TournamentRehearsal.filter({tournament_id:tournament.id,tenant_id:tournament.tenant_id});
        const active=records.filter((row:any)=>Date.parse(row.expires_at)>Date.now());
        if(active.length===1){const data=await decodeRehearsalPayload(active[0].payload_json);simulatedHost=hasRehearsalHostAccess(data.simulatedOperations,user.id,Date.now());}
      }
      if(!rehearsalHost&&!simulatedHost)return Response.json({ error: 'Forbidden: tournament management access required' }, { status: 403 });
    }

    if(action==='tournival_setup_recommendation'){
      if(!organiser||String(tournament.format).toLowerCase()!=='tournival'||!tournament.host_club_id)
        return Response.json({error:'Tournament host access required'},{status:403});
      const e=base44.asServiceRole.entities;
      const scope={tournament_id:tournament.id,tenant_id:tournament.tenant_id};
      try{
        const rehearsal=body.rehearsal===true;
        let rows:any[];
        if(rehearsal){
          const records=await e.TournamentRehearsal.filter(scope);
          const active=records.filter((r:any)=>Date.parse(r.expires_at)>Date.now());
          if(active.length!==1)return Response.json({error:'Open the yellow roster before requesting a setup.'},{status:409});
          const payload=await decodeRehearsalPayload(active[0].payload_json);
          const withdrawn=new Set(payload.state?.withdrawnPlayerIds||[]);
          rows=(payload.rows||[]).filter((r:any)=>!withdrawn.has(r.playerId));
        }else{
          rows=await e.TournivalRegistration.filter(scope,'-registered_at',500);
          if(rows.length>=500)return Response.json({error:'Roster needs review before recommending setup.'},{status:409});
        }
        const actualPlayers=eligiblePlanCount(rows,{rehearsal});
        const recommendation=proposeTournivalHostSetup({actualPlayers,planningPlayers:body.planningPlayers??null,
          availableCourts:body.availableCourts,venueMinutes:body.venueMinutes,changeoverMinutes:body.changeoverMinutes});
        return Response.json({success:true,recommendation});
      }catch(err){
        return Response.json({error:err instanceof Error?err.message:'Could not recommend a setup.'},{status:400});
      }
    }

    if(action==='spot_prize'){
      if(String(tournament.format).toLowerCase()!=='tournival')return Response.json({error:'Not Tournival'},{status:400});
      const rehearsal=body.rehearsal===true;
      const store=rehearsal?base44.asServiceRole.entities.TournamentRehearsal:base44.asServiceRole.entities.TournivalSession;
      const rows=await store.filter({tournament_id:tournament.id,tenant_id:tournament.tenant_id});
      if(rows.length!==1)return Response.json({error:'Expected one saved tournament session'},{status:409});
      const row=rows[0],field=rehearsal?'revision':'state_revision';
      const payload=rehearsal?await decodeRehearsalPayload(row.payload_json):null;
      const state=rehearsal?payload.state:await decodeSportState(row.state_json);
      try{
        const pool=prizePool(state);
        if(body.prizeAction==='read')return Response.json({pool,draw:state.spotPrize||{excluded:[],winners:[]},revision:row[field]});
        if(['draw','redraw'].includes(body.prizeAction)&&body.operationId&&[...(state.spotPrize?.winners||[]),...(state.spotPrize?.absent||[])].some((w:any)=>w.operationId===body.operationId))return Response.json({pool,draw:state.spotPrize,revision:row[field],duplicate:true});
        if(Number(body.expectedRevision)!==Number(row[field]))return Response.json({error:'Draw changed; refresh before retrying'},{status:409});
        const draw=nextPrize(state,{action:body.prizeAction,excluded:body.excluded,expectedPrizeOperation:clean(body.expectedPrizeOperation,120),expectedPrizeNumber:body.expectedPrizeNumber,operationId:clean(body.operationId,120)});
        const next={...state,spotPrize:draw,revision:Number(state.revision||0)+1};
        const data=rehearsal?{payload_json:await encodeRehearsalPayload({...payload,state:next}),revision:row.revision+1}:{state_json:await encodeSportState({...next,revision:row.state_revision+1}),state_revision:row.state_revision+1};
        const saved=await store.updateMany({id:row.id,[field]:row[field]},{$set:data});
        if(saved.updated!==1)return Response.json({error:'Another host saved first; refresh draw'},{status:409});
        return Response.json({pool,draw,revision:Number(row[field])+1});
      }catch(e){return Response.json({error:e instanceof Error?e.message:String(e)},{status:409})}
    }

    if (action.startsWith('rehearsal_') && action!=='rehearsal_roster_candidates') {
      if(String(tournament.format).toLowerCase()!=='tournival') return Response.json({error:'Not Tournival'},{status:400});
      const store=base44.asServiceRole.entities.TournamentRehearsal;
      const scope={tournament_id:tournament.id,tenant_id:tournament.tenant_id};
      const records=await store.filter(scope);
      for(const r of records) if(Date.parse(r.expires_at)<=Date.now()) await store.delete(r.id);
      const active=records.filter((r:any)=>Date.parse(r.expires_at)>Date.now());
      if(active.length>1)return Response.json({error:'Multiple rehearsal records; administrator review required'},{status:409});
      const record=active[0];
      if(action==='rehearsal_wave_end'){
        if(!organiser)return Response.json({error:'Only the rehearsal organiser can end a round early.'},{status:403});
        if(!record)return Response.json({error:'Rehearsal unavailable'},{status:404});
        const payload=await decodeRehearsalPayload(record.payload_json),state=payload.state;
        if(!state?.rehearsal||!state.actualStartedAt)return Response.json({error:'No active rehearsal round'},{status:409});
        const plan=planYellowEndRoundEarly({scope:{mode:'yellow_rehearsal',rehearsalId:record.id,ownerUserId:user.id},actor:{role:'wave_owner',userId:user.id},
          state:{...state,rehearsalId:record.id,currentWave:currentYellowWaveClock(state)},command:body,nowMs:Date.now()});
        if(plan.kind==='reject')return Response.json({error:'The timed round cannot be ended early. Review the current round.',code:plan.code},{status:409});
        if(plan.kind==='already_ended')return Response.json({success:true,applied:false,receipt:plan.receipt,record:await hydrateRehearsalRecord(record)});
        const next={...state,revision:plan.nextState.revision,waveEnds:plan.nextState.waveEnds};
        const update={payload_json:await encodeRehearsalPayload({...payload,state:next}),revision:record.revision+1};
        const saved=await store.updateMany({...scope,id:record.id,revision:record.revision},{$set:update});
        if(saved.updated!==1)return Response.json({error:'Another host changed the rehearsal; refresh and retry with the same operation.'},{status:409});
        return Response.json({success:true,applied:true,receipt:plan.receipt,record:await hydrateRehearsalRecord({...record,...update})});
      }
      if(action==='rehearsal_communications'){
        if(!record)return Response.json({error:'Rehearsal unavailable'},{status:404});
        const payload=await decodeRehearsalPayload(record.payload_json);
        const activeRows=payload.rows.filter((r:any)=>!(payload.state?.withdrawnPlayerIds||[]).includes(r.playerId));
        const result=simulateRehearsalCommunication(activeRows,payload.simulatedOperations||{},clean(body.operation,80),body);
        if(result.operations){
          const changed=await store.updateMany({id:record.id,tournament_id:tournament.id,tenant_id:tournament.tenant_id,revision:record.revision},{$set:{payload_json:await encodeRehearsalPayload({...payload,simulatedOperations:result.operations}),revision:record.revision+1}});
          if(changed.updated!==1)return Response.json({error:'Rehearsal changed; refresh and retry'},{status:409});
        }
        return Response.json(result.response);
      }
      if(['rehearsal_host_candidates','rehearsal_list_host_links','rehearsal_appoint_host','rehearsal_revoke_host','rehearsal_contacts'].includes(action)){
        if(!record)return Response.json({error:'Rehearsal unavailable'},{status:404});
        const payload=await decodeRehearsalPayload(record.payload_json);
        const sim=payload.simulatedOperations||{};
        const e=base44.asServiceRole.entities;
        if(action==='rehearsal_host_candidates'){
          const members=await e.ClubMembership.filter({tenant_id:tournament.tenant_id,club_id:tournament.host_club_id},'id',500);
          const memberIds=new Set(members.filter((m:any)=>!['inactive','former_member','archived','suspended'].includes(String(m.membership_status||'').toLowerCase())).map((m:any)=>m.person_id));
          const people=await e.Person.filter({tenant_id:tournament.tenant_id},'id',500);
          return Response.json({success:true,people:people.filter((person:any)=>memberIds.has(person.id)&&person.full_name).map((person:any)=>({id:person.id,full_name:person.full_name}))});
        }
        let args=body;
        if(action==='rehearsal_appoint_host'){
          const personId=clean(body.personId,120);
          const [person]=await e.Person.filter({id:personId,tenant_id:tournament.tenant_id});
          const memberships=await e.ClubMembership.filter({tenant_id:tournament.tenant_id,club_id:tournament.host_club_id,person_id:personId});
          if(!person||!memberships.some((m:any)=>!['inactive','former_member','archived','suspended'].includes(String(m.membership_status||'').toLowerCase())))return Response.json({error:'Active club membership required'},{status:403});
          const email=String(person.primary_email||'').trim().toLowerCase();
          const account=email?(await e.User.filter({email}))[0]:null;
          if(!account?.id)return Response.json({error:'No linked RallyHub account for this player'},{status:409});
          args={personId,canonicalHost:{id:personId,full_name:person.full_name,hostUserId:account.id}};
        }
        const result=rehearsalHostOperation(payload.rows,sim,action,args,Date.now());
        if(result.operations){
          const changed=await store.updateMany({id:record.id,tournament_id:tournament.id,tenant_id:tournament.tenant_id,revision:record.revision},{$set:{payload_json:await encodeRehearsalPayload({...payload,simulatedOperations:result.operations}),revision:record.revision+1}});
          if(changed.updated!==1)return Response.json({error:'Rehearsal changed; refresh and retry'},{status:409});
        }
        return Response.json(result.response);
      }
      if(action==='rehearsal_roster_replace'){
        try{return Response.json(await saveRehearsalReplacement({store,entities:base44.asServiceRole.entities,tournament,record,body,decode:decodeRehearsalPayload,encode:encodeRehearsalPayload,validate:validateTournivalStateTransition}));}
        catch(e){return Response.json({error:e instanceof Error?e.message:String(e)},{status:409});}
      }

      if(['rehearsal_registrations','rehearsal_check_in','rehearsal_check_in_all','rehearsal_payment'].includes(action)){
        if(!record)return Response.json({error:'Rehearsal unavailable'},{status:404});
        const payload=await decodeRehearsalPayload(record.payload_json);
        if(action==='rehearsal_registrations')return Response.json({registrations:payload.rows.map((r:any)=>({id:r.id,playerId:r.playerId,name:r.name,status:(payload.state?.withdrawnPlayerIds||[]).includes(r.playerId)?'withdrawn':r.status,paymentStatus:r.paymentStatus,checkedIn:!!r.checkedIn})),capacity:tournament.max_players||32});
        try{
          if(action==='rehearsal_check_in_all'){
            const ids=bulkRegistrationIds(body.registrationIds);
            if(!ids)return Response.json({error:'Invalid check-in list'},{status:400});
            const result=rehearseBulkCheckIn(payload,ids);
            if(result.updated){
              const saved=await store.updateMany({id:record.id,tournament_id:tournament.id,tenant_id:tournament.tenant_id,revision:record.revision},
                {$set:{payload_json:await encodeRehearsalPayload(result.payload),revision:record.revision+1}});
              if(saved.updated!==1)return Response.json({error:'Rehearsal changed; refresh and retry'},{status:409});
            }
            return Response.json({success:true,confirmedIds:result.confirmedIds});
          }
          if(action==='rehearsal_payment'){
            const id=clean(body.registrationId,120),row=payload.rows.find((r:any)=>r.id===id);
            if(!row||row.status!=='pending_payment'||!row.playerId)return Response.json({error:'This rehearsal registration is not awaiting payment'},{status:409});
            const data={...payload,rows:payload.rows.map((r:any)=>r.id===id?{...r,status:'confirmed',paymentStatus:'simulated',checkedIn:false}:r)};
            const saved=await store.updateMany({id:record.id,tournament_id:tournament.id,tenant_id:tournament.tenant_id,revision:record.revision},{$set:{payload_json:await encodeRehearsalPayload(data),revision:record.revision+1}});
            if(saved.updated!==1)return Response.json({error:'Rehearsal changed; refresh and retry'},{status:409});
            return Response.json({success:true,simulated:true,providerCalled:false});
          }
          const checkedIn=body.checkedIn!==false;
          const next=rehearsalAttendance(payload,clean(body.registrationId,120),checkedIn);
          const changed=await store.updateMany({id:record.id,revision:record.revision},{$set:{payload_json:await encodeRehearsalPayload(next),revision:record.revision+1}});
          if(changed.updated!==1)return Response.json({error:'Rehearsal changed; refresh and retry'},{status:409});
          return Response.json({success:true,checkedIn});
        }catch(e){return Response.json({error:e instanceof Error?e.message:String(e)},{status:409});}
      }

      if(action==='rehearsal_hall_scenario'){
        if(!record||!Number.isInteger(body.step)||body.step<0||body.step>8)return Response.json({error:'Invalid hall scenario'},{status:400});
        await store.update(record.id,{hall_scenario:body.step});
        return Response.json({success:true,step:body.step});
      }
      if(action==='rehearsal_replay_step'){
        if(!record||!Number.isInteger(body.step)||body.step<0||body.step>500)return Response.json({error:'Invalid replay step'},{status:400});
        await store.update(record.id,{replay_step:body.step});
        return Response.json({success:true,step:body.step});
      }
      if(action==='rehearsal_prepare_gold'){
        if(!record)return Response.json({error:'Start rehearsal first'},{status:404});
        const payload=await decodeRehearsalPayload(record.payload_json),state=payload.state;
        if(!state?.rehearsal)return Response.json({error:'Rehearsal state required'},{status:409});
        const rows=payload.rows||[],ids=state.playerIds||[];
        const people=ids.map((id:any)=>({id,name:rows.find((r:any)=>r.playerId===id)?.name||'Rehearsal player'}));
        if(people.length<4)return Response.json({error:'Four rehearsal players required'},{status:400});
        const existing=state.knockoutState?.bracket?.find((m:any)=>m.stage==='Final');
        const pair1=existing?.pair1||{player1:people[0],player2:people[1]},pair2=existing?.pair2||{player1:people[2],player2:people[3]};
        const final={id:existing?.id||'acceptance_gold',stage:'Final',label:'Gold Final',pair1,pair2,court:1,actualMatchStartedAt:Date.now(),result:null,refereeScore:{scoreA:0,scoreB:0,revision:0,history:[]}};
        const next={...state,status:'In Progress',matchFormat:'first_11_by1',knockoutMatchFormat:'first_11_by1',knockoutState:{pairs:[pair1,pair2],bracket:[final],currentStage:'Final'},revision:(state.revision||0)+1};
        const changed=await store.updateMany({id:record.id,revision:record.revision},{$set:{payload_json:await encodeRehearsalPayload({...payload,state:next}),revision:record.revision+1,hall_scenario:null,replay_step:null}});
        if(changed.updated!==1)return Response.json({error:'Rehearsal changed; retry'},{status:409});
        return Response.json({success:true,playerId:pair1.player1.id});
      }
      if(action==='rehearsal_referee'){
        if(!record)return Response.json({error:'Start rehearsal first'},{status:404});
        const payload=await decodeRehearsalPayload(record.payload_json),state=payload.state;
        if(!state?.rehearsal)return Response.json({error:'Rehearsal state required'},{status:409});
        const m=state.knockoutState?.bracket.find((x:any)=>x.id===body.matchId);
        if(!m||!['QF','SF','Final','3rd','5th','7th'].includes(m.stage)||!['start','result','claim','point','minus','undo','confirm','release'].includes(body.kind))return Response.json({error:'Knockout match operation required'},{status:400});

        try{
          const operationId=clean(body.operationId,120);
          if(operationId&&state.refereeOperations?.includes(operationId))return Response.json({success:true,duplicate:true,state});
          if(Number(body.expectedRevision)!==Number(state.revision||0))return Response.json({error:'Rehearsal revision changed'},{status:409});
          const next={...knockoutOperation(state,body,user.id),lastOperationId:operationId,refereeOperations:[...(state.refereeOperations||[]),operationId].slice(-512)};
          const changed=await store.updateMany({id:record.id,revision:record.revision},{$set:{payload_json:await encodeRehearsalPayload({...payload,state:{...next,revision:(state.revision||0)+1}}),revision:record.revision+1}});
          if(changed.updated!==1)return Response.json({error:'Rehearsal changed; refresh and retry'},{status:409});
          return Response.json({success:true,state:{...next,revision:(state.revision||0)+1}});
        }catch(e){return Response.json({error:e instanceof Error?e.message:String(e)},{status:409});}
      }
      if(action==='rehearsal_preview'){
        if(!record)return Response.json({error:'No saved rehearsal'},{status:404});
        const payload=await decodeRehearsalPayload(record.payload_json),state=payload.state;
        if(!state)return Response.json({error:'Start rehearsal first'},{status:409});
        const rows=payload.rows||[],playerMap=Object.fromEntries(rows.map((r:any)=>[r.playerId,r.name]));
        const club=tournament.host_club_id?(await base44.asServiceRole.entities.Club.filter({id:tournament.host_club_id,tenant_id:tournament.tenant_id}))[0]:null;
        const event={host_club_id:tournament.host_club_id,name:tournament.name+' — REHEARSAL',venue:tournament.location,date:tournament.start_date,host_club:club?{name:club.name,logo_url:club.logo_url,primary_colour:club.primary_colour,secondary_colour:club.secondary_colour}:null};
        if(['host','referee'].includes(body.view))return Response.json({preview:{tournament:event,state,playerMap}});
        if(body.view==='hall')return Response.json({preview:{tournament:event,state,playerMap,hallScenario:record.hall_scenario??null}});
        if(body.view==='contacts')return Response.json(rehearsalHostOperation(rows,{},'rehearsal_contacts',{},Date.now()).response);
        if(body.view==='player-select')return Response.json({preview:{players:rows.filter((r:any)=>r.playerId&&state.playerIds.includes(r.playerId)&&!(state.withdrawnPlayerIds||[]).includes(r.playerId)).map((r:any)=>({id:r.playerId,name:r.name}))}});
        const pid=clean(body.playerId,100),row=rows.find((r:any)=>r.playerId===pid);
        if(body.view!=='player'||!row||!state.playerIds.includes(pid))return Response.json({error:'Invalid rehearsal player'},{status:404});
        const configuredPlayerStage=state.playerPublicationStage||'registration';
        const stage=effectivePlayerStage(configuredPlayerStage,state);
        const sport=playerSport(state,stage,pid);
        // Match the live player link: the drum gets only names already visible on this link.
        sport.spotPrizeCandidateIds=sport.spotPrizeCandidateIds.filter((id:string)=>typeof playerMap[id]==='string'&&!!playerMap[id].trim());
        return Response.json({preview:{replayStep:record.replay_step??null,event,player:{id:pid,name:row.name,registrationStatus:'confirmed',paymentStatus:'simulated',checkedIn:!!row.checkedIn},displayNames:playerMap,stage,...sport}});
      }
      if(action==='rehearsal_host_save'){
        if(!record)return Response.json({error:'Rehearsal unavailable'},{status:404});
        const payload=await decodeRehearsalPayload(record.payload_json),state=payload.state;
        if(!state?.rehearsal||!state.actualStartedAt)return Response.json({error:'Waiting for rehearsal commencement'},{status:409});
        const operationId=clean(body.operationId,120);
        if(!operationId)return Response.json({error:'Operation ID required'},{status:400});
        if(state.lastOperationId===operationId)return Response.json({success:true,duplicate:true});
        if(Number(body.expectedRevision)!==Number(state.revision||0))return Response.json({error:'Rehearsal revision changed'},{status:409});
        let next;try{next=JSON.parse(body.stateJson)}catch{return Response.json({error:'Invalid host payload'},{status:400});}
        if(state.waveEnds)next.waveEnds=state.waveEnds;else delete next.waveEnds;
        const permission=validateDelegatedTournivalHostEdit(state,next,clean(body.correctionReason,500));
        if(!permission.valid)return Response.json({error:'error' in permission?permission.error:'Host operation not permitted'},{status:403});
        const guard=validateTournivalStateTransition(state,next,{playerIds:state.playerIds,correctionReason:clean(body.correctionReason,500)});
        if(!guard.valid)return Response.json({error:(guard as any).error},{status:409});
        next={...next,rehearsal:true,duprEnabled:false,revision:(state.revision||0)+1,lastOperationId:operationId};
        const changed=await store.updateMany({id:record.id,revision:record.revision},{$set:{payload_json:await encodeRehearsalPayload({...payload,state:next}),revision:record.revision+1,last_operation_id:operationId}});
        if(changed.updated!==1)return Response.json({error:'Rehearsal changed; retry'},{status:409});
        return Response.json({success:true,revision:next.revision});
      }
      if(action==='rehearsal_load')return Response.json({record:await hydrateRehearsalRecord(record)});
      if(action==='rehearsal_delete'){
        if(record)await store.delete(record.id);
        return Response.json({success:true});
      }
      if(action!=='rehearsal_save')return Response.json({error:'Unknown rehearsal action'},{status:400});
      const operation=clean(body.operationId,100);
      if(!operation||!body.payload||!Array.isArray(body.payload.rows))return Response.json({error:'Invalid rehearsal payload'},{status:400});
      if(record?.last_operation_id===operation)return Response.json({record:await hydrateRehearsalRecord(record)});
      if(Number(body.expectedRevision)!==Number(record?.revision||0))return Response.json({error:'Rehearsal changed; reopen before saving'},{status:409});
      const payload=body.payload;
      const prior=record?await decodeRehearsalPayload(record.payload_json):null;
      if(payload.state){if(prior?.state?.waveEnds)payload.state.waveEnds=prior.state.waveEnds;else delete payload.state.waveEnds;}
      if(prior?.simulatedOperations)payload.simulatedOperations=prior.simulatedOperations;
      else delete payload.simulatedOperations;
      if(payload.state?.rounds?.length){
        const eligible=payload.rows.filter((r:any)=>r.playerId&&r.status==='confirmed').map((r:any)=>r.playerId);
        const guard=validateTournivalStateTransition(prior?.state,payload.state,{playerIds:eligible,correctionReason:clean(body.correctionReason,500)});
        if(!guard.valid)return Response.json({error:(guard as any).error},{status:409});
      }
      if(prior?.state?.rounds?.length&&!payload.state?.rounds?.length)return Response.json({error:'Reset rehearsal explicitly before removing fixtures'},{status:409});
      if(payload.state)payload.state={...payload.state,rehearsal:true,duprEnabled:false};
      const compact=(p:any)=>({state:{revision:p?.state?.revision,matches:(p?.state?.matches||[]).filter((m:any)=>m.status==='playing').map((m:any)=>({id:m.id,court:m.court,status:m.status})),completed:p?.state?.completed??p?.state?.matches?.filter((m:any)=>m.status==='completed').length},checks:p?.checks||{}});
      const history=(record?JSON.parse(record.history_json):[]).map((h:any)=>({...h,payload:compact(h.payload)}));
      history.push({sequence:(history.at(-1)?.sequence||0)+1,at:new Date().toISOString(),actor:user.id,operation,kind:clean(body.kind,50),payload:compact(payload)});
      while(history.length>1&&JSON.stringify(history).length>12000)history.shift();
      const data={...scope,club_id:tournament.host_club_id||'',revision:Number(record?.revision||0)+1,payload_json:await encodeRehearsalPayload(payload),history_json:JSON.stringify(history),last_operation_id:operation,expires_at:new Date(Date.now()+7*86400000).toISOString()};
      if(data.history_json.length>3000000)return Response.json({error:'Rehearsal diagnostic capacity reached; review and reset'},{status:409});
      if(!record)return Response.json({record:await hydrateRehearsalRecord(await store.create(data))});
      const changed=await store.updateMany({id:record.id,revision:record.revision},{$set:data});
      const updated=(await store.filter({id:record.id}))[0];
      if(updated?.last_operation_id!==operation)return Response.json({error:'Rehearsal changed; reopen before saving'},{status:409});
      return Response.json({record:await hydrateRehearsalRecord(updated)});
    }

    if(action==='set_tournival_schedule'){
      const result=await saveTournivalSchedule(base44.asServiceRole.entities.Tournament,{
        id:tournament.id,tenant_id:tournament.tenant_id,format:tournament.format,status:tournament.status,
        event_start_time:tournament.event_start_time,event_end_time:tournament.event_end_time
      },body);
      if(result.body.success)await audit(base44,user,tournament,'tournival_schedule_updated',result.body);
      return Response.json(result.body,{status:result.status});
    }

    // Host-controlled public player-link stages and pre-event travel information.
    // This is intentionally separate from sporting state and does not reset links.
    if(action==='set_tournival_player_publishing'){
      if(String(tournament.format).toLowerCase()!=='tournival')
        return Response.json({error:'Not a Tournival event'},{status:400});
      const stage=clean(body.stage,30);
      if(!['registration','fixtures','live','knockout','results'].includes(stage))
        return Response.json({error:'Invalid player publication stage'},{status:400});
      if(!body.confirmPublication)
        return Response.json({error:'Confirm the intended player publication stage'},{status:400});
      if(['fixtures','live','knockout','results'].includes(stage)&&
         ['Draft','Registration Open'].includes(tournament.status) && stage!=='fixtures')
        return Response.json({error:'Start the event before publishing live or final sections'},{status:409});
      if(body.stageOnly===true){
        const sportingRows=await base44.asServiceRole.entities.TournivalSession.filter({tournament_id:tournament.id,tenant_id:tournament.tenant_id},'-created_at',2);
        if(sportingRows.length>1) return Response.json({error:'Duplicate sporting sessions'},{status:409});
        const raw=sportingRows[0]?.state_json||tournament.tournival_state;
        const sporting=await decodeSportState(raw);
        if(body.reopenDraw===true){
          if(stage!=='registration'||!['fixtures','live'].includes(tournament.tournival_player_stage)||!isUnplayedPreparedDraw(sporting))
            return Response.json({error:'Only a published draw with no play or scores can be reopened. For a live change, use Live Scoring or Roster Management.'},{status:409});
          if(!Number.isInteger(body.expectedSportRevision)||Number(sporting.revision||0)!==body.expectedSportRevision)
            return Response.json({error:'The draw changed. Reopen this screen before trying again.'},{status:409});
        }
        if(stage!=='registration'&&!sporting?.rounds?.length)return Response.json({error:'Prepare fixtures first'},{status:409});
        if(stage==='live'&&sporting?.drawPreparedAt&&!sporting?.actualStartedAt)return Response.json({error:'Commence competition first'},{status:409});
        if(stage==='knockout'&&!sporting?.knockoutState)return Response.json({error:'Create knockout first'},{status:409});
        if(stage==='results'&&sporting?.status!=='Completed')return Response.json({error:'Finalise competition first'},{status:409});
        const guard=body.reopenDraw===true?{status:tournament.status,tournival_state:tournament.tournival_state??null}:{};
        const changed=await base44.asServiceRole.entities.Tournament.updateMany({id:tournament.id,tenant_id:tournament.tenant_id,tournival_player_stage:tournament.tournival_player_stage??null,...guard},{$set:{tournival_player_stage:stage}});
        if(changed.updated!==1)return Response.json({error:'Publication changed; refresh and retry'},{status:409});
        await audit(base44,user,tournament,'tournival_player_publication_updated',{stage});
        return Response.json({success:true,stage});
      }
      const venue=clean(body.venue,240),mapUrl=clean(body.mapUrl,800),
        arrival=clean(body.arrivalInfo,2000),phone=clean(body.contactPhone,60);
      if(mapUrl&&!/^https:\/\/(maps\.google\.com|www\.google\.com\/maps|goo\.gl\/maps|maps\.app\.goo\.gl)\//i.test(mapUrl))
        return Response.json({error:'Only approved Google Maps venue URLs are accepted'},{status:400});
      // Preserve scheduled times when changing only player-link settings.
      // Keep older open screens compatible when they send these fields explicitly.
      const legacyTimes: Record<string,string>={}, timeGuard: Record<string,string|null>={};
      for(const [key,field] of [['startTime','event_start_time'],['endTime','event_end_time']]){
        if(!Object.prototype.hasOwnProperty.call(body,key))continue;
        const value=clean(body[key],5);
        if(value&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(value))
          return Response.json({error:'Enter times in 24-hour HH:MM format'},{status:400});
        legacyTimes[field]=value;
        timeGuard[field]=tournament[field]??null;
      }
      const changed=await base44.asServiceRole.entities.Tournament.updateMany({
        id:tournament.id,tenant_id:tournament.tenant_id,
        tournival_player_stage:tournament.tournival_player_stage??null,...timeGuard
      },{$set:{
        tournival_player_stage:stage,location:venue,event_map_url:mapUrl,
        event_player_info:arrival,event_contact_phone:phone,...legacyTimes
      }});
      if(changed.updated!==1)return Response.json({error:'Event details changed; refresh before saving'},{status:409});
      await audit(base44,user,tournament,'tournival_player_publication_updated',{stage});
      return Response.json({success:true,stage});
    }

    if (action === 'get_state' && String(tournament.format).toLowerCase()==='tournival') {
      const sessions=await base44.asServiceRole.entities.TournivalSession.filter({
        tournament_id:tournament.id,tenant_id:tournament.tenant_id
      },'-created_at',5);
      if(sessions?.length>1)return Response.json({error:'Multiple Tournival sessions detected; administrator reconciliation required'},{status:409});
      const session=sessions?.[0];
      const playerIds=Array.isArray(tournament.player_ids)?tournament.player_ids:[];
      const players=playerIds.length?await base44.asServiceRole.entities.Player.filter({
        tenant_id:tournament.tenant_id
      },'-created_date',500):[];
      return Response.json({success:true,tournament:{
        ...tournament,tournival_state:session?.state_json?JSON.stringify(await decodeSportState(session.state_json)):tournament.tournival_state
      },players:(players||[]).filter((p:any)=>playerIds.includes(p.id)).map((p:any)=>({
        id:p.id,full_name:p.full_name,skill_rating:p.skill_rating,avatar_url:p.avatar_url
      }))});
    }

    if (action === 'get_state') {
      const playerIds = Array.isArray(tournament.player_ids) ? tournament.player_ids : [];
      const clubs = tournament.host_club_id ? await base44.asServiceRole.entities.Club.filter({ id:tournament.host_club_id }) : [];
      const club = clubs?.[0] || null;
      const clubBrand = club ? { id:club.id, name:club.name, logo_url:club.logo_url || '', primary_colour:club.primary_colour || '', secondary_colour:club.secondary_colour || '' } : null;
      let players:any[] = [];
      if (playerIds.length) {
        const tenantPlayers = await base44.asServiceRole.entities.Player.filter({ tenant_id: tournament.tenant_id });
        players = (tenantPlayers || [])
          .filter((p:any) => playerIds.includes(p.id))
          .map((p:any) => ({ id: p.id, full_name: p.full_name, skill_rating: p.skill_rating, avatar_url: p.avatar_url }));
      }
      return Response.json({ success: true, tournament, players, club_brand:clubBrand });
    }

    if (action === 'tournival_transfer_targets' || action === 'tournival_transfer') {
      const e=base44.asServiceRole.entities;
      const eligible=(t:any)=>String(t.format).toLowerCase()==='tournival'&&['Draft','Registration Open'].includes(t.status)&&(!t.tournival_player_stage||t.tournival_player_stage==='registration');
      const fail=(error:string,status=409)=>Response.json({error},{status});
      if(!eligible(tournament))return fail('Transfers are only available before fixtures or play');
      const scope={tenant_id:tournament.tenant_id,host_club_id:tournament.host_club_id};
      const candidates=await e.Tournament.filter({...scope,format:'Tournival'},'-start_date',100);
      if(action==='tournival_transfer_targets'){
        const targets=[];
        for(const t of candidates)if(t.id!==tournament.id&&eligible(t)&&await canManageTournament(base44,user,t)){
          const rows=await e.TournivalRegistration.filter({tournament_id:t.id,tenant_id:t.tenant_id},'-registered_at',500);
          const available=Number(t.max_players||32)-rows.filter((r:any)=>['confirmed','pending_payment'].includes(r.registration_status)).length;
          if(available>0&&rows.length<500&&!rows.some((r:any)=>r.registration_status==='waitlisted'))targets.push({id:t.id,name:t.name,date:t.start_date,time:t.event_start_time,available});
        }
        return Response.json({success:true,targets});
      }
      const target=candidates.find((t:any)=>t.id===clean(body.targetTournamentId,100)&&t.id!==tournament.id);
      if(!target||!eligible(target)||!await canManageTournament(base44,user,target))return fail('Destination unavailable or not authorised',403);
      const lockId=crypto.randomUUID(),locked:string[]=[];
      const undo:Array<()=>Promise<any>>=[];
      try{
        for(const id of [tournament.id,target.id].sort()){
          const result=await e.Tournament.updateMany({id,tenant_id:tournament.tenant_id,tournival_registration_lock:null},{$set:{tournival_registration_lock:lockId}});
          if(result.updated!==1)return fail('Registration busy; retry shortly');
          locked.push(id);
        }
        const fresh=await Promise.all([tournament.id,target.id].map(async id=>(await e.Tournament.filter({id,tenant_id:tournament.tenant_id}))[0]));
        if(!fresh.every(eligible))return fail('Event no longer available for transfers');
        for(const t of fresh)if((await e.TournivalSession.filter({tournament_id:t.id,tenant_id:t.tenant_id})).length)return fail('Fixtures or play already prepared');
        const [from,to]=await Promise.all(fresh.map(t=>e.TournivalRegistration.filter({tournament_id:t.id,tenant_id:t.tenant_id},'-registered_at',500)));
        if(from.length>=500||to.length>=500)return fail('Registration reconciliation required');
        const reg=from.find((r:any)=>r.id===clean(body.registrationId,100));
        if(!reg||reg.registration_status!=='confirmed'||!['paid','not_required','simulated'].includes(reg.payment_status)||reg.checked_in_at)return fail('Only confirmed, unchecked-in players may transfer');
        if(to.some((r:any)=>r.registration_status!=='withdrawn'&&(r.player_id===reg.player_id||(reg.email&&clean(r.email,180).toLowerCase()===clean(reg.email,180).toLowerCase()))))return fail('Player already registered at destination');
        if((fresh[1].player_ids||[]).includes(reg.player_id))return fail('Player already on destination roster');
        const count=(rows:any[])=>rows.filter(r=>['confirmed','pending_payment'].includes(r.registration_status)).length;
        const capacity=Number(fresh[1].max_players||32);
        if(count(to)>=capacity||to.some((r:any)=>r.registration_status==='waitlisted'))return fail('Destination full or waitlist active');
        for(let i=0;i<2;i++)await e.Tournament.updateMany({id:fresh[i].id,tenant_id:tournament.tenant_id,tournival_reserved_count:null},{$set:{tournival_reserved_count:count(i?to:from)}});
        const q=(id:string)=>({id,tenant_id:tournament.tenant_id});
        const change=async(id:string,filter:any,update:any,reverse:any)=>{
          const result=await e.Tournament.updateMany({...q(id),...filter},update);
          if(result.updated!==1)throw Error('Tournament changed during transfer');
          undo.push(()=>e.Tournament.updateMany(q(id),reverse));
        };
        await change(target.id,{tournival_reserved_count:{$lt:capacity}},{$inc:{tournival_reserved_count:1},$addToSet:{player_ids:reg.player_id}},{$inc:{tournival_reserved_count:-1},$pull:{player_ids:reg.player_id}});
        const links=await e.TournivalAccessToken.filter({registration_id:reg.id,tournament_id:tournament.id,tenant_id:tournament.tenant_id},'-created_at',500);
        if(links.length>=500)throw Error('Too many access tokens');
        const moved=await e.TournivalRegistration.updateMany({id:reg.id,tournament_id:tournament.id,registration_status:'confirmed'},{$set:{tournament_id:target.id}});
        if(moved.updated!==1)throw Error('Registration changed during transfer');
        undo.push(()=>e.TournivalRegistration.update(reg.id,{tournament_id:tournament.id}));
        for(const link of links){
          await e.TournivalAccessToken.update(link.id,{tournament_id:target.id});
          undo.push(()=>e.TournivalAccessToken.update(link.id,{tournament_id:tournament.id}));
        }
        await change(tournament.id,{tournival_reserved_count:{$gt:0}},{$inc:{tournival_reserved_count:-1},$pull:{player_ids:reg.player_id}},{$inc:{tournival_reserved_count:1},$addToSet:{player_ids:reg.player_id}});
        await audit(base44,user,tournament,'tournival_registration_transferred',{registrationId:reg.id,playerId:reg.player_id,from:tournament.id,to:target.id,paymentStatus:reg.payment_status});
        await audit(base44,user,target,'tournival_registration_received',{registrationId:reg.id,from:tournament.id,to:target.id});
        return Response.json({success:true,message:'Player transferred; original payment and personal link retained'});
      }catch(error){
        let rollbackFailed=false;
        for(const reverse of undo.reverse())try{const result=await reverse();if(result?.updated===0)rollbackFailed=true;}catch{rollbackFailed=true;}
        if(rollbackFailed){await audit(base44,user,tournament,'tournival_transfer_reconciliation_required',{target:target.id,registrationId:body.registrationId});return fail('Transfer requires administrator reconciliation',500);}
        return fail('Transfer not completed; please refresh and retry');
      }finally{
        for(const id of locked)await e.Tournament.updateMany({id,tenant_id:tournament.tenant_id,tournival_registration_lock:lockId},{$set:{tournival_registration_lock:null}});
      }
    }
    if (action === 'tournival_manual_search' || action === 'tournival_manual_add') {
      if (String(tournament.format).toLowerCase() !== 'tournival' || !['Draft','Registration Open'].includes(tournament.status)) return Response.json({error:'Registration closed'},{status:409});
      const e=base44.asServiceRole.entities;
      if(action==='tournival_manual_search'){
        const q=clean(body.search,100).toLowerCase();
        if(q.length<2)return Response.json({success:true,players:[]});
        const players=await e.Player.filter({tenant_id:tournament.tenant_id},'-created_date',500);
        return Response.json({success:true,players:players.filter((p:any)=>p.status==='Active'&&[p.full_name,p.email].some(v=>String(v||'').toLowerCase().includes(q))).slice(0,30).map((p:any)=>({id:p.id,name:p.full_name,email:p.email}))});
      }
      const mode=clean(body.paymentMode,40),playerId=clean(body.playerId,120);
      if(mode!=='complimentary')return Response.json({error:'Select payment option'},{status:400});
      const player=(await e.Player.filter({id:playerId,tenant_id:tournament.tenant_id}))[0];
      if(!player||player.status!=='Active')return Response.json({error:'Active player required'},{status:400});
      const lockId=crypto.randomUUID();
      const lock=await e.Tournament.updateMany({id:tournament.id,tenant_id:tournament.tenant_id,tournival_registration_lock:null},{$set:{tournival_registration_lock:lockId}});
      if(lock.updated!==1)return Response.json({error:'Registration busy; retry shortly'},{status:409});
      try {
      const rows=await e.TournivalRegistration.filter({tournament_id:tournament.id,tenant_id:tournament.tenant_id},'-registered_at',500);
      const email=clean(player.email,180).toLowerCase();
      if(rows.some((r:any)=>r.registration_status!=='withdrawn'&&(r.player_id===playerId||(email&&clean(r.email,180).toLowerCase()===email))))return Response.json({error:'Player already registered'},{status:409});
      const active=rows.filter((r:any)=>['confirmed','pending_payment'].includes(r.registration_status)).length;
      const capacity=Number(tournament.max_players||32);
      if(rows.length>=500||active>=capacity||rows.some((r:any)=>r.registration_status==='waitlisted'))return Response.json({error:'No available place; review capacity or waitlist'},{status:409});
      await e.Tournament.updateMany({id:tournament.id,tenant_id:tournament.tenant_id,tournival_reserved_count:null},{$set:{tournival_reserved_count:active}});
      const claim=await e.Tournament.updateMany({id:tournament.id,tenant_id:tournament.tenant_id,tournival_reserved_count:{$lt:capacity}},{$inc:{tournival_reserved_count:1}});
      if(claim.updated!==1)return Response.json({error:'No available place'},{status:409});
      const now=new Date().toISOString(),fee=0,confirmed=true;
      let row:any;
      try{
        row=await e.TournivalRegistration.create({tenant_id:tournament.tenant_id,club_id:tournament.host_club_id||tournament.tenant_id,tournament_id:tournament.id,player_id:playerId,full_name:player.full_name,email,mobile:player.phone||'',registration_operation_id:crypto.randomUUID(),registration_status:confirmed?'confirmed':'pending_payment',payment_status:'not_required',payment_reference:'manual:'+mode,amount_due:fee,currency:tournament.event_currency||'EUR',registered_at:now,...(confirmed?{confirmed_at:now}:{})});
      }catch(error){await e.Tournament.updateMany({id:tournament.id,tenant_id:tournament.tenant_id,tournival_reserved_count:{$gt:0}},{$inc:{tournival_reserved_count:-1}});throw error;}
      if(confirmed)await e.Tournament.updateMany({id:tournament.id,tenant_id:tournament.tenant_id},{$addToSet:{player_ids:playerId}});
      const token='trp_'+Array.from(crypto.getRandomValues(new Uint8Array(24)),b=>b.toString(16).padStart(2,'0')).join('');
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),b=>b.toString(16).padStart(2,'0')).join('');
      await e.TournivalAccessToken.create({tenant_id:tournament.tenant_id,club_id:tournament.host_club_id||tournament.tenant_id,tournament_id:tournament.id,token_hash:hash,token_type:'player',player_id:playerId,registration_id:row.id,created_at:now,created_by_user_id:user.id});
      await audit(base44,user,tournament,'tournival_manual_registration',{registrationId:row.id,playerId,mode,fee});
      return Response.json({success:true,personalPath:'/tournival/player/'+token});
      } finally { await e.Tournament.updateMany({id:tournament.id,tenant_id:tournament.tenant_id,tournival_registration_lock:lockId},{$set:{tournival_registration_lock:null}}); }
    }
    if(action==='tournival_recover_unbilled'){
      if(body.registrationId!=='6b11e081f587f5f720c9c1f6'||tournament.id!=='6aff35b210d5c26f301c09cf'||user.role!=='admin'||String(tournament.format).toLowerCase()!=='tournival'||tournament.status!=='Registration Open')return Response.json({error:'Not authorised'},{status:403});
      const e=base44.asServiceRole.entities, fee=Number(tournament.event_fee_amount), currency=tournament.event_currency||'EUR';
      const fail=(error:string)=>Response.json({error},{status:409});
      if(!Number.isFinite(fee)||fee<=0)return fail('Invalid event fee');
      const lockId=crypto.randomUUID();
      const lock=await e.Tournament.updateMany({id:tournament.id,tenant_id:tournament.tenant_id,tournival_registration_lock:null},{$set:{tournival_registration_lock:lockId}});
      if(lock.updated!==1)return fail('Registration busy');
      try{
        const row=(await e.TournivalRegistration.filter({id:clean(body.registrationId,120),tenant_id:tournament.tenant_id,tournament_id:tournament.id}))[0];
        if(!row||row.rehearsal||row.checked_in_at||row.registration_status!=='confirmed'||row.payment_status!=='not_required'||row.amount_due!==0||row.payment_reference||row.payment_record_id)return fail('Not an unbilled registration');
        const prior=await e.PaymentRecord.filter({tenant_id:row.tenant_id,purpose_id:row.id,payment_type:'tournival_registration'});
        if(prior.length)return fail('Existing payment requires reconciliation');
        const person=(await e.Person.filter({tenant_id:row.tenant_id,primary_email:String(row.email||'').trim().toLowerCase()}))[0];
        const gateway=(await e.PaymentGatewayAccount.filter({tenant_id:row.tenant_id,club_id:row.club_id,provider:'sumup',status:'connected',is_default:true}))[0];
        const account=gateway?{provider:'sumup',merchantAccountId:gateway.merchant_account_id,credentialSecretName:gateway.credential_reference||'SUMUP_API_KEY',connectionMode:gateway.connection_mode||'api_key'}:null;
        if(!person||!account||!providerConfigured('sumup',account))return fail('Payment identity or gateway unavailable');
        const reference='RH-TRN-'+row.id;
        const payment=await e.PaymentRecord.create({tenant_id:row.tenant_id,club_id:row.club_id,person_id:person.id,purpose_type:'event',purpose_id:row.id,payment_type:'tournival_registration',amount:fee,currency,provider:'sumup',payment_method:'online',payment_status:'pending',provider_payment_reference:reference,provider_account_id:account.merchantAccountId});
        const checkout=await createCheckout({provider:'sumup',account,amount:fee,currency,reference,description:'Tournival: '+clean(tournament.name,75),redirectUrl:'https://rallyhub.ie',returnUrl:'https://rallyhub.ie/api/apps/6a01dc00702b7dd2a2978c28/functions/paymentGatewayWebhook?provider=sumup'});
        await e.PaymentRecord.update(payment.id,{provider_checkout_id:checkout.checkoutId,provider_checkout_url:checkout.checkoutUrl,provider_status:checkout.providerStatus,provider_account_id:checkout.merchantAccountId});
        const changed=await e.TournivalRegistration.updateMany({id:row.id,tenant_id:row.tenant_id,registration_status:'confirmed',payment_status:'not_required',amount_due:0},{$set:{registration_status:'pending_payment',payment_status:'pending',amount_due:fee,currency,payment_record_id:payment.id,confirmed_at:null}});
        if(changed.updated!==1)return fail('Checkout created; registration requires reconciliation');
        await e.Tournament.updateMany({id:tournament.id,tenant_id:tournament.tenant_id},{$pull:{player_ids:row.player_id}});
        await audit(base44,user,tournament,'tournival_unbilled_recovered',{registrationId:row.id,paymentId:payment.id,amount:fee});
        return Response.json({success:true,amount:fee,paymentId:payment.id});
      }finally{await e.Tournament.updateMany({id:tournament.id,tenant_id:tournament.tenant_id,tournival_registration_lock:lockId},{$set:{tournival_registration_lock:null}});}
    }
    if (action === 'tournival_payment_reminder') {
      if(String(tournament.format).toLowerCase()!=='tournival')return Response.json({error:'Not a Tournival'},{status:400});
      const e=base44.asServiceRole.entities;
      const conflict=(error:string)=>Response.json({error},{status:409});
      const lockId=crypto.randomUUID();
      const lock=await e.Tournament.updateMany({id:tournament.id,tenant_id:tournament.tenant_id,tournival_registration_lock:null},{$set:{tournival_registration_lock:lockId}});
      if(lock.updated!==1)return conflict('Registration is busy; retry shortly');
      try {
      const row=(await e.TournivalRegistration.filter({id:clean(body.registrationId,120),tenant_id:tournament.tenant_id,tournament_id:tournament.id}))[0];
      if(!row||row.registration_status!=='pending_payment'||!['pending','failed','expired'].includes(row.payment_status))return conflict('Registration is no longer awaiting payment; refresh');
      const payments=await e.PaymentRecord.filter({tenant_id:tournament.tenant_id,club_id:row.club_id,purpose_id:row.id,payment_type:'tournival_registration'});
      const originalPayment=payments.find((p:any)=>p.id===row.payment_record_id);
      if(!originalPayment||payments.some((p:any)=>p.payment_status==='paid'||!p.provider_checkout_id)||payments.some((p:any)=>p.id!==originalPayment.id&&!['failed','expired'].includes(p.payment_status)))return conflict('Payment history requires reconciliation');
      let payment=originalPayment;
      const gateway=(await e.PaymentGatewayAccount.filter({tenant_id:tournament.tenant_id,club_id:row.club_id,provider:'sumup',status:'connected',is_default:true},'-updated_date',5))[0];
      const account=gateway?{provider:'sumup',merchantAccountId:gateway.merchant_account_id,credentialSecretName:gateway.credential_reference||'SUMUP_API_KEY',connectionMode:gateway.connection_mode||'api_key'}:null;
      if(!account||payment.provider!=='sumup'||payment.provider_account_id!==account.merchantAccountId||Number(payment.amount)!==Number(row.amount_due)||payment.currency!==row.currency)return conflict('Payment account or amount requires reconciliation');
      const verified=await retrievePayment('sumup',payment.provider_checkout_id,account);
      if(verified.merchantAccountId!==account.merchantAccountId||Number(verified.raw?.amount)!==Number(row.amount_due)||verified.raw?.currency!==row.currency||!verified.raw?.status)return conflict('SumUp verification mismatch');
      if(verified.normalizedStatus==='paid'){
        await e.PaymentRecord.update(payment.id,{payment_status:'paid',provider_status:verified.providerStatus,provider_transaction_id:verified.transactionId,payment_date:new Date().toISOString().slice(0,10)});
        await e.TournivalRegistration.update(row.id,{payment_status:'paid',registration_status:'confirmed',confirmed_at:new Date().toISOString(),payment_reference:verified.transactionId||payment.provider_checkout_id});
        await e.Tournament.updateMany({id:tournament.id,tenant_id:tournament.tenant_id},{$addToSet:{player_ids:row.player_id}});
        return Response.json({success:true,alreadyPaid:true});
      }
      if(['failed','expired'].includes(verified.normalizedStatus)){
        await e.PaymentRecord.update(payment.id,{payment_status:'failed',provider_status:verified.providerStatus});
        const reference='RH-TRN-R-'+crypto.randomUUID();
        const replacement=await e.PaymentRecord.create({tenant_id:row.tenant_id,club_id:row.club_id,person_id:payment.person_id,purpose_type:'event',purpose_id:row.id,payment_type:'tournival_registration',amount:row.amount_due,currency:row.currency,provider:'sumup',payment_method:'online',payment_status:'pending',provider_payment_reference:reference,provider_account_id:account.merchantAccountId});
        await e.TournivalRegistration.update(row.id,{payment_record_id:replacement.id,payment_status:'pending'});
        const checkout=await createCheckout({provider:'sumup',account,amount:row.amount_due,currency:row.currency,reference,description:'Tournival: '+clean(tournament.name,75),redirectUrl:'https://rallyhub.ie',returnUrl:'https://rallyhub.ie/api/apps/6a01dc00702b7dd2a2978c28/functions/paymentGatewayWebhook?provider=sumup'});
        payment=await e.PaymentRecord.update(replacement.id,{provider_checkout_id:checkout.checkoutId,provider_checkout_url:checkout.checkoutUrl,provider_status:checkout.providerStatus});
      }else if(verified.normalizedStatus!=='pending')return conflict('SumUp status requires reconciliation');
      let url:URL;
      try{url=new URL(payment.provider_checkout_url);if(url.protocol!=='https:'||url.username||url.password||!(url.hostname==='sumup.com'||url.hostname.endsWith('.sumup.com')))throw Error('Invalid checkout');}catch{return conflict('SumUp payment link unavailable');}
      let mobile=clean(row.mobile,40).replace(/[^0-9]/g,'');
      if(mobile.startsWith('00'))mobile=mobile.slice(2);else if(mobile.startsWith('0'))mobile='353'+mobile.slice(1);
      if(!/^[1-9][0-9]{7,14}$/.test(mobile))mobile='';
      return Response.json({success:true,mobile,checkoutUrl:url.href,amount:payment.amount,currency:payment.currency,name:row.full_name});
      } finally { await e.Tournament.updateMany({id:tournament.id,tenant_id:tournament.tenant_id,tournival_registration_lock:lockId},{$set:{tournival_registration_lock:null}}); }
    }
    if (action === 'tournival_registrations') {
      if (String(tournament.format).toLowerCase() !== 'tournival')
        return Response.json({error:'Not a Tournival tournament'},{status:400});
      const registrations=await base44.asServiceRole.entities.TournivalRegistration.filter({
        tournament_id:tournament.id,tenant_id:tournament.tenant_id
      },'-registered_at',500);
      const canRefund=registrations.some((r:any)=>r.registration_status==='withdrawn'&&['paid','refunded'].includes(r.payment_status)&&r.payment_record_id)&&await canManageTournivalRefunds(base44,user,tournament);
      return Response.json({success:true,capacity:Number(tournament.max_players||32),registrations:(registrations||[]).map((r:any)=>({
        id:r.id,playerId:r.player_id,name:r.full_name,email:r.email,mobile:r.mobile,
        status:r.registration_status,paymentStatus:r.payment_status,
        paymentReference:r.payment_reference,amountDue:r.amount_due,waitlistPosition:r.waitlist_position||null,
        checkedIn:!!r.checked_in_at,registeredAt:r.registered_at,canRefund:!!(canRefund&&r.registration_status==='withdrawn'&&r.payment_status==='paid'&&r.payment_record_id),
        canReconcileRefund:!!(canRefund&&r.registration_status==='withdrawn'&&['paid','refunded'].includes(r.payment_status)&&r.payment_record_id)
      }))});
    }
    if (action === 'tournival_check_in_all') {
      if (String(tournament.format).toLowerCase() !== 'tournival')
        return Response.json({error:'Not a Tournival tournament'},{status:400});
      const ids=bulkRegistrationIds(body.registrationIds);
      if(!ids)return Response.json({error:'Invalid check-in list'},{status:400});
      const result=await saveBulkCheckIn(base44.asServiceRole.entities.TournivalRegistration,tournament,ids,new Date().toISOString());
      if(result.updated)await audit(base44,user,tournament,'tournival_check_in_all',{registrationIds:result.confirmedIds,updated:result.updated});
      return Response.json({success:true,confirmedIds:result.confirmedIds});
    }
    if (action === 'tournival_check_in') {
      if (String(tournament.format).toLowerCase() !== 'tournival')
        return Response.json({error:'Not a Tournival tournament'},{status:400});
      const registrationId=clean(body.registrationId,120);
      const rows=await base44.asServiceRole.entities.TournivalRegistration.filter({
        id:registrationId,tournament_id:tournament.id,tenant_id:tournament.tenant_id
      },'-registered_at',5);
      const row=rows?.[0];
      if(!row||row.registration_status!=='confirmed'||
        !['paid','not_required','simulated'].includes(row.payment_status))
        return Response.json({error:'Check-in requires a confirmed, payment-complete registration'},{status:409});
      const checkedIn=body.checkedIn!==false;
      if(!!row.checked_in_at===checkedIn)return Response.json({success:true,checkedIn});
      const changed=await base44.asServiceRole.entities.TournivalRegistration.updateMany({id:row.id,tournament_id:tournament.id,tenant_id:tournament.tenant_id,registration_status:'confirmed',payment_status:row.payment_status,checked_in_at:row.checked_in_at??null},{$set:{checked_in_at:checkedIn?new Date().toISOString():''}});
      if(changed.updated!==1){
        const current=(await base44.asServiceRole.entities.TournivalRegistration.filter({id:row.id,tournament_id:tournament.id,tenant_id:tournament.tenant_id}))[0];
        if(current?.registration_status==='confirmed'&&['paid','not_required','simulated'].includes(current.payment_status)&&!!current.checked_in_at===checkedIn)return Response.json({success:true,checkedIn});
        return Response.json({error:'Registration changed; refresh and retry'},{status:409});
      }
      await audit(base44,user,tournament,'tournival_check_in',{registrationId,checkedIn});
      return Response.json({success:true,checkedIn});
    }
    if (action === 'tournival_withdraw') {
      if (String(tournament.format).toLowerCase() !== 'tournival')
        return Response.json({error:'Not a Tournival tournament'},{status:400});
      const registrationId=clean(body.registrationId,120),reason=clean(body.reason,240);
      if(reason.length<3)return Response.json({error:'Withdrawal reason is required'},{status:400});
      const rows=await base44.asServiceRole.entities.TournivalRegistration.filter({
        id:registrationId,tournament_id:tournament.id,tenant_id:tournament.tenant_id
      },'-registered_at',5);
      const row=rows?.[0];
      if(!row)return Response.json({error:'Registration not found'},{status:404});
      if(row.registration_status==='withdrawn')return Response.json({success:true,duplicate:true});
      const withdrew=await base44.asServiceRole.entities.TournivalRegistration.updateMany({
        id:row.id,tenant_id:tournament.tenant_id,
        registration_status:row.registration_status
      },{$set:{registration_status:'withdrawn',checked_in_at:'',
        withdrawn_at:new Date().toISOString()}});
      if(withdrew.updated!==1)return Response.json({
        error:'Registration changed during withdrawal. Refresh before retrying.'
      },{status:409});
      // Release exactly one reserved capacity unit for a previously confirmed
      // or pending-payment registration, never for a waitlisted entry.
      if(['confirmed','pending_payment'].includes(row.registration_status)){
        const released=await base44.asServiceRole.entities.Tournament.updateMany({
          id:tournament.id,tenant_id:tournament.tenant_id,
          tournival_reserved_count:{$gt:0}
        },{$inc:{tournival_reserved_count:-1}});
        if(released.updated!==1)console.error('Tournival capacity counter requires reconciliation',tournament.id);
      }
      // Played matches are NEVER redrawn or deleted as a consequence.
      const sportingRows=await base44.asServiceRole.entities.TournivalSession.filter({tournament_id:tournament.id,tenant_id:tournament.tenant_id},'-created_at',2);
        if(sportingRows.length>1) return Response.json({error:'Duplicate sporting sessions'},{status:409});
        const raw=sportingRows[0]?.state_json||tournament.tournival_state;
      let state:any=null;
      try{state=await decodeSportState(raw)}catch{}
      if(!state?.rounds?.length){
        await base44.asServiceRole.entities.Tournament.updateMany({
          id:tournament.id,tenant_id:tournament.tenant_id
        },{$pull:{player_ids:row.player_id}});
      }
      await audit(base44,user,tournament,'tournival_withdrawal',{
        registrationId,playerId:row.player_id,reason,requiresRefund:row.payment_status==='paid'
      });
      return Response.json({success:true,requiresRefund:row.payment_status==='paid',
        message:'Registration withdrawn. Any payment refund must be reviewed separately.'});
    }

    if (action === 'tournival_capacity_audit' || action === 'tournival_reconcile_capacity') {
      if (String(tournament.format).toLowerCase() !== 'tournival')
        return Response.json({error:'Not a Tournival tournament'},{status:400});
      const registrations=await base44.asServiceRole.entities.TournivalRegistration.filter({
        tournament_id:tournament.id,tenant_id:tournament.tenant_id
      },'-registered_at',500);
      const active=registrations.filter((r:any)=>['confirmed','pending_payment'].includes(r.registration_status));
      const waiting=registrations.filter((r:any)=>r.registration_status==='waitlisted');
      const count=Number(tournament.tournival_reserved_count);
      const tickets=waiting.map((r:any)=>Number(r.waitlist_position));
      const duplicateTickets=tickets.length-new Set(tickets).size+
        tickets.filter(x=>!Number.isSafeInteger(x)||x<1).length;
      const report={active:active.length,waitlisted:waiting.length,
        reserved:Number.isFinite(count)?count:null,capacity:Number(tournament.max_players||32),
        duplicateWaitlistTickets:duplicateTickets,
        needsReconciliation:!Number.isFinite(count)||count!==active.length||duplicateTickets>0};
      if(action==='tournival_capacity_audit')return Response.json({success:true,report});
      // Freeze new registrations first. CAS prevents stale reconciliation writes.
      if(['Draft','Registration Open'].includes(tournament.status))
        return Response.json({error:'Close registration before capacity reconciliation'},{status:409});
      if(duplicateTickets)return Response.json({error:'Waitlist tickets require manual investigation'},{status:409});
      if(!Number.isFinite(Number(body.expectedReservedCount))||
        Number(body.expectedReservedCount)!==count)
        return Response.json({error:'Reservation count changed; rerun audit'},{status:409});
      const repaired=await base44.asServiceRole.entities.Tournament.updateMany({
        id:tournament.id,tenant_id:tournament.tenant_id,
        tournival_reserved_count:count
      },{$set:{tournival_reserved_count:active.length}});
      if(repaired.updated!==1)return Response.json({error:'Capacity changed during reconciliation'},{status:409});
      await audit(base44,user,tournament,'tournival_capacity_reconciled',{
        previous:count,reconciled:active.length
      });
      return Response.json({success:true,report:{...report,reserved:active.length,needsReconciliation:false}});
    }

    if (action === 'tournival_promote_waitlist') {
      if (String(tournament.format).toLowerCase()!=='tournival')
        return Response.json({error:'Not a Tournival tournament'},{status:400});
      if (!['Draft','Registration Open'].includes(tournament.status))
        return Response.json({error:'Promotion requires registration to be open and the sporting draw not started'},{status:409});
      const fee=Number(tournament.event_fee_amount||0);
      const paid=fee>0;
      let account:any=null;
      if(paid){
        const row=(await base44.asServiceRole.entities.PaymentGatewayAccount.filter({tenant_id:tournament.tenant_id,club_id:tournament.host_club_id,provider:'sumup',status:'connected',is_default:true},'-updated_date',5))?.[0];
        if(row)account={provider:'sumup',merchantAccountId:row.merchant_account_id||'',credentialSecretName:row.credential_reference||'SUMUP_API_KEY',connectionMode:row.connection_mode||'api_key'};
        if(!providerConfigured('sumup',account))return Response.json({error:'SumUp checkout unavailable'},{status:409});
      }
      const sessions=await base44.asServiceRole.entities.TournivalSession.filter({
        tournament_id:tournament.id,tenant_id:tournament.tenant_id
      },'-created_at',3);
      if((await Promise.all(sessions.map(async(x:any)=>{try{return (await decodeSportState(x.state_json||'{}')).rounds?.length>0}catch{return true}}))).some(Boolean))
        return Response.json({error:'Draw already exists; promotion would change the playing roster'},{status:409});
      const candidates=await base44.asServiceRole.entities.TournivalRegistration.filter({
        tournament_id:tournament.id,tenant_id:tournament.tenant_id,registration_status:'waitlisted'
      },'waitlist_position',500);
      candidates.sort((a:any,b:any)=>Number(a.waitlist_position||Infinity)-Number(b.waitlist_position||Infinity)
        ||String(a.registered_at||'').localeCompare(String(b.registered_at||'')));
      const earliest=candidates[0];
      if(!earliest)return Response.json({success:true,nothingToPromote:true});
      if(body.registrationId&&clean(body.registrationId,120)!==earliest.id)return Response.json({error:'Waiting list changed; refresh before offering a place'},{status:409});
      const person=paid?(await base44.asServiceRole.entities.Person.filter({tenant_id:tournament.tenant_id,primary_email:String(earliest.email||'').trim().toLowerCase()},'-updated_date',5))?.[0]:null;
      if(paid&&!person)return Response.json({error:'Player payment identity requires reconciliation'},{status:409});
      const capacity=Number(tournament.max_players||32);
      const claim=await base44.asServiceRole.entities.Tournament.updateMany({
        id:tournament.id,tenant_id:tournament.tenant_id,tournival_reserved_count:{$lt:capacity}
      },{$inc:{tournival_reserved_count:1}});
      if(claim.updated!==1)
        return Response.json({error:'No available capacity for promotion'},{status:409});
      const promote=await base44.asServiceRole.entities.TournivalRegistration.updateMany({
        id:earliest.id,tenant_id:tournament.tenant_id,registration_status:'waitlisted'
      },{$set:{
        registration_status:paid?'pending_payment':'confirmed',payment_status:paid?'pending':'not_required',
        amount_due:fee,currency:tournament.event_currency||'EUR',
        ...(paid?{}:{confirmed_at:new Date().toISOString()}),waitlist_position:earliest.waitlist_position
      }});
      if(promote.updated!==1){
        await base44.asServiceRole.entities.Tournament.updateMany({
          id:tournament.id,tenant_id:tournament.tenant_id,tournival_reserved_count:{$gt:0}
        },{$inc:{tournival_reserved_count:-1}});
        return Response.json({error:'Waitlist changed during promotion; refresh'},{status:409});
      }
      if(paid){
        try{
          const reference=`RH-TRN-${earliest.id}`.slice(0,64);
          const currency=tournament.event_currency||'EUR';
          const payment=await base44.asServiceRole.entities.PaymentRecord.create({tenant_id:tournament.tenant_id,club_id:earliest.club_id,person_id:person!.id,purpose_type:'event',purpose_id:earliest.id,payment_type:'tournival_registration',amount:fee,currency,provider:'sumup',payment_method:'online',payment_status:'pending',provider_payment_reference:reference});
          await base44.asServiceRole.entities.TournivalRegistration.update(earliest.id,{payment_record_id:payment.id});
          const checkout=await createCheckout({provider:'sumup',account,amount:fee,currency,reference,description:`Tournival: ${clean(tournament.name,75)}`,redirectUrl:'https://rallyhub.ie',returnUrl:'https://rallyhub.ie/api/apps/6a01dc00702b7dd2a2978c28/functions/paymentGatewayWebhook?provider=sumup'});
          await base44.asServiceRole.entities.PaymentRecord.update(payment.id,{provider_checkout_id:checkout.checkoutId,provider_checkout_url:checkout.checkoutUrl,provider_status:checkout.providerStatus,provider_account_id:checkout.merchantAccountId});
          const notice=await safelyQueueTournivalNotice(base44,{tenantId:tournament.tenant_id,clubId:earliest.club_id,eventId:tournament.id,sourceRecordId:'payment-required:'+earliest.id,operationId:'promoted:'+earliest.id,purpose:'tournival_payment_required',recipient:{id:earliest.id,name:earliest.full_name,email:earliest.email,mobile:earliest.mobile},fields:{FIRST_NAME:String(earliest.full_name||'Player').split(' ')[0],FULL_NAME:String(earliest.full_name||''),EVENT_NAME:String(tournament.name||''),PAYMENT_LINK:checkout.checkoutUrl,PAYMENT_STATUS:'Pending'}});
          return Response.json({success:true,registrationId:earliest.id,registrationStatus:'pending_payment',communicationQueued:notice.queued===true,needsCommunicationReview:(notice as any).needsCommunicationReview===true});
        }catch(error){
          console.warn('Promoted checkout requires reconciliation',earliest.id);
          return Response.json({success:false,registrationId:earliest.id,registrationStatus:'pending_payment',error:'Place held; checkout requires reconciliation. Do not promote again.'},{status:202});
        }
      }
      await base44.asServiceRole.entities.Tournament.updateMany({
        id:tournament.id,tenant_id:tournament.tenant_id
      },{$addToSet:{player_ids:earliest.player_id}});
      await audit(base44,user,tournament,'tournival_waitlist_promoted',{
        registrationId:earliest.id,waitlistPosition:earliest.waitlist_position
      });
      // A promotion requires a freshly issued opaque private player link.
      // Existing bearer tokens are hashed and cannot be reconstructed.
      const promotedBytes=crypto.getRandomValues(new Uint8Array(24));
      const promotedToken='trp_'+Array.from(promotedBytes,
        b=>b.toString(16).padStart(2,'0')).join('');
      const promotedDigest=await crypto.subtle.digest('SHA-256',
        new TextEncoder().encode(promotedToken));
      const promotedHash=Array.from(new Uint8Array(promotedDigest),
        b=>b.toString(16).padStart(2,'0')).join('');
      await base44.asServiceRole.entities.TournivalAccessToken.create({
        tenant_id:tournament.tenant_id,club_id:tournament.host_club_id||tournament.tenant_id,
        tournament_id:tournament.id,token_hash:promotedHash,token_type:'player',
        player_id:earliest.player_id,registration_id:earliest.id,
        created_at:new Date().toISOString(),created_by_user_id:user.id
      });
      const promotedNotice=await safelyQueueTournivalNotice(base44,{
        tenantId:tournament.tenant_id,clubId:tournament.host_club_id||tournament.tenant_id,
        eventId:tournament.id,sourceRecordId:'promoted:'+earliest.id,
        operationId:'promoted:'+earliest.id,purpose:'tournival_waitlist_promoted',
        recipient:{id:earliest.id,name:earliest.full_name,email:earliest.email,mobile:earliest.mobile},
        fields:{FIRST_NAME:String(earliest.full_name||'Player').split(' ')[0],
          EVENT_NAME:String(tournament.name||''),
          PLAYER_LINK:'https://rallyhub.ie/tournival/player/'+promotedToken}
      });
      return Response.json({success:true,registrationId:earliest.id,
        waitlistPosition:earliest.waitlist_position,playerId:earliest.player_id,
        communicationQueued:promotedNotice.queued===true,
        needsCommunicationReview:(promotedNotice as any).needsCommunicationReview===true});
    }

    if (action === 'register_player') {
      const fullName = clean(body.full_name, 120);
      const email = clean(body.email, 200).toLowerCase();
      const phone = clean(body.phone, 50);
      if (!fullName) return Response.json({ error: 'Player name is required' }, { status: 400 });

      let player:any = null;
      if (email) {
        const existing = await base44.asServiceRole.entities.Player.filter({ email, tenant_id: tournament.tenant_id });
        player = existing?.[0] || null;
      }
      if (!player) {
        player = await base44.asServiceRole.entities.Player.create({
          full_name: fullName,
          email: email || undefined,
          phone: phone || undefined,
          status: 'Active',
          tenant_id: tournament.tenant_id,
          club_id: tournament.host_club_id || undefined,
          relationship_type: 'guest',
          relationship_status: 'active',
        });
      }

      const current = Array.isArray(tournament.player_ids) ? tournament.player_ids : [];
      if (!current.includes(player.id)) {
        const next = [...current, player.id];
        if (next.length > 200) return Response.json({ error: 'Tournament roster limit reached' }, { status: 400 });
        await base44.asServiceRole.entities.Tournament.update(tournament.id, { player_ids: next });
        await audit(base44, user, tournament, 'legacy_tournament_player_added', { player_id: player.id, player_count: next.length });
      }
      return Response.json({ success: true, player: { id: player.id, full_name: player.full_name } });
    }

    if(action==='tournival_contacts'){if(String(tournament.format).toLowerCase()!=='tournival')return Response.json({error:'Invalid event'},{status:400});return Response.json({success:true,contacts:await eventContacts(base44.asServiceRole.entities,tournament)});}
    if(['tournival_host_candidates','tournival_roster_candidates','rehearsal_roster_candidates'].includes(action)){
      if(String(tournament.format).toLowerCase()!=='tournival'||!tournament.host_club_id)return Response.json({error:'Club Tournival required'},{status:400});
      const e=base44.asServiceRole.entities, scope={tenant_id:tournament.tenant_id,club_id:tournament.host_club_id};
      const readAll=async(entity:any,filter:any)=>{const rows:any[]=[];for(let skip=0;;skip+=200){const page=await entity.filter(filter,'id',200,skip);if(!page.length)return rows;if(page.some((p:any)=>rows.some(r=>r.id===p.id)))throw Error('Directory pagination returned duplicate records');rows.push(...page);if(page.length<200)return rows;}};
      const [players,members]=await Promise.all([readAll(e.Player,scope),readAll(e.ClubMembership,scope)]);
      const memberIds=new Set(members.filter(m=>!['inactive','former_member','archived','suspended'].includes(String(m.membership_status||'').toLowerCase())).map(m=>String(m.person_id)));
      const roster=new Set(tournament.player_ids||[]);
      const people=await readAll(e.Person,{tenant_id:tournament.tenant_id});
      const byId=new Map(people.map(p=>[String(p.id),p]));
      const candidates=new Map<string,any>();
      for(const p of players){
        if(String(p.status||'Active').toLowerCase()!=='active'||['archived','suspended'].includes(String(p.relationship_status||'').toLowerCase()))continue;
        if(!memberIds.has(String(p.person_id))&&(action!=='tournival_host_candidates'||!roster.has(p.id)))continue;
        const person=byId.get(String(p.person_id)), name=String(person?.full_name||p.full_name||'').trim();
        if(name&&!candidates.has(String(p.person_id||p.id)))candidates.set(String(p.person_id||p.id),{id:String(p.person_id||p.id),player_id:p.id,full_name:name});
      }
      for(const person of people)if(action==='tournival_host_candidates'&&memberIds.has(String(person.id))&&person.full_name&&!candidates.has(String(person.id)))candidates.set(String(person.id),{id:String(person.id),full_name:person.full_name});
      return Response.json({success:true,people:[...candidates.values()].sort((a,b)=>a.full_name.localeCompare(b.full_name))});
    }
    if(action==='appoint_tournival_host'){
      const e=base44.asServiceRole.entities;
      const person=(await e.Person.filter({id:body.personId,tenant_id:tournament.tenant_id}))[0];
      const members=await e.ClubMembership.filter({tenant_id:tournament.tenant_id,club_id:tournament.host_club_id,person_id:body.personId});
      if(!person||!members.some((m:any)=>!['inactive','former_member','archived','suspended'].includes(String(m.membership_status||'').toLowerCase())))return Response.json({error:'Active club membership required'},{status:403});
      const email=String(person.primary_email||'').trim().toLowerCase();
      const target=email?(await e.User.filter({email}))[0]:null;
      if(!target)return Response.json({error:'No linked RallyHub account for '+person.full_name},{status:409});
      const existing=await e.TournivalAccessToken.filter({tournament_id:tournament.id,tenant_id:tournament.tenant_id,token_type:'host_account',host_user_id:target.id});
      if(existing.some((l:any)=>!l.revoked_at&&Date.parse(l.expires_at)>Date.now()))return Response.json({success:true});
      const end=Date.parse(String(tournament.start_date).slice(0,10)+'T'+(tournament.event_end_time||'23:59')+':00Z');
      await e.TournivalAccessToken.create({tenant_id:tournament.tenant_id,club_id:tournament.host_club_id,tournament_id:tournament.id,token_type:'host_account',host_user_id:target.id,host_name:person.full_name,created_by_user_id:user.id,created_at:new Date().toISOString(),expires_at:new Date(Math.max(Date.now()+72*3600000,Number.isFinite(end)?end+12*3600000:0)).toISOString(),safety_reporting_enabled:true});
      return Response.json({success:true});
    }
    if (action === 'create_tournival_host_link') {
      if (String(tournament.format).toLowerCase() !== 'tournival')
        return Response.json({error:'Not a Tournival tournament'},{status:400});
      const hostName=clean(body.hostName,120);
      if(!hostName)return Response.json({error:'Host name required'},{status:400});
      const random=crypto.getRandomValues(new Uint8Array(24));
      const token='th_'+Array.from(random,b=>b.toString(16).padStart(2,'0')).join('');
      const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
      const tokenHash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
      const eventEnd=Date.parse(String(tournament.start_date).slice(0,10)+"T"+(tournament.event_end_time||"23:59")+":00Z");
      const expiresAt=new Date(Math.max(Date.now()+72*3600000,Number.isFinite(eventEnd)?eventEnd+12*3600000:0)).toISOString();
      await base44.asServiceRole.entities.TournivalAccessToken.create({
        tenant_id:tournament.tenant_id,club_id:tournament.host_club_id||tournament.tenant_id,
        tournament_id:tournament.id,token_hash:tokenHash,token_type:'host',host_name:hostName,safety_reporting_enabled:true,
        created_at:new Date().toISOString(),expires_at:expiresAt,created_by_user_id:user.id
      });
      await audit(base44,user,tournament,'tournival_delegated_host_link_created',{expiresAt});
      const hostEmail=clean(body.hostEmail,180).toLowerCase();
      if(hostEmail&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(hostEmail)){
        await safelyQueueTournivalNotice(base44,{
          tenantId:tournament.tenant_id,clubId:tournament.host_club_id||tournament.tenant_id,
          eventId:tournament.id,sourceRecordId:'host:'+hostEmail,operationId:'host:'+expiresAt,
          purpose:'tournival_host_invite',
          recipient:{id:'host:'+hostEmail,name:clean(body.hostName,120)||'Host',email:hostEmail},
          fields:{FIRST_NAME:(clean(body.hostName,120)||'Host').split(' ')[0],
            EVENT_NAME:String(tournament.name||''),
            HOST_LINK:'https://rallyhub.ie/tournival/host/'+token}
        });
      }
      return Response.json({success:true,path:`/tournival/host/${token}`,expiresAt});
    }
    if(action==='list_tournival_host_links'){
 const links=await base44.asServiceRole.entities.TournivalAccessToken.filter({tournament_id:tournament.id,tenant_id:tournament.tenant_id,},'-created_at',100);
 return Response.json({success:true,hosts:links.filter((l:any)=>['host','host_account'].includes(l.token_type)).map((l:any)=>({id:l.id,name:l.host_name||'Unnamed legacy host',expiresAt:l.expires_at,revokedAt:l.revoked_at}))});
 }
    if (action === 'revoke_tournival_host_links') {
      if(String(tournament.format).toLowerCase()!=='tournival')
        return Response.json({error:'Not a Tournival tournament'},{status:400});
      const links=await base44.asServiceRole.entities.TournivalAccessToken.filter({
        tournament_id:tournament.id,tenant_id:tournament.tenant_id
      },'-created_at',100);
      const now=new Date().toISOString();
      const targets=(links||[]).filter((link:any)=>['host','host_account'].includes(link.token_type)&&!link.revoked_at&&(!body.hostLinkId||link.id===body.hostLinkId));
      if(body.hostLinkId&&!targets.length)return Response.json({error:'Active host link not found'},{status:404});
      for(const link of targets)await base44.asServiceRole.entities.TournivalAccessToken.update(link.id,{revoked_at:now});
      await audit(base44,user,tournament,'tournival_delegated_host_links_revoked',{count:targets.length});
      return Response.json({success:true,revoked:targets.length});
    }

    // Fee is an event setting, not a sporting-state mutation. Lock it as soon as
    // someone registers so existing payment offers can never change price.
    if (action === 'set_tournival_entry_fee') {
      if (String(tournament.format).toLowerCase() !== 'tournival')
        return Response.json({error:'Not a Tournival tournament'},{status:400});
      const raw=body.amount;
      const amount=typeof raw==='number'?raw:NaN;
      if(!Number.isFinite(amount)||amount<0||amount>10000||
         Math.round(amount*100)!==amount*100)
        return Response.json({error:'Enter a fee between €0 and €10,000, with no more than two decimal places.'},{status:400});
      if(body.currency !== 'EUR')
        return Response.json({error:'Only EUR event fees are currently supported.'},{status:400});
      if(!['Draft','Registration Open'].includes(tournament.status))
        return Response.json({error:'Entry fees cannot change after the event begins.'},{status:409});
      const registrations=await base44.asServiceRole.entities.TournivalRegistration.filter({
        tournament_id:tournament.id,tenant_id:tournament.tenant_id
      },'-created_date',1);
      if(registrations?.length)
        return Response.json({error:'Entry fee is locked after the first registration; reconcile refunds and offers before changing it.'},{status:409});
      // Restrict commercial event settings to tenant / club admins rather than
      // allowing a delegated event host to change what players are charged.
      if(user.role!=='admin'){
        const tenantGrants=await base44.asServiceRole.entities.TenantUserAccess.filter({
          tenant_id:tournament.tenant_id,user_id:user.id,status:'active'
        });
        const clubGrants=tournament.host_club_id?
          await base44.asServiceRole.entities.ClubUserAccess.filter({
            tenant_id:tournament.tenant_id,club_id:tournament.host_club_id,user_id:user.id,status:'active'
          }):[];
        if(!(tenantGrants||[]).some((g:any)=>activeNow(g)&&['owner','admin'].includes(g.role)) &&
           !(clubGrants||[]).some((g:any)=>activeNow(g)&&g.permission_bundle==='club_admin'))
          return Response.json({error:'Only club or tenant administrators may change event fees.'},{status:403});
      }
      const prior=Number(tournament.event_fee_amount||0);
      const updated=await base44.asServiceRole.entities.Tournament.updateMany({
        id:tournament.id,tenant_id:tournament.tenant_id,
        event_fee_amount:tournament.event_fee_amount??null
      },{$set:{event_fee_amount:amount,event_currency:'EUR',
        event_fee_text:amount===0?'Free':new Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR'}).format(amount)}});
      if(updated.updated!==1)return Response.json({error:'Tournament fee changed concurrently. Refresh and retry.'},{status:409});
      await audit(base44,user,tournament,'tournival_entry_fee_set',{previousAmount:prior,amount,currency:'EUR'});
      return Response.json({success:true,amount,currency:'EUR'});
    }

    if(action==='preview_tournival_refund_notice'||action==='queue_tournival_refund_notice'){
      const preview=action==='preview_tournival_refund_notice';
      if(body.rehearsal||body.rehearsalEventId||String(tournament.format).toLowerCase()!=='tournival'||!await canManageTournivalRefunds(base44,user,tournament))
        return Response.json({error:'Refund confirmation requires a live Tournival and club or tenant administrator'},{status:403});
      const fail=(error:string)=>Response.json({error},{status:409});
      try{
        const e=base44.asServiceRole.entities;
        const scope={tenant_id:tournament.tenant_id,club_id:tournament.host_club_id};
        const reg=(await e.TournivalRegistration.filter({...scope,id:clean(body.registrationId,120),tournament_id:tournament.id,registration_status:'withdrawn',payment_status:'refunded'},'-registered_at',1))[0];
        if(!reg?.payment_record_id)return fail('Reconcile the refund before reviewing the email');
        const [payments,refunds,clubs]=await Promise.all([
          e.PaymentRecord.filter({...scope,id:reg.payment_record_id,purpose_type:'event',purpose_id:reg.id,payment_type:'tournival_registration',payment_status:'refunded'},'-created_date',1),
          e.PaymentRefund.filter({...scope,payment_record_id:reg.payment_record_id,purpose_id:reg.id,status:'succeeded'},'-completed_at',2),
          e.Club.filter({id:tournament.host_club_id,tenant_id:tournament.tenant_id},'-updated_date',1)
        ]);
        const p=payments[0],r=refunds[0],club=clubs[0],to=String(reg.email||'').trim().toLowerCase();
        if(!p||!r||refunds.length!==1||!club?.name||r.source_system!=='rallyhub_sumup_external'||r.provider!=='sumup'||
           r.provider_transaction_id!==p.provider_transaction_id||r.provider_account_id!==p.provider_account_id||
           !r.provider_refund_id||p.currency!=='EUR'||r.currency!==p.currency||!(Number(p.amount)>0)||
           Number(r.amount)!==Number(p.amount)||Number(p.amount_refunded)!==Number(p.amount)||
           !Number.isFinite(Date.parse(r.completed_at))||!to)return fail('Exactly one matched and successful external SumUp refund is required');
        const details={tenantId:tournament.tenant_id,clubId:tournament.host_club_id,eventId:tournament.id,
          sourceRecordId:'refund:'+reg.id,operationId:'refund:'+r.id,purpose:'tournival_refund_confirmed',channel:'email',deliveryVersion:1,
          recipient:{id:reg.id,personId:p.person_id||undefined,name:reg.full_name,email:to},
          fields:{FIRST_NAME:String(reg.full_name||'Player').split(' ')[0],EVENT_NAME:String(tournament.name||''),
            REFUND_AMOUNT:new Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR'}).format(Number(r.amount)),
            PAYMENT_REFERENCE:String(p.provider_payment_reference||''),REFUND_DATE:new Intl.DateTimeFormat('en-IE',{day:'numeric',month:'long',year:'numeric',timeZone:'Europe/Dublin'}).format(new Date(r.completed_at)),
            ORGANISER_NAME:club.name,CLUB_NAME:club.name}};
        const rendered=await resolveApprovedTournivalTemplate(base44,details);
        const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([details.sourceRecordId,details.operationId,to,rendered])));
        const reviewKey=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('');
        if(preview)return Response.json({success:true,reviewKey,to,subject:rendered.subject,text:rendered.text,html:rendered.html});
        if(body.confirmQueue!==true||body.reviewKey!==reviewKey)return fail('Refund email changed. Preview the exact recipient and message again.');
        const outcome=await queueTournivalCommunication(base44,{...details,rendered});
        return Response.json({success:true,...outcome,emailSent:false});
      }catch(err:any){return fail(err?.message||'Cannot prepare refund email. Nothing was sent.');}
    }

    if(action==='preview_tournival_external_refund'||action==='reconcile_tournival_external_refund'){
      const preview=action==='preview_tournival_external_refund';
      if(body.rehearsal||body.rehearsalEventId||String(tournament.format).toLowerCase()!=='tournival'||!await canManageTournivalRefunds(base44,user,tournament))
        return Response.json({error:'Refund reconciliation requires a live Tournival and club or tenant administrator'},{status:403});
      const fail=(error:string)=>Response.json({error},{status:409});
      const e=base44.asServiceRole.entities;
      const scope={tenant_id:tournament.tenant_id,club_id:tournament.host_club_id};
      const reg=(await e.TournivalRegistration.filter({...scope,id:clean(body.registrationId,120),tournament_id:tournament.id},'-registered_at',1))[0];
      if(!reg||reg.registration_status!=='withdrawn'||!['paid','refunded'].includes(reg.payment_status)||!reg.payment_record_id)
        return fail('Only a matching withdrawn registration can be reconciled');
      const payment=(await e.PaymentRecord.filter({...scope,id:reg.payment_record_id,purpose_type:'event',purpose_id:reg.id,payment_type:'tournival_registration'},'-created_date',1))[0];
      if(!payment||payment.provider!=='sumup'||!payment.provider_transaction_id||payment.currency!=='EUR'||
         !['paid','refunded'].includes(payment.payment_status)||!(Number(payment.amount)>0))return fail('Matching SumUp payment is not available');
      const accountRow=(await e.PaymentGatewayAccount.filter({...scope,provider:'sumup',merchant_account_id:payment.provider_account_id,status:'connected'},'-updated_date',1))[0];
      if(!accountRow?.merchant_account_id)return fail('Original SumUp merchant account is not available');
      const account={provider:'sumup',merchantAccountId:accountRow.merchant_account_id,
        credentialSecretName:accountRow.credential_reference||'SUMUP_API_KEY',connectionMode:accountRow.connection_mode||'api_key'};
      const transaction=await retrieveSumUpTransaction(payment.provider_transaction_id,account);
      const {event,reason}=inspectFullSumUpRefund(transaction,payment,account.merchantAccountId);
      if(!event)return fail('SumUp does not show one successful full refund for this exact payment. Check: '+reason);
      const {receipt,requestScope}=await retrieveSumUpRefundReceipt(payment.provider_transaction_id,event.id,account);
      const {proof,reason:receiptReason}=inspectSumUpRefundReceipt(receipt,event,payment,account.merchantAccountId,requestScope);
      if(!proof)return fail('The SumUp receipt could not confirm the event, payment, and full amount. Check: '+receiptReason);
      if(preview)return Response.json({success:true,amount:Number(payment.amount),currency:payment.currency,...proof});
      if(body.confirmReconciliation!==true||body.expectedReceiptNumber!==proof.receiptNumber||body.expectedRefundEventId!==String(event.id))
        return fail('Review and explicitly confirm the verified SumUp receipt before recording it');
      try{
        const result=await settleExternalTournivalRefund(e,{scope,tournamentId:tournament.id,reg,payment,proof,userId:user.id});
        return Response.json({success:true,amount:Number(payment.amount),...proof,...result,emailSent:false});
      }catch(err:any){return fail(err?.message||'Reconciliation interrupted; refresh and review the same SumUp receipt again');}
    }

    // Owner-approved, full-value Tournival online refund. The duplicate/processing
    // claim happens BEFORE any external SumUp API call. Refunded registration
    // vacates its reserved place; no automated waitlist promotion is invented.
    if(action==='refund_tournival_registration'||action==='preview_tournival_refund'){
      const preview=action==='preview_tournival_refund';
      if(body.rehearsal||body.rehearsalEventId)return Response.json({error:'No refunds in rehearsal'},{status:403});
      if(String(tournament.format).toLowerCase()!=='tournival')
        return Response.json({error:'Not a Tournival tournament'},{status:400});
      if(!preview&&(body.confirmRefund!==true||clean(body.reason,500).length<5))
        return Response.json({error:'Explicit refund confirmation and a reason are required'},{status:400});
      // A delegated host cannot move club money. The same commercial admin
      // permission rules used for the event entry fee apply.
      if(!await canManageTournivalRefunds(base44,user,tournament))return Response.json({error:'Only club/tenant administrators can refund payments'},{status:403});
      const regId=clean(body.registrationId,120);
      const registrations=await base44.asServiceRole.entities.TournivalRegistration.filter({
        id:regId,tournament_id:tournament.id,tenant_id:tournament.tenant_id,
        club_id:tournament.host_club_id
      },'-registered_at',1);
      const reg=registrations?.[0];
      if(!reg||!['confirmed','withdrawn'].includes(reg.registration_status)||reg.payment_status!=='paid')
        return Response.json({error:'Only a verified paid registration can be refunded'},{status:409});
      const payments=await base44.asServiceRole.entities.PaymentRecord.filter({
        id:reg.payment_record_id,tenant_id:tournament.tenant_id,
        club_id:tournament.host_club_id,purpose_type:'event',
        purpose_id:reg.id,payment_type:'tournival_registration'
      },'-created_date',1);
      const payment=payments?.[0];
      if(!payment||payment.payment_status!=='paid'||payment.provider!=='sumup'||
         !payment.provider_transaction_id||!payment.provider_checkout_id||
         payment.currency!=='EUR'||Number(payment.amount_refunded||0)!==0||!Number.isFinite(Number(payment.amount))||
         Number(payment.amount)<=0||Number(payment.amount)>10000)
        return Response.json({error:'Verified eligible SumUp payment not found'},{status:409});
      const accounts=await base44.asServiceRole.entities.PaymentGatewayAccount.filter({
        tenant_id:tournament.tenant_id,club_id:tournament.host_club_id,
        provider:'sumup',status:'connected',is_default:true
      },'-updated_date',5);
      const gateway=accounts?.[0];
      if(!gateway||String(gateway.merchant_account_id)!==String(payment.provider_account_id))
        return Response.json({error:'SumUp merchant account mismatch; refund blocked'},{status:409});
      const account={provider:'sumup',merchantAccountId:gateway.merchant_account_id,
        credentialSecretName:gateway.credential_reference||'SUMUP_API_KEY',
        connectionMode:gateway.connection_mode||'api_key'};
      // Confirm the provider still recognises the original transaction and merchant.
      const provider=await retrievePayment('sumup',payment.provider_checkout_id,account);
      if(provider.transactionId!==payment.provider_transaction_id||
         provider.merchantAccountId!==gateway.merchant_account_id||
         !['paid','refunded'].includes(provider.normalizedStatus))
        return Response.json({error:'SumUp refund preflight mismatch; reconcile provider first'},{status:409});
      if(provider.normalizedStatus==='refunded')
        return Response.json({error:'SumUp already reports a refund; reconcile without another refund request'},{status:409});
      const previous=await base44.asServiceRole.entities.PaymentRefund.filter({
        payment_record_id:payment.id,tenant_id:tournament.tenant_id
      },'-requested_at',30);
      if((previous||[]).some((r:any)=>['processing','succeeded','pending','unknown'].includes(r.status)))
        return Response.json({error:'A refund is already processing or completed. Do not retry'},{status:409});
      const transaction=await retrieveSumUpTransaction(payment.provider_transaction_id,account);
      if(!isUnrefundedSumUpTransaction(transaction,payment,gateway.merchant_account_id))
        return Response.json({error:'SumUp reports a refund, pending refund, or payment mismatch. Reconcile in SumUp; do not retry.'},{status:409});
      if(preview)return Response.json({success:true,amount:Number(payment.amount),currency:'EUR'});
      if(body.expectedAmount!==Number(payment.amount))
        return Response.json({error:'The verified refund amount changed. Preview it again before confirming.'},{status:409});
      const now=new Date().toISOString();
      // Payment status CAS blocks concurrent refund requests across two operators.
      const claim=await base44.asServiceRole.entities.PaymentRecord.updateMany({
        id:payment.id,tenant_id:tournament.tenant_id,payment_status:'paid',external_refund_reconcile_lock_until:null
      },{$set:{payment_status:'refund_pending'}});
      if(claim.updated!==1)return Response.json({error:'Refund already claimed or payment status changed'},{status:409});
      let refund:any;
      try{
        refund=await base44.asServiceRole.entities.PaymentRefund.create({
          tenant_id:tournament.tenant_id,club_id:tournament.host_club_id,
          payment_record_id:payment.id,person_id:payment.person_id||'',
          purpose_type:'event',purpose_id:reg.id,provider:'sumup',
          provider_account_id:gateway.merchant_account_id,
          provider_transaction_id:payment.provider_transaction_id,
          amount:Number(payment.amount),currency:'EUR',
          status:'processing',reason:clean(body.reason,500),
          requested_by_user_id:user.id,requested_at:now,
          source_system:'rallyhub_tournival'
        });
      }catch(e){
        // Claim is deliberately not released on an ambiguous database error.
        return Response.json({error:'Refund claim requires manual reconciliation; no retry'},{status:503});
      }
      let confirmed:any;
      try{
        confirmed=await refundPayment({
          provider:'sumup',account,transactionId:payment.provider_transaction_id,currency:'EUR'
        });
      }catch(e:any){
        // Provider outcome can be unknown even if the HTTP request failed.
        await base44.asServiceRole.entities.PaymentRefund.update(refund.id,{
          status:'processing',failure_message:clean(e?.message||'Provider outcome unverified',300),
          completed_at:new Date().toISOString()
        });
        return Response.json({error:'Refund outcome unverified with SumUp. Check merchant dashboard before retrying',
          refundId:refund.id},{status:502});
      }
      const completedAt=new Date().toISOString();
      await base44.asServiceRole.entities.PaymentRefund.update(refund.id,{
        status:'succeeded',provider_refund_id:confirmed.refundId||'',
        provider_status:confirmed.providerStatus||'REFUNDED',completed_at:completedAt
      });
      await base44.asServiceRole.entities.PaymentRecord.update(payment.id,{
        payment_status:'refunded',provider_status:confirmed.providerStatus||'REFUNDED',
        amount_refunded:Number(payment.amount),last_refund_at:completedAt
      });
      await applyTournivalRefundToRegistration(base44.asServiceRole.entities,reg,tournament,completedAt);
      const club=(await base44.asServiceRole.entities.Club.filter({
        id:tournament.host_club_id,tenant_id:tournament.tenant_id
      },'-updated_date',1))?.[0];
      const amountLabel=new Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR'}).format(Number(payment.amount));
      const notice=await safelyQueueTournivalNotice(base44,{
        tenantId:tournament.tenant_id,clubId:tournament.host_club_id,
        eventId:tournament.id,sourceRecordId:'refund:'+reg.id,
        operationId:'refund:'+refund.id,purpose:'tournival_refund_confirmed',
        recipient:{id:reg.id,name:reg.full_name,email:reg.email,mobile:reg.mobile},
        fields:{FIRST_NAME:String(reg.full_name||'Player').split(' ')[0],
          EVENT_NAME:String(tournament.name||''),REFUND_AMOUNT:amountLabel,
          PAYMENT_REFERENCE:String(payment.provider_payment_reference||''),
          REFUND_DATE:new Intl.DateTimeFormat('en-IE',{day:'numeric',month:'long',year:'numeric',
            timeZone:'Europe/Dublin'}).format(new Date(completedAt)),
          ORGANISER_NAME:club?.name||'Your tournament organiser',
          CLUB_NAME:club?.name||'The organising club'}
      });
      await audit(base44,user,tournament,'tournival_sumup_full_refund',{
        registrationId:reg.id,paymentId:payment.id,refundId:refund.id,
        amount:Number(payment.amount),noticeSent:(notice as {automaticallySent?:boolean}).automaticallySent===true
      });
      return Response.json({success:true,refundId:refund.id,amount:Number(payment.amount),
        paymentStatus:'refunded',registrationStatus:'withdrawn',
        emailSent:(notice as {automaticallySent?:boolean}).automaticallySent===true,
        emailNeedsReview:(notice as {automaticallySent?:boolean}).automaticallySent!==true});
    }

    // Issue an opaque, revocable registration link. Only the SHA-256 digest is stored.
    if (action === 'create_tournival_registration_link') {
      if (String(tournament.format).toLowerCase() !== 'tournival')
        return Response.json({ error:'Not a Tournival tournament' }, { status:400 });
      const random = crypto.getRandomValues(new Uint8Array(24));
      const token='trn_'+Array.from(random,b=>b.toString(16).padStart(2,'0')).join('');
      const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
      const tokenHash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
      const expiresAt=new Date(Date.now()+1000*60*60*24*30).toISOString();
      await base44.asServiceRole.entities.TournivalAccessToken.create({
        tenant_id:tournament.tenant_id,club_id:tournament.host_club_id||tournament.tenant_id,
        tournament_id:tournament.id,token_hash:tokenHash,token_type:'registration',
        created_at:new Date().toISOString(),expires_at:expiresAt,created_by_user_id:user.id
      });
      await audit(base44,user,tournament,'tournival_registration_link_created',{expiresAt});
      return Response.json({success:true,path:`/tournival/register/${token}`,expiresAt});
    }

    // Independent Tournival transport; never writes the KOTC sporting state.
    // The existing manager's authenticated access checks apply above.
    if(action==='tournival_results_notice'){
      const notice=await runTournivalResultsNotice(base44,tournament,body.resultsRevision);
      return Response.json(notice.body,{status:notice.status});
    }

    if (action === 'update_tournival') {
      if (String(tournament.format).toLowerCase() !== 'tournival') {
        return Response.json({ error: 'Not a Tournival tournament' }, { status: 400 });
      }
      if (typeof body.tournival_state !== 'string' || body.tournival_state.length > 1_000_000) {
        return Response.json({ error: 'Invalid Tournival state payload' }, { status: 400 });
      }
      let next:any;
      try { next = JSON.parse(body.tournival_state); }
      catch { return Response.json({ error: 'Invalid Tournival JSON' }, { status: 400 }); }
      if (!next || typeof next !== 'object' || !Array.isArray(next.rounds) ||
          !Number.isInteger(next.numRounds) || next.numRounds < 2 || next.numRounds > 6 ||
          !Number.isInteger(next.numCourts) || next.numCourts < 1 || next.numCourts > 16) {
        return Response.json({ error: 'Invalid Tournival sporting configuration' }, { status: 400 });
      }
      const sessions=await base44.asServiceRole.entities.TournivalSession.filter({
        tournament_id:tournament.id,tenant_id:tournament.tenant_id
      },'-created_at',5);
      if(sessions?.length>1)return Response.json({error:'Multiple Tournival sessions; no updates accepted'},{status:409});
      const session=sessions?.[0];
      const currentRaw = session?.state_json || tournament.tournival_state;
      const current = currentRaw ? await decodeSportState(currentRaw) : null;
      const expectedRevision = Number(body.expectedRevision);
      const operationId = clean(body.operationId,120);
      if (!Number.isInteger(expectedRevision) || expectedRevision < 0 || !operationId) {
        return Response.json({ error: 'Tournival revision and operation ID required' }, { status: 400 });
      }
      if (current?.lastOperationId === operationId) {
        if(JSON.stringify(current).length<=15000&&tournament.tournival_state!==JSON.stringify(current)){
          await base44.asServiceRole.entities.Tournament.update(tournament.id,{
            tournival_state:JSON.stringify(current)
          });
        }
        return Response.json({success:true,duplicate:true,revision:current.revision||0,
          resultsNoticePending:hasFreshTournivalResultsTrigger(current,current.revision,Date.now())});
      }
      if (Number(current?.revision || 0) !== expectedRevision) {
        return Response.json({ error: 'Stale Tournival state. Refresh and reconcile before retrying.', currentRevision: current?.revision || 0 }, { status: 409 });
      }
      const eligibleIds=new Set(tournament.player_ids||[]);
      const additions=(next.playerIds||[]).filter((id:string)=>!eligibleIds.has(id));
      if(additions.length){
        if(!clean(body.correctionReason,500).startsWith('Roster substitution: '))return Response.json({error:'New sporting roster player requires a substitution'},{status:409});
        for(const id of additions){
          const p=await base44.asServiceRole.entities.Player.get(id);
          if(!p||p.tenant_id!==tournament.tenant_id||p.club_id!==tournament.host_club_id||String(p.status||'').toLowerCase()!=='active')return Response.json({error:'Replacement must be an active club player'},{status:409});
          const memberships=await base44.asServiceRole.entities.ClubMembership.filter({tenant_id:tournament.tenant_id,club_id:tournament.host_club_id,person_id:p.person_id});
          if(!memberships.some((m:any)=>!['inactive','former_member','archived','suspended'].includes(String(m.membership_status||'').toLowerCase())))return Response.json({error:'Replacement must be a club member'},{status:409});
          eligibleIds.add(id);
        }
      }
      const transition=validateTournivalStateTransition(current,next,{
        playerIds:[...eligibleIds].filter((id):id is string=>typeof id==='string'),
        correctionReason:clean(body.correctionReason,500)
      });
      if(!transition.valid)return Response.json({error:(transition as any).error},{status:409});
      next.revision = expectedRevision + 1;
      next.lastOperationId = operationId;

      if (current?.rounds?.length && JSON.stringify(next.rounds) !== JSON.stringify(current.rounds)) {
        const recorded = Object.values(current.results || {}).some((round:any) => Object.keys(round || {}).length);
        if(recorded){
          const priorMatches=current.matches||[],nextMatches=next.matches||[];
          const safeSubstitution=clean(body.correctionReason,500).startsWith('Roster substitution: ')&&priorMatches.length>0&&priorMatches.length===nextMatches.length&&current.rounds.length===next.rounds.length&&current.rounds.every((r:any,i:number)=>r.courts.length===next.rounds[i].courts.length&&r.courts.every((c:any,j:number)=>{
            const old=priorMatches.find((m:any)=>m.round===r.roundNumber&&m.order===j),updated=nextMatches.find((m:any)=>m.id===old?.id),nc=next.rounds[i].courts[j];
            if(!old||!updated)return false;
            if(old.status!=='waiting')return JSON.stringify(old)===JSON.stringify(updated)&&JSON.stringify(c)===JSON.stringify(nc);
            return updated.status==='waiting'&&JSON.stringify(nc.teamA)===JSON.stringify(updated.teamA)&&JSON.stringify(nc.teamB)===JSON.stringify(updated.teamB);
          }));
          if(!safeSubstitution)return Response.json({error:'Draw cannot be replaced after results are recorded'},{status:409});
        }
      }
      const permittedStatus = ['Draft', 'Registration Open', 'In Progress', 'Completed', 'Cancelled'];
      const mappedStatus = body.status === 'Group Complete' ? 'In Progress' : body.status;
      if (mappedStatus !== undefined && !permittedStatus.includes(mappedStatus)) {
        return Response.json({ error: 'Invalid tournament status' }, { status: 400 });
      }
      const now=new Date().toISOString();
      const resultsNoticePending=initialiseTournivalResultsTrigger(current,next,now);
      if(session){
        const saved=await base44.asServiceRole.entities.TournivalSession.updateMany({
          id:session.id,tenant_id:tournament.tenant_id,state_revision:expectedRevision
        },{$set:{
          state_json:await encodeSportState(next),state_revision:next.revision,
          last_operation_id:operationId,updated_at:now,
          status:mappedStatus||session.status||'draft'
        }});
        if(saved.updated!==1)return Response.json({
          error:'Another host saved this revision first; refresh and retry',
          currentRevision:expectedRevision
        },{status:409});
      }else{
        await base44.asServiceRole.entities.TournivalSession.create({
          tenant_id:tournament.tenant_id,club_id:tournament.host_club_id||tournament.tenant_id,
          tournament_id:tournament.id,status:mappedStatus||'draft',rehearsal:false,
          num_courts:next.numCourts,qualification_rounds:next.numRounds,
          scoring_format:next.matchFormat,venue_minutes:next.venueMinutes||120,
          match_minutes:next.matchMinutes||18,changeover_minutes:next.changeoverMinutes||3,
          capacity:tournament.max_players||32,registration_fee:tournament.event_fee_amount||0,
          dupr_enabled:!!next.duprEnabled,
          state_json:await encodeSportState(next),state_revision:next.revision,
          last_operation_id:operationId,created_at:now,updated_at:now
        });
      }
      // Backwards-compatible projection only. TournivalSession is the
      // authoritative sporting record; a failed projection can be repaired.
      await base44.asServiceRole.entities.Tournament.update(tournament.id, {
        ...(JSON.stringify(next).length<=15000?{tournival_state:JSON.stringify(next)}:{}),
        ...(additions.length?{player_ids:[...eligibleIds]}:{}),
        ...(mappedStatus === undefined ? {} : { status: mappedStatus }),
      });
      await audit(base44, user, tournament, 'tournival_state_updated', {
        correctionReason:clean(body.correctionReason,500)||undefined,
        rounds: next.numRounds, courts: next.numCourts, currentRound: next.currentRound,
        status: mappedStatus || tournament.status,
      });
      return Response.json({success:true,revision:next.revision,resultsNoticePending});
    }

    if (action === 'update_kotc' || action === 'start_kotc') {
      const updateData:any = {};

      if (body.kotc_state !== undefined) {
        const state = String(body.kotc_state);
        if (state.length > 1_000_000) return Response.json({ error: 'Session state is too large' }, { status: 400 });
        try { JSON.parse(state); } catch { return Response.json({ error: 'Invalid session state' }, { status: 400 }); }
        updateData.kotc_state = state;
      }
      if (body.kotc_current_round !== undefined) {
        const value = Number(body.kotc_current_round);
        if (!Number.isInteger(value) || value < 0 || value > 200) return Response.json({ error: 'Invalid current round' }, { status: 400 });
        updateData.kotc_current_round = value;
      }
      if (body.kotc_num_courts !== undefined) {
        const value = Number(body.kotc_num_courts);
        if (!Number.isInteger(value) || value < 1 || value > 16) return Response.json({ error: 'Invalid number of courts' }, { status: 400 });
        updateData.kotc_num_courts = value;
      }
      if (body.kotc_num_rounds !== undefined) {
        const value = Number(body.kotc_num_rounds);
        if (!Number.isInteger(value) || value < 1 || value > 100) return Response.json({ error: 'Invalid number of rounds' }, { status: 400 });
        updateData.kotc_num_rounds = value;
      }
      if (body.kotc_score_format !== undefined) {
        updateData.kotc_score_format = clean(body.kotc_score_format, 50);
      }
      if (body.status !== undefined) {
        const requested = clean(body.status, 40);
        const mapped = requested === 'Group Complete' ? 'In Progress' : requested;
        if (!['Draft', 'Registration Open', 'In Progress', 'Completed', 'Cancelled'].includes(mapped)) {
          return Response.json({ error: 'Invalid tournament status' }, { status: 400 });
        }
        updateData.status = mapped;
      }
      if (body.player_ids !== undefined) {
        if (!Array.isArray(body.player_ids) || body.player_ids.length > 200 || body.player_ids.some((id:any) => typeof id !== 'string')) {
          return Response.json({ error: 'Invalid player roster' }, { status: 400 });
        }
        const tenantPlayers = await base44.asServiceRole.entities.Player.filter({ tenant_id: tournament.tenant_id });
        const validIds = new Set((tenantPlayers || []).map((p:any) => p.id));
        const guestIds = new Set((tournament.kotc_guest_roster || []).map((g:any) => g.guest_id));
        if (body.player_ids.some((id:string) => !validIds.has(id) && !guestIds.has(id))) {
          return Response.json({ error: 'Roster contains a player outside this tournament tenant' }, { status: 400 });
        }
        updateData.player_ids = [...new Set(body.player_ids)];
      }

      if (!Object.keys(updateData).length) {
        return Response.json({ error: 'No permitted tournament fields supplied' }, { status: 400 });
      }

      await base44.asServiceRole.entities.Tournament.update(tournament.id, updateData);
      await audit(base44, user, tournament, action === 'start_kotc' ? 'legacy_tournament_started' : 'legacy_tournament_updated', updateData);
      return Response.json({ success: true });
    }

    return Response.json({ error: 'Unknown action' }, { status: 400 });
  } catch (error) {
    console.error('legacyTournamentManager error', (error as any)?.message || error);
    if(/rate limit/i.test(String((error as any)?.message||error)))
      return Response.json({error:'Tournival service is busy. Retry after a short interval.'},{status:429});
    return Response.json({ error: 'Unable to process the tournament request right now.' }, { status: 500 });
  }
});
