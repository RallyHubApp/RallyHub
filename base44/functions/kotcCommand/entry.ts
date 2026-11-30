import { createClientFromRequest } from 'npm:@base44/sdk@0.8.48';

const STRUCTURAL = new Set(['confirm_round','start_round','start_proposed_round','undo_start_round','generate_next_round','adjust_proposed_round','adjust_started_round','set_pair_lock','set_participant_status','bulk_roster_change','add_late_participant','replace_proposed_player','restore_participant_status','update_timer_settings','update_prestart_scoring_mode','end_first_court_round','pause_session','resume_session','finish_after_round','finish_session_now','abandon_session','takeover_host']);
const RESOLVED = new Set(['completed','retired','abandoned','not_played']);

function nowIso() { return new Date().toISOString(); }
function int0(v:any) { const n = Number(v); return Number.isInteger(n) && n >= 0 ? n : null; }
function stableHash(value:any){const text=String(value??'');let h=2166136261;for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
function sleep(ms:number){return new Promise(resolve=>setTimeout(resolve,ms));}
function isRateLimit(error:any){return /rate limit|too many requests|\b429\b/i.test(String(error?.message||error||''));}
async function withRateLimitRetry<T>(label:string,fn:()=>Promise<T>,attempts=5){let last:any;for(let i=0;i<attempts;i++){try{return await fn();}catch(error){last=error;if(!isRateLimit(error)||i===attempts-1)throw error;const delay=Math.min(2200,300*Math.pow(2,i))+Math.floor(Math.random()*120);console.warn('KOTC Base44 rate limit — retrying',{label,attempt:i+1,delay});await sleep(delay);}}throw last;}
function pairKey(a:string,b:string){return [a,b].sort().join('|');}
function keepsLocks(teams:string[][],locks:any[]){return (locks||[]).every((l:any)=>{const a=String(l.participant1_id),b=String(l.participant2_id);const present=teams.flat().includes(a)&&teams.flat().includes(b);return !present||teams.some(t=>t.includes(a)&&t.includes(b));});}
function splitFour(ids:string[],partnerCounts:any,seed:string,locks:any[]=[]){const [a,b,c,d]=ids;let opts=[[[a,b],[c,d]],[[a,c],[b,d]],[[a,d],[b,c]]].filter((x:any)=>keepsLocks(x,locks)).map((x:any)=>({teamA:x[0],teamB:x[1],pen:(partnerCounts[pairKey(x[0][0],x[0][1])]||0)+(partnerCounts[pairKey(x[1][0],x[1][1])]||0),key:`${x[0].join(',')}|${x[1].join(',')}`}));if(!opts.length)throw new Error('Locked-pair constraints cannot be satisfied on this court.');return opts.sort((x:any,y:any)=>x.pen-y.pen||stableHash(`${seed}|${x.key}`)-stableHash(`${seed}|${y.key}`)||x.key.localeCompare(y.key))[0];}
function crossSplit(pairOne:string[],pairTwo:string[],partnerCounts:any,seed:string,locks:any[]=[]){const [a,b]=pairOne,[c,d]=pairTwo;let raw=[[[a,c],[b,d]],[[a,d],[b,c]],...((locks||[]).some((l:any)=>{const x=String(l.participant1_id),y=String(l.participant2_id);return (pairOne.includes(x)&&pairOne.includes(y))||(pairTwo.includes(x)&&pairTwo.includes(y));})?[[[a,b],[c,d]]]:[])];const opts=raw.filter((x:any)=>keepsLocks(x,locks)).map((x:any)=>({teamA:x[0],teamB:x[1],pen:(partnerCounts[pairKey(x[0][0],x[0][1])]||0)+(partnerCounts[pairKey(x[1][0],x[1][1])]||0),key:`${x[0].join(',')}|${x[1].join(',')}`}));if(!opts.length)throw new Error('Locked-pair constraints cannot be satisfied while splitting both result pairs.');return opts.sort((x:any,y:any)=>x.pen-y.pen||stableHash(`${seed}|${x.key}`)-stableHash(`${seed}|${y.key}`)||x.key.localeCompare(y.key))[0];}
function enforcePersistentLocks(slots:any[],locks:any[],eligibleIds:Set<string>){
  const out=slots.map((s:any)=>({...s}));
  const lockedIds=new Set((locks||[]).flatMap((l:any)=>[String(l.participant1_id),String(l.participant2_id)]));
  const sameTeam=(a:string,b:string)=>{const sa=out.find((s:any)=>String(s.participant_id)===a),sb=out.find((s:any)=>String(s.participant_id)===b);return !!sa&&!!sb&&Number(sa.ladder_court_rank)===Number(sb.ladder_court_rank)&&String(sa.team_side)===String(sb.team_side);};
  for(const lock of locks||[]){
    const a=String(lock.participant1_id),b=String(lock.participant2_id);const ia=out.findIndex((s:any)=>String(s.participant_id)===a),ib=out.findIndex((s:any)=>String(s.participant_id)===b);
    const bothAvailable=eligibleIds.has(a)&&eligibleIds.has(b);
    if(bothAvailable&&((ia<0)!==(ib<0)))throw new Error(`Locked pair ${lock.pair_name||''} was split between court and bench.`);
    if(ia<0||ib<0||sameTeam(a,b))continue;
    if(Number(out[ia].ladder_court_rank)!==Number(out[ib].ladder_court_rank))throw new Error(`Locked pair ${lock.pair_name||''} reached different destination courts. The round was not saved.`);
    // Repair only inside the same earned court. Never drag a locked player to a
    // different court merely to make the visual pairing look correct.
    const candidates:any[]=[];
    for(const [anchorIndex,otherIndex] of [[ia,ib],[ib,ia]] as any){
      const anchor=out[anchorIndex];
      const mateIndex=out.findIndex((s:any,idx:number)=>idx!==anchorIndex&&Number(s.ladder_court_rank)===Number(anchor.ladder_court_rank)&&String(s.team_side)===String(anchor.team_side));
      if(mateIndex<0)continue;const mateId=String(out[mateIndex].participant_id);if(lockedIds.has(mateId))continue;
      candidates.push({anchorIndex,otherIndex,mateIndex});
    }
    if(!candidates.length)throw new Error(`Locked pair ${lock.pair_name||''} could not be kept together on their earned court.`);
    const chosen=candidates.sort((x:any,y:any)=>x.anchorIndex-y.anchorIndex)[0];
    const movedLocked=out[chosen.otherIndex].participant_id,movedSingle=out[chosen.mateIndex].participant_id;
    out[chosen.mateIndex]={...out[chosen.mateIndex],participant_id:movedLocked,assignment_type:'locked_pair_override'};
    out[chosen.otherIndex]={...out[chosen.otherIndex],participant_id:movedSingle,assignment_type:'locked_pair_override'};
    if(!sameTeam(a,b))throw new Error(`Locked pair ${lock.pair_name||''} could not be kept together.`);
  }
  return out;
}
function pairWarnings(slots:any[],locks:any[]){
  const teams=new Map<string,string[]>();for(const slot of slots){const key=`${slot.ladder_court_rank}-${slot.team_side}`;teams.set(key,[...(teams.get(key)||[]),String(slot.participant_id)]);}
  return (locks||[]).filter((lock:any)=>{const a=String(lock.participant1_id),b=String(lock.participant2_id);return ![...teams.values()].some(ids=>ids.includes(a)&&ids.includes(b));}).filter((lock:any)=>slots.some((slot:any)=>String(slot.participant_id)===String(lock.participant1_id)||String(slot.participant_id)===String(lock.participant2_id))).map((lock:any)=>({pairId:lock.id,pairName:lock.pair_name||'',message:'Host override separates a locked partnership or benches one partner'}));
}
function sportingDestinations(courts:any[],results:any){const n=courts.length,w:any={},l:any={};for(const c of courts){const side=results[c.courtRank];w[c.courtRank]=side==='A'?[...c.teamA]:[...c.teamB];l[c.courtRank]=side==='A'?[...c.teamB]:[...c.teamA];}const d:any={};if(n===1){d[1]={pairOne:w[1],pairTwo:l[1]};return d;}for(let r=1;r<=n;r++){if(r===1)d[r]={pairOne:w[1],pairTwo:w[2]};else if(r===n)d[r]={pairOne:l[n-1],pairTwo:l[n]};else d[r]={pairOne:l[r-1],pairTwo:w[r+1]};}return d;}
function allowedAccess(a:any, tenantId:string, sessionId:string) {
  if (!a || a.status !== 'active') return false;
  if (String(a.tenant_id || '') !== String(tenantId || '')) return false;
  if (String(a.session_id || '') !== String(sessionId || '')) return false;
  if (!['session_host','assistant_host'].includes(a.role)) return false;
  const now = Date.now();
  if (a.starts_at && Date.parse(a.starts_at) > now) return false;
  if (a.ends_at && Date.parse(a.ends_at) < now) return false;
  return true;
}

function scoringSessionForMatch(session:any,match:any){let original;try{original=JSON.parse(session.preset_finish_json||'{}').normal_scoring_mode}catch{}return {...session,scoring_mode:match.preset_finish_index?'timed':original||session.scoring_mode};}
function validateFinalScore(body:any, session:any) {
  const a = int0(body.teamAScore), b = int0(body.teamBScore);
  if (a == null || b == null) return { error: 'Scores must be non-negative whole numbers.' };
  if (a > 99 || b > 99) return { error: 'KOTC scores cannot exceed 99.' };
  if (session.scoring_mode === 'first_court_to_target') {
    const target=Number(session.score_target||11);
    if (Math.max(a,b)>target) return {error:`No score may exceed ${target} in first-court-to-target mode.`};
    if (a===b) {
      if (!['A','B'].includes(body.servingSideAtHorn)) return {error:'Select the serving team to resolve this tied court.'};
      return {a,b,winner:body.servingSideAtHorn,method:'timed_serving_tiebreak'};
    }
    return {a,b,winner:a>b?'A':'B',method:'normal'};
  }
  if (session.scoring_mode === 'timed') {
    if (a === b) {
      if (!['A','B'].includes(body.servingSideAtHorn)) return { error: 'A tied timed match requires the serving side at the horn.' };
      return { a, b, winner:'B' === body.servingSideAtHorn ? 'B' : 'A', method:'timed_serving_tiebreak' };
    }
    return { a, b, winner:a > b ? 'A' : 'B', method:'normal' };
  }
  if (session.scoring_mode !== 'first_to') return { error:'Unknown KOTC scoring mode.' };
  if (a === b) return { error:'First-to scoring requires a winner.' };
  const target = Number(session.score_target || 11), cap = Number(session.score_cap || 0), winner = Math.max(a,b), loser = Math.min(a,b);
  if (!Number.isInteger(target) || target < 1) return { error:'Invalid score target.' };
  if (winner < target) return { error:`Winner must reach at least ${target}.` };
  if (cap > 0 && winner > cap) return { error:`Score cannot exceed cap of ${cap}.` };
  if (session.win_by_two && winner - loser < 2 && !(cap > 0 && winner === cap)) return { error:'Winner must lead by 2 unless the score cap is reached.' };
  if (!session.win_by_two && winner > target && !(cap > 0 && winner === cap)) return { error:`Match should finish when a team reaches ${target}.` };
  return { a, b, winner:a > b ? 'A' : 'B', method:'normal' };
}

function sessionStandings(matches:any[],participants:any[]){const s:any=Object.fromEntries((participants||[]).map((p:any)=>[p.id,{id:p.id,player_id:p.player_id,name:p.display_name,w:0,l:0,pf:0,pa:0,played:0,c1:0}]));for(const m of (matches||[]).filter((x:any)=>x.status==='completed')){const a=m.team_a_participant_ids||[],b=m.team_b_participant_ids||[];for(const id of [...a,...b])if(s[id]){s[id].played++;if(Number(m.ladder_court_rank)===1)s[id].c1++;}for(const id of a)if(s[id]){s[id].pf+=Number(m.team_a_score||0);s[id].pa+=Number(m.team_b_score||0);m.winner_side==='A'?s[id].w++:s[id].l++;}for(const id of b)if(s[id]){s[id].pf+=Number(m.team_b_score||0);s[id].pa+=Number(m.team_a_score||0);m.winner_side==='B'?s[id].w++:s[id].l++;}}for(const row of Object.values(s) as any[]){row.preset_wins=(matches||[]).filter((m:any)=>m.status==='completed'&&m.preset_finish_index&&((m.winner_side==='A'&&(m.team_a_participant_ids||[]).includes(row.id))||(m.winner_side==='B'&&(m.team_b_participant_ids||[]).includes(row.id)))).length;row.leaderboard_points=Number(row.wins??row.w??0);}return Object.values(s).sort((x:any,y:any)=>y.leaderboard_points-x.leaderboard_points||y.w-x.w||((y.pf-y.pa)-(x.pf-x.pa))||y.c1-x.c1||String(x.name).localeCompare(String(y.name))).map((x:any,i:number)=>({...x,rank:i+1}));}
async function refreshKotcAggregates(base44:any,session:any){
 const [participants,matches]=await Promise.all([base44.asServiceRole.entities.KotcSessionParticipant.filter({session_id:session.id}),base44.asServiceRole.entities.KotcMatch.filter({session_id:session.id})]);
 const standing=sessionStandings(matches||[],participants||[]);for(const row of standing)await base44.asServiceRole.entities.KotcSessionParticipant.update(row.id,{final_rank:row.rank,podium_group:row.rank===1?'gold':row.rank===2?'silver':row.rank===3?'bronze':'none'});
 const [allClubSessions,allTournaments]=await Promise.all([base44.asServiceRole.entities.KotcSession.filter({tenant_id:session.tenant_id,club_id:session.club_id},'-created_date',500),base44.asServiceRole.entities.Tournament.filter({tenant_id:session.tenant_id},'-created_date',500)]);const tournamentById=new Map((allTournaments||[]).map((t:any)=>[String(t.id),t]));const clubSessions=(allClubSessions||[]).filter((s:any)=>['completed','finalised'].includes(s.status)&&s.exclude_from_aggregates!==true&&tournamentById.get(String(s.tournament_id))?.counts_toward_leaderboard!==false);const validSessionIds=new Set(clubSessions.map((s:any)=>String(s.id)));
 for(const p of participants||[]){if(!p.player_id)continue;if(p.participant_type&&p.participant_type!=='member')continue;const records=(await base44.asServiceRole.entities.KotcSessionParticipant.filter({player_id:p.player_id})).filter((x:any)=>validSessionIds.has(String(x.session_id))&&(!x.participant_type||x.participant_type==='member'));let wins=0,losses=0,matchesPlayed=0,pf=0,pa=0,c1=0,bestRank:any=null;for(const rec of records){const ms=(await base44.asServiceRole.entities.KotcMatch.filter({session_id:rec.session_id,status:'completed'}));for(const m of ms){const inA=(m.team_a_participant_ids||[]).includes(rec.id),inB=(m.team_b_participant_ids||[]).includes(rec.id);if(!inA&&!inB)continue;matchesPlayed++;if(Number(m.ladder_court_rank)===1)c1++;if(inA){pf+=Number(m.team_a_score||0);pa+=Number(m.team_b_score||0);m.winner_side==='A'?wins++:losses++;}else{pf+=Number(m.team_b_score||0);pa+=Number(m.team_a_score||0);m.winner_side==='B'?wins++:losses++;}}if(rec.final_rank!=null)bestRank=bestRank==null?Number(rec.final_rank):Math.min(bestRank,Number(rec.final_rank));}
  const existing=(await base44.asServiceRole.entities.KotcPlayerAggregate.filter({tenant_id:session.tenant_id,club_id:session.club_id,player_id:p.player_id}))?.[0];const payload={sessions_played:records.length,wins,losses,matches_played:matchesPlayed,points_for:pf,points_against:pa,court1_rounds:c1,best_session_rank:bestRank??undefined,last_session_id:session.id,updated_at:nowIso()};if(existing)await base44.asServiceRole.entities.KotcPlayerAggregate.update(existing.id,payload);else await base44.asServiceRole.entities.KotcPlayerAggregate.create({tenant_id:session.tenant_id,club_id:session.club_id,player_id:p.player_id,...payload});
 }
}

async function createSnapshot(base44:any, session:any, commandId:string, checkpointType:string, userId:string) {
  // Base44 has strict practical payload/rate limits. The entity records themselves are
  // the authoritative recoverable sporting state, so a recovery checkpoint must remain
  // a tiny marker rather than re-reading and duplicating the entire live session.
  try {
    const prior=await base44.asServiceRole.entities.KotcRecoveryCheckpoint.filter({session_id:session.id});
    const sequence=Math.max(0,...(prior||[]).map((x:any)=>Number(x.sequence||0)))+1;
    const snapshotJson=JSON.stringify({
      schemaVersion:2,
      recoveryModel:'authoritative_entities',
      sessionId:session.id,
      sessionRevision:Number(session.revision||0),
      status:session.status,
      currentRoundId:session.current_round_id||null,
      currentRoundNumber:Number(session.current_round_number||0),
      lastCommandId:session.last_command_id||commandId,
      checkpointType,
    });
    return await base44.asServiceRole.entities.KotcRecoveryCheckpoint.create({
      tenant_id:session.tenant_id,club_id:session.club_id,session_id:session.id,
      sequence,session_revision:Number(session.revision||0),current_round_number:Number(session.current_round_number||0),
      checkpoint_type:checkpointType,snapshot_json:snapshotJson,command_id:commandId,
      created_by_user_id:userId,created_at:nowIso(),
    });
  } catch(error) {
    // Supporting recovery telemetry can never turn a successful sporting write into
    // a host-visible failure. State recovery comes from the authoritative entities.
    console.warn('KOTC recovery checkpoint skipped',{sessionId:session.id,commandId,checkpointType,error:String((error as any)?.message||error)});
    return null;
  }
}

Deno.serve(async (req) => {
  let commandLog:any = null;
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error:'Unauthorized' }, { status:401 });
    const body = await req.json().catch(() => ({}));
    const { sessionId, commandId, commandType } = body;
    if (!sessionId || !commandId || !commandType) return Response.json({ error:'sessionId, commandId and commandType are required' }, { status:400 });

    const sessions = await base44.asServiceRole.entities.KotcSession.filter({ id:sessionId });
    let session = sessions?.[0];
    if (!session) return Response.json({ error:'KOTC session not found' }, { status:404 });

    let allowed = user.role === 'admin' || user.kotc_role === 'super_admin';
    let accessRole = user.role === 'admin' ? 'admin' : user.kotc_role === 'super_admin' ? 'super_admin' : null;
    if (!allowed) {
      const grants = await base44.asServiceRole.entities.KotcSessionAccess.filter({ session_id:session.id, user_id:user.id, status:'active' });
      const valid = (grants || []).filter((a:any) => allowedAccess(a, session.tenant_id, session.id));
      allowed = valid.length > 0;
      accessRole = valid[0]?.role || null;
    }
    if (!allowed) return Response.json({ error:'KOTC session host permission required' }, { status:403 });
    if (accessRole === 'assistant_host' && !['autosave_score','complete_match','correct_match'].includes(commandType)) return Response.json({ error:'Assistant hosts can enter and correct scores only.' }, { status:403 });
    if (session.status === 'finalised' && !(['correct_match','correct_match_players'].includes(commandType) && (user.role === 'admin' || user.kotc_role === 'super_admin'))) return Response.json({ error:'Finalised KOTC sessions are read-only except for audited Super Admin score corrections.' }, { status:409 });

    // Read-only, session-authorised late-arrival lookup. Never expose a global directory.
    if(commandType==='search_late_players'){
      const term=String(body.search||'').trim().toLocaleLowerCase();
      if(term.length<2)return Response.json({success:true,players:[]});
      const [candidates,existing]=await Promise.all([
        withRateLimitRetry('late-join directory read',()=>base44.asServiceRole.entities.Player.filter({tenant_id:session.tenant_id,club_id:session.club_id},'-created_date',500)),
        withRateLimitRetry('late-join roster read',()=>base44.asServiceRole.entities.KotcSessionParticipant.filter({session_id:session.id}))
      ]);
      const registered=new Set((existing||[]).map((p:any)=>String(p.player_id||'')));
      const matches=(candidates||[]).filter((p:any)=>p.status!=='Suspended'&&p.relationship_status!=='suspended'&&p.relationship_status!=='archived'&&!registered.has(String(p.id))&&String(p.full_name||'').toLocaleLowerCase().includes(term)).slice(0,15).map((p:any)=>({id:p.id,name:p.full_name,relationship_type:p.relationship_type||'guest'}));
      return Response.json({success:true,players:matches});
    }

    // Collaborative score entry is first-claim-wins. A primary host may claim a free
    // court, but never displaces an active player scorer. Claim/release is deliberately
    // non-structural and does not bump the sporting match revision.
    if (commandType === 'host_claim_score' || commandType === 'host_release_score') {
      if (accessRole === 'assistant_host') return Response.json({ error:'Assistant hosts cannot take over player scorer locks.' }, { status:403 });
      if (!['in_progress','paused'].includes(session.status)) return Response.json({ error:'Host scoring control is only available during a live session.' }, { status:409 });
      const match=(await withRateLimitRetry('host scoring match read',()=>base44.asServiceRole.entities.KotcMatch.filter({id:body.matchId,session_id:session.id})))?.[0];
      if(!match)return Response.json({error:'Match not found'},{status:404});
      const hostOwner=`host:${user.id}`;
      if(commandType==='host_release_score'){
        if(String(match.scoring_lock_owner||'')===hostOwner)await withRateLimitRetry('host scoring release',()=>base44.asServiceRole.entities.KotcMatch.update(match.id,{scoring_lock_owner:null,scoring_lock_acquired_at:null,scoring_lock_expires_at:null}));
        return Response.json({success:true,released:true});
      }
      const correctionClaim=body.forCorrection===true;
      if(RESOLVED.has(match.status)&&!correctionClaim)return Response.json({error:`Court ${match.ladder_court_rank} has already been saved. Refresh player scores to load the result before making any correction.`,saved:true,refresh_required:true},{status:409});
      if(!RESOLVED.has(match.status)&&correctionClaim)return Response.json({error:`Court ${match.ladder_court_rank} has not been saved yet.`,saved:false},{status:409});
      const existingOwner=String(match.scoring_lock_owner||'');const lockActive=!!(existingOwner&&match.scoring_lock_expires_at&&Date.parse(match.scoring_lock_expires_at)>Date.now());
      if(lockActive&&existingOwner!==hostOwner)return Response.json({error:correctionClaim?`Court ${match.ladder_court_rank} is already being corrected on another device. Wait for that correction to save or cancel.`:`Court ${match.ladder_court_rank} is already being entered by a player. Wait for them to save or cancel, then refresh player scores.`,locked:true,retry_after_seconds:Math.max(0,Math.ceil((Date.parse(match.scoring_lock_expires_at)-Date.now())/1000))},{status:423});
      const now=nowIso(); const expires=new Date(Date.now()+90*1000).toISOString();
      await withRateLimitRetry('host scoring claim',()=>base44.asServiceRole.entities.KotcMatch.update(match.id,{scoring_lock_owner:hostOwner,scoring_lock_acquired_at:match.scoring_lock_acquired_at||now,scoring_lock_expires_at:expires}));
      await sleep(35);
      const verify=(await withRateLimitRetry('host scoring claim verify',()=>base44.asServiceRole.entities.KotcMatch.filter({id:match.id,session_id:session.id})))?.[0];
      const verifyActive=!!(verify?.scoring_lock_owner&&verify?.scoring_lock_expires_at&&Date.parse(verify.scoring_lock_expires_at)>Date.now());
      if(!verify||String(verify.scoring_lock_owner||'')!==hostOwner||!verifyActive)return Response.json({error:`Court ${match.ladder_court_rank} was claimed by another scorer.`,locked:true,retry_after_seconds:verify?.scoring_lock_expires_at?Math.max(0,Math.ceil((Date.parse(verify.scoring_lock_expires_at)-Date.now())/1000)):0},{status:423});
      return Response.json({success:true,hostAuthority:true,expires_at:verify.scoring_lock_expires_at});
    }

    // Fast paths for the host's most time-critical actions. Do not route START ROUND
    // or first-pass score completion through large recovery snapshots: those extra
    // entity reads can hit Base44 rate limits during live play.
    if (commandType === 'complete_match') {
      if (!['in_progress'].includes(session.status)) return Response.json({ error:`Scores can only be completed while the session is live. Current status: ${session.status}.` }, { status:409 });
      const matches = await base44.asServiceRole.entities.KotcMatch.filter({ id:body.matchId, session_id:session.id });
      const match = matches?.[0];
      if (!match) return Response.json({ error:'Match not found' }, { status:404 });
      const expected = Number(body.expectedMatchRevision), current = Number(match.revision || 0);
      if (RESOLVED.has(match.status) && String(match.command_id||'') === String(commandId)) return Response.json({ success:true, duplicate:true, match });
      if (expected !== current) return Response.json({ conflict:true, error:'Match changed since you opened it.', currentMatchRevision:current }, { status:409 });
      if (RESOLVED.has(match.status)) return Response.json({ error:'Match already resolved; use correction.' }, { status:409 });
      const score:any = validateFinalScore(body, scoringSessionForMatch(session,match));
      if (score.error) return Response.json({ error:score.error }, { status:400 });
      const now = nowIso();
      const updated = await base44.asServiceRole.entities.KotcMatch.update(match.id, {
        team_a_score:score.a, team_b_score:score.b, winner_side:score.winner, result_method:score.method,
        serving_side_at_horn:score.method === 'timed_serving_tiebreak' ? body.servingSideAtHorn : undefined,
        status:'completed', completed_at:now, revision:current + 1, command_id:commandId, scored_by_user_id:user.id,
        scoring_lock_owner:null, scoring_lock_acquired_at:null, scoring_lock_expires_at:null,
      });
      try{await base44.asServiceRole.entities.AuditLog.create({tenant_id:session.tenant_id,club_id:session.club_id,user_id:user.id,action:'kotc_score_completed',entity_type:'KotcMatch',entity_id:match.id,scope_type:'KotcSession',scope_id:session.id,after_state:JSON.stringify({team_a_score:score.a,team_b_score:score.b,winner_side:score.winner,revision:current+1})});}catch{}
      return Response.json({success:true,match:updated});
    }

    if (commandType === 'undo_start_round') {
      const currentRevision=Number(session.revision||0);
      if(Number(body.expectedSessionRevision)!==currentRevision)return Response.json({error:'Session changed since you opened it. Refresh and try again.',conflict:true,currentSessionRevision:currentRevision},{status:409});
      // Round state and score-touch validation are independent reads. Fetch both together so
      // the host gets an immediate response instead of waiting through sequential round-trips.
      const [roundRows,matches]=await Promise.all([
        base44.asServiceRole.entities.KotcRound.filter({id:body.roundId,session_id:session.id}),
        base44.asServiceRole.entities.KotcMatch.filter({round_id:body.roundId,session_id:session.id}),
      ]);
      const round=roundRows?.[0];
      if(!round)return Response.json({error:'Round not found.'},{status:404});
      if(round.status!=='started')return Response.json({error:'Only the current started round can be returned to setup.'},{status:409});
      if(Number(round.round_number)!==Number(session.current_round_number))return Response.json({error:'Only the current round can be returned to setup.'},{status:409});
      const touched=(matches||[]).filter((m:any)=>RESOLVED.has(m.status)||m.team_a_score!=null||m.team_b_score!=null||m.autosaved_at);
      if(touched.length)return Response.json({error:'A score has already been entered or saved. Use score correction instead of Undo Start.'},{status:409});
      const isRoundOne=Number(round.round_number)===1;
      const resetTimerState={roundId:round.id,roundNumber:Number(round.round_number||0),durationSeconds:Math.max(1,Number(session.play_minutes||8))*60,remainingSeconds:Math.max(1,Number(session.play_minutes||8))*60,running:false,deadlineAt:null,lastAction:'reset',updatedAt:nowIso(),updatedByUserId:user.id};
      const update:any={revision:currentRevision+1,last_command_id:commandId,status:session.status==='in_progress'&&isRoundOne?'ready':session.status,timer_state_json:JSON.stringify(resetTimerState)};
      if(isRoundOne)update.actual_first_round_start=null;
      // Base44 omits undefined fields on update, so explicit nulls are required to clear
      // stale start/confirm timestamps when a round is returned to setup.
      const roundReset:any={status:'proposed',started_at:null,confirmed_at:null,confirmed_by_user_id:null};
      // Once validation passes, reverting the round, session and tournament are independent.
      // Commit them together and return the authoritative state straight back to the UI.
      const [updatedRound,updatedSession]=await Promise.all([
        base44.asServiceRole.entities.KotcRound.update(round.id,roundReset),
        base44.asServiceRole.entities.KotcSession.update(session.id,update),
        isRoundOne&&session.tournament_id?base44.asServiceRole.entities.Tournament.update(session.tournament_id,{status:'Draft',finalised_at:null}):Promise.resolve(null),
      ]);
      session=updatedSession;
      try{await base44.asServiceRole.entities.AuditLog.create({tenant_id:session.tenant_id,club_id:session.club_id,user_id:user.id,action:'kotc_round_start_undone',entity_type:'KotcRound',entity_id:round.id,scope_type:'KotcSession',scope_id:session.id,reason:'Host returned unscored round to setup'});}catch{}
      return Response.json({success:true,session,round:updatedRound});
    }

    if (commandType === 'start_proposed_round') {
      const currentRevision=Number(session.revision||0);
      const round=(await base44.asServiceRole.entities.KotcRound.filter({id:body.roundId,session_id:session.id}))?.[0];
      if(!round)return Response.json({error:'Round not found.'},{status:404});
      // START ROUND is deliberately tolerant of a stale session revision. Mobile hosts can
      // have an 8-second poll land between opening the editor and tapping Start. The round
      // id + proposal revision below are the authoritative sporting guards, so an unrelated
      // session revision must not strand a valid proposed round.
      if(round.status==='started'&&String(session.current_round_id||'')===String(round.id))return Response.json({success:true,alreadyStarted:true,session,round});
      if(round.status!=='proposed')return Response.json({error:`Round cannot start from ${round.status}.`},{status:409});
      if(Number(body.expectedProposalRevision)!==Number(round.proposal_revision||1))return Response.json({error:'Round proposal changed since you opened it. Refresh and try again.',conflict:true,currentProposalRevision:Number(round.proposal_revision||1)},{status:409});
      // These reads are independent. Run them together so START ROUND is not held up by
      // three sequential Base44 round-trips on a host's phone.
      const [slotRows,participants,lockRows]=await Promise.all([
        base44.asServiceRole.entities.KotcRoundSlot.filter({round_id:round.id,session_id:session.id}),
        base44.asServiceRole.entities.KotcSessionParticipant.filter({session_id:session.id}),
        base44.asServiceRole.entities.KotcFixedPair.filter({session_id:session.id,status:'active'}),
      ]);
      const slots=(slotRows||[]).sort((a:any,b:any)=>Number(a.ladder_court_rank)-Number(b.ladder_court_rank)||String(a.team_side).localeCompare(String(b.team_side))||Number(a.slot_number)-Number(b.slot_number));
      const eligible=new Set((participants||[]).filter((p:any)=>['registered','confirmed','present','leaving_early'].includes(p.status)&&!(p.scheduled_departure_at&&Date.parse(p.scheduled_departure_at)<=Date.now())).map((p:any)=>String(p.id)));
      const requested=body.slotParticipantIds||{};const nextIds=slots.map((s:any)=>String(requested[s.id]||s.participant_id));const expected=Number(round.active_court_count||0)*4;
      if(slots.length!==expected||nextIds.length!==expected)return Response.json({error:`Round not ready: expected ${expected} court positions.`},{status:409});
      if(new Set(nextIds).size!==nextIds.length)return Response.json({error:'Round not ready: a player appears more than once.'},{status:409});
      if(nextIds.some((id:string)=>!eligible.has(id)))return Response.json({error:'Round not ready: an unavailable player is assigned.'},{status:409});
      const teams:any={};for(let i=0;i<slots.length;i++){const s=slots[i],key=`${s.ladder_court_rank}-${s.team_side}`;(teams[key]||(teams[key]=[])).push(nextIds[i]);}
      for(const team of Object.values(teams) as any[])if(team.length!==2)return Response.json({error:'Round not ready: every team must contain two players.'},{status:409});
      const locks=(lockRows||[]).filter((p:any)=>p.pair_source==='host_selected');
      for(const l of locks){const a=String(l.participant1_id),b=String(l.participant2_id);if(nextIds.includes(a)&&nextIds.includes(b)&&!Object.values(teams).some((t:any)=>t.includes(a)&&t.includes(b)))return Response.json({error:`Round not ready: locked pair ${l.pair_name||''} is split.`},{status:409});}
      const changedCourts=new Set<number>();for(let i=0;i<slots.length;i++){const s=slots[i],id=nextIds[i];if(id!==String(s.participant_id)){await base44.asServiceRole.entities.KotcRoundSlot.update(s.id,{participant_id:id,assignment_type:'manual_override',assignment_revision:Number(s.assignment_revision||1)+1});changedCourts.add(Number(s.ladder_court_rank));}}
      if(changedCourts.size){const ms=await base44.asServiceRole.entities.KotcMatch.filter({round_id:round.id,session_id:session.id});for(const m of ms){const rank=Number(m.ladder_court_rank);if(!changedCourts.has(rank))continue;const court=slots.map((s:any,i:number)=>({...s,participant_id:nextIds[i]})).filter((s:any)=>Number(s.ladder_court_rank)===rank);await base44.asServiceRole.entities.KotcMatch.update(m.id,{team_a_participant_ids:court.filter((s:any)=>s.team_side==='A').sort((a:any,b:any)=>Number(a.slot_number)-Number(b.slot_number)).map((s:any)=>s.participant_id),team_b_participant_ids:court.filter((s:any)=>s.team_side==='B').sort((a:any,b:any)=>Number(a.slot_number)-Number(b.slot_number)).map((s:any)=>s.participant_id),revision:Number(m.revision||0)+1,command_id:commandId});}}
      const startedAt=nowIso();
      const sessionUpdate:any={status:session.status==='ready'?'in_progress':session.status,revision:currentRevision+1,last_command_id:commandId,current_round_number:round.round_number,current_round_id:round.id};if(!session.actual_first_round_start)sessionUpdate.actual_first_round_start=startedAt;
      // The round, session and parent tournament updates are independent once validation
      // has passed. Commit them in parallel to minimise the host-visible START delay.
      const [updatedRound,updatedSession]=await Promise.all([
        base44.asServiceRole.entities.KotcRound.update(round.id,{status:'started',confirmed_at:startedAt,confirmed_by_user_id:user.id,started_at:startedAt}),
        base44.asServiceRole.entities.KotcSession.update(session.id,sessionUpdate),
        session.tournament_id?base44.asServiceRole.entities.Tournament.update(session.tournament_id,{status:'In Progress'}):Promise.resolve(null),
      ]);
      session=updatedSession;
      try{await base44.asServiceRole.entities.AuditLog.create({tenant_id:session.tenant_id,club_id:session.club_id,user_id:user.id,action:'kotc_round_started',entity_type:'KotcRound',entity_id:round.id,scope_type:'KotcSession',scope_id:session.id,after_state:JSON.stringify({round_number:round.round_number,started_at:startedAt,manual_courts:[...changedCourts]})});}catch{}
      return Response.json({success:true,session,round:updatedRound});
    }

    const duplicates = await withRateLimitRetry('command duplicate check',()=>base44.asServiceRole.entities.KotcCommandLog.filter({ session_id:session.id, command_id:commandId }));
    if (duplicates?.length) {
      const existing = duplicates[0];
      return Response.json({ duplicate:true, commandId, status:existing.status, result:existing.result_json ? JSON.parse(existing.result_json) : null });
    }

    const currentSessionRevision = Number(session.revision || 0);
    if (STRUCTURAL.has(commandType) && Number(body.expectedSessionRevision) !== currentSessionRevision) {
      return Response.json({ conflict:true, error:'Session changed since you opened it.', currentSessionRevision, expectedSessionRevision:Number(body.expectedSessionRevision) }, { status:409 });
    }

    commandLog = await withRateLimitRetry('command log create',()=>base44.asServiceRole.entities.KotcCommandLog.create({
      tenant_id:session.tenant_id, club_id:session.club_id, session_id:session.id,
      command_id:commandId, command_type:commandType, expected_session_revision:Number(body.expectedSessionRevision ?? currentSessionRevision),
      status:'received', payload_json:JSON.stringify(body), issued_by_user_id:user.id, issued_at:nowIso(),
    }));

    let result:any = null;
    const now = nowIso();

    if(commandType==='add_late_participant'){
      if(!['ready','in_progress','paused'].includes(session.status))return Response.json({error:'Late arrivals cannot join a finished session.'},{status:409});
      const playerId=String(body.playerId||'').trim();const guestName=String(body.guestName||'').trim().replace(/\s+/g,' ');
      if((!!playerId)===(!!guestName))return Response.json({error:'Choose an existing club player OR enter a one-off guest name.'},{status:400});
      if(guestName&&(guestName.length<2||guestName.length>90))return Response.json({error:'Guest name must contain 2 to 90 characters.'},{status:400});
      const existing=await withRateLimitRetry('late join existing roster',()=>base44.asServiceRole.entities.KotcSessionParticipant.filter({session_id:session.id}));
      if(existing.length>=100)return Response.json({error:'Session participant limit reached.'},{status:409});
      let player:any=null;
      if(playerId){player=(await withRateLimitRetry('late join player resolve',()=>base44.asServiceRole.entities.Player.filter({id:playerId,tenant_id:session.tenant_id,club_id:session.club_id})))?.[0];if(!player||player.status==='Suspended'||['suspended','archived'].includes(player.relationship_status))return Response.json({error:'This player is unavailable in the club directory.'},{status:404});}
      const name=String(player?.full_name||guestName);const normalise=(x:any)=>String(x||'').trim().toLocaleLowerCase().replace(/\s+/g,' ');
      if(existing.some((p:any)=>(player&&String(p.player_id)===playerId)||normalise(p.display_name)===normalise(name)))return Response.json({error:'This player is already registered for this session. Use Back Available to restore a removed player.'},{status:409});
      const currentRound=(await withRateLimitRetry('late join current round',()=>base44.asServiceRole.entities.KotcRound.filter({id:session.current_round_id,session_id:session.id})))?.[0];
      const joinedAtRound=Number(session.current_round_number||1)+(currentRound?.status==='started'?1:0);
      const newParticipant=await withRateLimitRetry('late join participant create',()=>base44.asServiceRole.entities.KotcSessionParticipant.create({tenant_id:session.tenant_id,club_id:session.club_id,session_id:session.id,...(player?{player_id:player.id}:{}),display_name:name,participant_type:player?.relationship_type==='member'?'member':'guest',source_type:player?'member':'guest',registration_source:player?'host_late_join':'host_one_off_guest',registered_at:now,registration_order:existing.length+1,status:'present',rating_snapshot:player?.skill_rating!=null?Number(player.skill_rating):undefined,dupr_rating_snapshot:player?.dupr_rating!=null?Number(player.dupr_rating):undefined,seed_rank:existing.length+1,rounds_played:0,fairness_benches:0,voluntary_rest_rounds:0,consecutive_rounds_played:0,consecutive_court1_rounds:0,court1_rounds:0,recent_fairness_burden:0,joined_at_round:joinedAtRound}));
      session=await withRateLimitRetry('late join session revision',()=>base44.asServiceRole.entities.KotcSession.update(session.id,{revision:currentSessionRevision+1,last_command_id:commandId,max_registrations:Math.max(Number(session.max_registrations||0),existing.length+1)}));
      try{await base44.asServiceRole.entities.KotcParticipationEvent.create({tenant_id:session.tenant_id,club_id:session.club_id,session_id:session.id,participant_id:newParticipant.id,round_id:currentRound?.id,round_number:joinedAtRound,event_type:'late_arrival',effective_from_round:joinedAtRound,fairness_credit:false,reason:'Host added a late arrival without redrawing assigned courts',command_id:commandId,recorded_by_user_id:user.id,occurred_at:now});}catch(error){console.warn('Late-join audit event unavailable',String(error));}
      result={success:true,session,participant:newParticipant,joinedAtRound,existingCourtsPreserved:true};
    } else if (commandType === 'autosave_score') {
      const matches = await base44.asServiceRole.entities.KotcMatch.filter({ id:body.matchId, session_id:session.id });
      const match = matches?.[0];
      if (!match) throw new Error('Match not found');
      const expected = Number(body.expectedMatchRevision), current = Number(match.revision || 0);
      if (expected !== current) return Response.json({ conflict:true, error:'Match changed since you opened it.', currentMatchRevision:current }, { status:409 });
      if (RESOLVED.has(match.status)) return Response.json({ error:'Resolved matches require a correction command.' }, { status:409 });
      const a = int0(body.teamAScore), b = int0(body.teamBScore);
      if (a == null || b == null) return Response.json({ error:'Scores must be non-negative whole numbers.' }, { status:400 });
      if (a > 99 || b > 99) return Response.json({ error:'KOTC scores cannot exceed 99.' }, { status:400 });
      const updated = await base44.asServiceRole.entities.KotcMatch.update(match.id, { team_a_score:a, team_b_score:b, status:match.status === 'scheduled' ? 'in_progress' : match.status, revision:current + 1, command_id:commandId, autosaved_at:now });
      result = { success:true, match:updated };
      await createSnapshot(base44, session, commandId, 'score_saved', user.id);
    } else if (commandType === 'complete_match' || commandType === 'correct_match') {
      const matches = await base44.asServiceRole.entities.KotcMatch.filter({ id:body.matchId, session_id:session.id });
      const match = matches?.[0];
      if (!match) throw new Error('Match not found');
      const expected = Number(body.expectedMatchRevision), current = Number(match.revision || 0);
      if (expected !== current) return Response.json({ conflict:true, error:'Match changed since you opened it.', currentMatchRevision:current }, { status:409 });
      const isCorrection = commandType === 'correct_match';
      if (isCorrection && !RESOLVED.has(match.status)) return Response.json({ error:'Only resolved matches can be corrected.' }, { status:409 });
      if (!isCorrection && RESOLVED.has(match.status)) return Response.json({ error:'Match already resolved; use correction.' }, { status:409 });
      if (isCorrection) {
        const hostOwner=`host:${user.id}`;const activeOwner=String(match.scoring_lock_owner||'');const activeLock=!!(activeOwner&&match.scoring_lock_expires_at&&Date.parse(match.scoring_lock_expires_at)>Date.now());
        if(activeLock&&activeOwner!==hostOwner)return Response.json({error:'Another scorer is editing this court. Wait until their edit is saved or cancelled, then try again.',locked:true},{status:423});
        // An expired host correction lease must not block a valid host save. Reclaim
        // only when no other active owner exists; never override a live scorer.
        if(!activeLock||activeOwner!==hostOwner){const leaseNow=nowIso();await withRateLimitRetry('reclaim expired host correction lease',()=>base44.asServiceRole.entities.KotcMatch.update(match.id,{scoring_lock_owner:hostOwner,scoring_lock_acquired_at:leaseNow,scoring_lock_expires_at:new Date(Date.now()+90*1000).toISOString()}));const verified=(await withRateLimitRetry('verify correction lease',()=>base44.asServiceRole.entities.KotcMatch.filter({id:match.id,session_id:session.id})))?.[0];if(String(verified?.scoring_lock_owner||'')!==hostOwner||Date.parse(verified?.scoring_lock_expires_at||'')<=Date.now())return Response.json({error:'Court correction control changed. Please retry.',locked:true},{status:423});}
      }
      if (isCorrection && !String(body.reason || '').trim()) return Response.json({ error:'A correction reason is required.' }, { status:400 });
      const score:any = validateFinalScore(body, scoringSessionForMatch(session,match));
      if (score.error) return Response.json({ error:score.error }, { status:400 });
      const original = isCorrection ? (match.original_result_json || JSON.stringify({ team_a_score:match.team_a_score, team_b_score:match.team_b_score, winner_side:match.winner_side, result_method:match.result_method, revision:current })) : undefined;
      const update:any = { team_a_score:score.a, team_b_score:score.b, winner_side:score.winner, result_method:score.method, serving_side_at_horn:score.method === 'timed_serving_tiebreak' ? body.servingSideAtHorn : undefined, status:'completed', completed_at:match.completed_at || now, revision:current + 1, command_id:commandId, scored_by_user_id:match.scored_by_user_id || user.id, scoring_lock_owner:null, scoring_lock_acquired_at:null, scoring_lock_expires_at:null, scorer_correction_owner_client_id:null };
      if (isCorrection) Object.assign(update, { correction_count:Number(match.correction_count || 0) + 1, last_corrected_at:now, last_corrected_by_user_id:user.id, last_correction_reason:String(body.reason).trim(), original_result_json:original });
      const updated = await base44.asServiceRole.entities.KotcMatch.update(match.id, update);
      // The match update above is authoritative. Rate limiting in supporting audit,
      // leaderboard or recovery work must never tell a host their saved score failed.
      if (isCorrection) {
        try {
          await withRateLimitRetry('score correction audit',()=>base44.asServiceRole.entities.AuditLog.create({ tenant_id:session.tenant_id, club_id:session.club_id, user_id:user.id, action:'kotc_score_corrected', entity_type:'KotcMatch', entity_id:match.id, scope_type:'KotcSession', scope_id:session.id, before_state:JSON.stringify({ team_a_score:match.team_a_score, team_b_score:match.team_b_score, winner_side:match.winner_side, revision:current }), after_state:JSON.stringify({ team_a_score:score.a, team_b_score:score.b, winner_side:score.winner, revision:current + 1 }), reason:String(body.reason).trim() }));
        } catch (error) { console.warn('KOTC score corrected, audit deferred',{matchId:match.id,error:String(error?.message||error)}); }
      }
      result = { success:true, match:updated, correction:isCorrection };
      if(isCorrection&&['completed','finalised'].includes(session.status)){
        try { await refreshKotcAggregates(base44,session); }
        catch(error){ console.warn('KOTC score corrected, aggregates need reconciliation',{matchId:match.id,error:String(error?.message||error)}); result.aggregateSyncWarning=true; }
      }
      await createSnapshot(base44, session, commandId, 'score_saved', user.id);
    } else if (commandType === 'correct_match_players') {
      // Historical identity correction only. Never run the rotation engine or change scores.
      if(accessRole==='assistant_host')return Response.json({error:'Primary host or Super Admin permission required.'},{status:403});
      if(!['completed','finalised'].includes(session.status))return Response.json({error:'Historical player correction is available after the session ends. Use the live round editor during play.'},{status:409});
      const match=(await withRateLimitRetry('player correction match',()=>base44.asServiceRole.entities.KotcMatch.filter({id:body.matchId,session_id:session.id})))?.[0];
      if(!match||match.status!=='completed')return Response.json({error:'Completed match not found.'},{status:404});
      const revision=Number(match.revision||0);
      if(Number(body.expectedMatchRevision)!==revision)return Response.json({conflict:true,error:'Match changed. Refresh before correcting players.',currentMatchRevision:revision},{status:409});
      const reason=String(body.reason||'').trim();
      if(reason.length<5)return Response.json({error:'A correction reason is required (at least five characters).'},{status:400});
      const side=body.side;
      if(!['A','B'].includes(side))return Response.json({error:'Select Team A or Team B.'},{status:400});
      const oldId=String(body.outgoingParticipantId||''),newId=String(body.incomingParticipantId||'');
      const team=side==='A'?[...(match.team_a_participant_ids||[])]:[...(match.team_b_participant_ids||[])];
      const other=side==='A'?(match.team_b_participant_ids||[]):(match.team_a_participant_ids||[]);
      if(team.length!==2||!team.includes(oldId)||!newId||oldId===newId||other.includes(newId)||team.includes(newId))return Response.json({error:'Invalid one-for-one player replacement.'},{status:400});
      const roster=await withRateLimitRetry('player correction roster',()=>base44.asServiceRole.entities.KotcSessionParticipant.filter({session_id:session.id}));
      const incoming=roster.find((p:any)=>String(p.id)===newId);
      if(!incoming)return Response.json({error:'Incoming player must belong to this session.'},{status:400});
      const sameRound=await withRateLimitRetry('player correction round',()=>base44.asServiceRole.entities.KotcMatch.filter({session_id:session.id,round_number:match.round_number}));
      if(sameRound.some((m:any)=>m.id!==match.id&&[...(m.team_a_participant_ids||[]),...(m.team_b_participant_ids||[])].includes(newId)))return Response.json({error:'Incoming player is already assigned to another court in this round.'},{status:409});
      const activeLock=match.scoring_lock_owner&&Date.parse(match.scoring_lock_expires_at||'')>Date.now();
      if(activeLock)return Response.json({error:'Court is being edited by a scorer. Retry when the scoring lock expires.'},{status:423});
      team[team.indexOf(oldId)]=newId;
      const field=side==='A'?'team_a_participant_ids':'team_b_participant_ids';
      const before={team_a_participant_ids:match.team_a_participant_ids,team_b_participant_ids:match.team_b_participant_ids,team_a_score:match.team_a_score,team_b_score:match.team_b_score,winner_side:match.winner_side,revision};
      const updated=await base44.asServiceRole.entities.KotcMatch.update(match.id,{[field]:team,revision:revision+1,command_id:commandId,correction_count:Number(match.correction_count||0)+1,last_corrected_at:now,last_corrected_by_user_id:user.id,last_correction_reason:reason});
      result={success:true,match:updated,aggregateSyncWarning:false};
      try{await withRateLimitRetry('player correction audit',()=>base44.asServiceRole.entities.AuditLog.create({tenant_id:session.tenant_id,club_id:session.club_id,user_id:user.id,action:'kotc_match_players_corrected',entity_type:'KotcMatch',entity_id:match.id,scope_type:'KotcSession',scope_id:session.id,before_state:JSON.stringify(before),after_state:JSON.stringify({...before,[field]:team,revision:revision+1}),reason}));}catch(error){console.warn('KOTC player correction audit deferred',String((error as any)?.message||error));result.auditSyncWarning=true;}
      try{await refreshKotcAggregates(base44,session);}catch(error){console.warn('KOTC player correction aggregate reconciliation needed',String((error as any)?.message||error));result.aggregateSyncWarning=true;}
      await createSnapshot(base44,session,commandId,'players_corrected',user.id);
    } else if (commandType === 'generate_next_round') {
      // The host normally presses Prepare immediately after the fourth score save.
      // Give Base44's burst window a moment to clear, then retry provider 429s internally.
      await sleep(250);
      const rounds = await withRateLimitRetry('prepare rounds',()=>base44.asServiceRole.entities.KotcRound.filter({ session_id:session.id }));
      const currentRound = (rounds || []).filter((r:any)=>Number(r.round_number)===Number(session.current_round_number)).sort((a:any,b:any)=>Number(b.proposal_revision||0)-Number(a.proposal_revision||0))[0];
      if (!currentRound) return Response.json({ error:'Current round not found.' }, { status:404 });
      if (!['started','completed'].includes(currentRound.status)) return Response.json({ error:'Current round must be started before generating the next round.' }, { status:409 });
      const matches = (await withRateLimitRetry('prepare current matches',()=>base44.asServiceRole.entities.KotcMatch.filter({ round_id:currentRound.id, session_id:session.id }))).sort((a:any,b:any)=>Number(a.ladder_court_rank)-Number(b.ladder_court_rank));
      const unresolved = matches.filter((m:any)=>!RESOLVED.has(m.status));
      if (unresolved.length) return Response.json({ error:`${unresolved.length} current-round match result(s) unresolved.` }, { status:409 });
      if(session.scoring_mode==='first_court_to_target'){
        let roundCall:any={};try{roundCall=JSON.parse(session.timer_state_json||'{}')}catch{}
        if(roundCall.firstCourtCalledRoundId!==currentRound.id)return Response.json({error:'Call End Round before preparing the next round.'},{status:409});
        const target=Number(session.score_target||11);
        if(!matches.some((m:any)=>m.status==='completed'&&Math.max(Number(m.team_a_score||0),Number(m.team_b_score||0))===target))return Response.json({error:`At least one court must have reached ${target} before preparing the next round.`},{status:409});
      }
      const playableMatches = matches.filter((m:any)=>m.status==='completed');
      if (!playableMatches.length) return Response.json({ error:'No completed sporting results are available to generate movement.' }, { status:409 });
      const participants = await withRateLimitRetry('prepare participants',()=>base44.asServiceRole.entities.KotcSessionParticipant.filter({ session_id:session.id }));
      const fixedPairs=await withRateLimitRetry('prepare fixed pairs',()=>base44.asServiceRole.entities.KotcFixedPair.filter({session_id:session.id,status:'active'}));
      const activeLocks=(fixedPairs||[]).filter((p:any)=>p.pair_source==='host_selected');
      const nextNumber=Number(currentRound.round_number)+1;
      const eligible = participants.filter((p:any)=>{
        if(['injured','left','no_show','withdrawn','replaced','late_not_arrived'].includes(p.status)) return false;
        if(p.scheduled_departure_at&&Date.parse(p.scheduled_departure_at)<=Date.now()) return false;
        const effective=Number(p.availability_effective_from_round||0);
        const availableAgain=Number(p.available_again_from_round||0);
        if(['temporarily_unavailable','voluntary_rest'].includes(p.status)) return availableAgain>0 && nextNumber>=availableAgain;
        if(p.status==='leaving_early') return !(effective>0 && nextNumber>=effective);
        return ['registered','confirmed','present'].includes(p.status);
      });
      const activeCourts = Math.min(Number(session.available_court_limit||session.venue_court_limit||4), Math.floor(eligible.length/4));
      if(activeCourts<1)return Response.json({error:'Fewer than four available players remain. Finish or abandon the session rather than generating another round.'},{status:409});
      const currentActiveCourts=Number(currentRound.active_court_count||playableMatches.length);
      const courts = playableMatches.map((m:any)=>({courtRank:Number(m.ladder_court_rank),teamA:[...(m.team_a_participant_ids||[])],teamB:[...(m.team_b_participant_ids||[])]}));
      const results:any = Object.fromEntries(playableMatches.map((m:any)=>[Number(m.ladder_court_rank),m.winner_side]));
      const allCompleted = await withRateLimitRetry('prepare completed history',()=>base44.asServiceRole.entities.KotcMatch.filter({ session_id:session.id, status:'completed' }));
      const partnerCounts:any={}; for(const m of allCompleted){for(const pair of [m.team_a_participant_ids||[],m.team_b_participant_ids||[]])if(pair.length===2){const k=pairKey(pair[0],pair[1]);partnerCounts[k]=(partnerCounts[k]||0)+1;}}
      // Derive fairness from actual round slots, not provisional bench proposals.
      // This survives host overrides, abandoned proposals and changed court assignments.
      const [historyRounds,historySlots,historyEvents]=await Promise.all([
        base44.asServiceRole.entities.KotcRound.filter({session_id:session.id}),
        base44.asServiceRole.entities.KotcRoundSlot.filter({session_id:session.id}),
        base44.asServiceRole.entities.KotcParticipationEvent.filter({session_id:session.id})
      ]);
      const validHistory=(historyRounds||[]).filter((r:any)=>Number(r.round_number)<nextNumber&&['started','completed'].includes(r.status));
      const historyByRound=new Map(validHistory.map((r:any)=>[String(r.id),r]));
      const historyCourt=new Map<string,Set<string>>();
      for(const slot of historySlots||[]){const key=String(slot.round_id);if(!historyByRound.has(key))continue;const ids=historyCourt.get(key)||new Set<string>();ids.add(String(slot.participant_id));historyCourt.set(key,ids);}
      const voluntary=new Set((historyEvents||[]).filter((e:any)=>['voluntary_rest','voluntary_bench'].includes(e.event_type)).map((e:any)=>`${e.round_id}|${e.participant_id}`));
      const lateArrivals=new Map<string,number>();for(const e of historyEvents||[])if(e.event_type==='late_arrival')lateArrivals.set(String(e.participant_id),Math.max(Number(e.effective_from_round||e.round_number||1),lateArrivals.get(String(e.participant_id))||0));
      const actualBenchCounts=new Map<string,number>();const lastBenchIds=new Set<string>();
      for(const r of validHistory){const onCourt=historyCourt.get(String(r.id))||new Set<string>();for(const p of participants){const id=String(p.id),joined=Math.max(Number(p.joined_at_round||1),lateArrivals.get(id)||0);if(Number(r.round_number)<joined||onCourt.has(id)||voluntary.has(`${r.id}|${id}`))continue;
        // Players absent or withdrawn are not assumed to be compulsory benches.
        if(['injured','left','no_show','withdrawn','replaced','late_not_arrived','temporarily_unavailable','voluntary_rest'].includes(p.status))continue;
        actualBenchCounts.set(id,(actualBenchCounts.get(id)||0)+1);if(String(r.id)===String(currentRound.id))lastBenchIds.add(id);
      }}
      // Last court actually played, not the bench round or a proposed draw.
      const lastPlayedCourt=new Map<string,number>();
      for(const r of [...validHistory].sort((a:any,b:any)=>Number(a.round_number)-Number(b.round_number))){
        for(const slot of historySlots||[])if(String(slot.round_id)===String(r.id))lastPlayedCourt.set(String(slot.participant_id),Number(slot.ladder_court_rank));
      }
      const currentCourtIds=new Set(courts.flatMap((c:any)=>[...c.teamA,...c.teamB])); const currentBenchIds=new Set(eligible.map((p:any)=>p.id).filter((id:string)=>!currentCourtIds.has(id))); const court1Ids=new Set(courts.find((c:any)=>c.courtRank===1)?[...courts.find((c:any)=>c.courtRank===1).teamA,...courts.find((c:any)=>c.courtRank===1).teamB]:[]);
      const currentCourtRank:any={};for(const c of courts)for(const id of [...c.teamA,...c.teamB])currentCourtRank[id]=c.courtRank;
      const destinationRank:any={};for(const c of courts){const side=results[c.courtRank];const winners=side==='A'?c.teamA:c.teamB;const losers=side==='A'?c.teamB:c.teamA;for(const id of winners)destinationRank[id]=Math.max(1,c.courtRank-1);for(const id of losers)destinationRank[id]=Math.min(currentActiveCourts,c.courtRank+1);}for(const p of eligible)if(destinationRank[p.id]==null)destinationRank[p.id]=currentActiveCourts;
      // Court 1 is always King Court. This field now means consecutive COURT 1 WINS.
      const currentCourt1Match=playableMatches.find((m:any)=>Number(m.ladder_court_rank)===1);const currentCourt1Winners=new Set<string>();if(currentCourt1Match){const ids=currentCourt1Match.winner_side==='A'?(currentCourt1Match.team_a_participant_ids||[]):(currentCourt1Match.team_b_participant_ids||[]);for(const id of ids)currentCourt1Winners.add(String(id));}
      const projected=eligible.map((p:any)=>{const onCourt=currentCourtIds.has(p.id),onCourt1=court1Ids.has(p.id),wonCourt1=onCourt1&&currentCourt1Winners.has(String(p.id));return{...p,rounds_played:Number(p.rounds_played||0)+(onCourt?1:0),fairness_benches:actualBenchCounts.get(String(p.id))||0,consecutive_rounds_played:onCourt?Number(p.consecutive_rounds_played||0)+1:0,consecutive_court1_rounds:wonCourt1?Number(p.consecutive_court1_rounds||0)+1:0,court1_rounds:Number(p.court1_rounds||0)+(onCourt1?1:0),_previousBench:lastBenchIds.has(String(p.id))};});
      const benchPlaces=eligible.length-activeCourts*4;
      const lockedIds=new Set(activeLocks.flatMap((l:any)=>[String(l.participant1_id),String(l.participant2_id)]));
      // Fairness-first: bench history outranks sporting results. Locked pairs are
      // inseparable groups; if their constraints prevent a fair allocation, fail
      // safely rather than silently splitting a pair.
      const groups:any[]=[];const grouped=new Set<string>();
      for(const lock of activeLocks){const ids=[String(lock.participant1_id),String(lock.participant2_id)];if(ids.every(id=>projected.some((p:any)=>String(p.id)===id))){groups.push(projected.filter((p:any)=>ids.includes(String(p.id))));ids.forEach(id=>grouped.add(id));}}
      for(const p of projected)if(!grouped.has(String(p.id)))groups.push([p]);
      const ordered=groups.sort((a:any,b:any)=>Math.min(...a.map((p:any)=>Number(p.fairness_benches||0)))-Math.min(...b.map((p:any)=>Number(p.fairness_benches||0)))||Number(a.some((p:any)=>p._previousBench))-Number(b.some((p:any)=>p._previousBench))||stableHash(`${session.random_seed}|r${nextNumber}|${a[0].id}`)-stableHash(`${session.random_seed}|r${nextNumber}|${b[0].id}`));
      // Bounded dynamic programming: at most benchPlaces + 1 states per group.
      const states:any[]=Array(benchPlaces+1).fill(null);states[0]={ids:[],penalty:0};
      for(const g of ordered){const cost=g.reduce((sum:number,p:any)=>sum+Number(p.fairness_benches||0)*10000+Number(p._previousBench)*1000,0);for(let n=benchPlaces;n>=g.length;n--){const prior=states[n-g.length];if(!prior)continue;const candidate={ids:[...prior.ids,...g.map((p:any)=>String(p.id))],penalty:prior.penalty+cost};if(!states[n]||candidate.penalty<states[n].penalty)states[n]=candidate;}}
      const best=states[benchPlaces];
      // If locks make the automated allocation impossible, relax the locks as an advisory preference.
      const selected:string[]=best?.ids||[...projected].sort((a:any,b:any)=>Number(a.fairness_benches)-Number(b.fairness_benches)||Number(a._previousBench)-Number(b._previousBench)||stableHash(`${session.random_seed}|fallback|${a.id}`)-stableHash(`${session.random_seed}|fallback|${b.id}`)).slice(0,benchPlaces).map((p:any)=>String(p.id));
      const selectedSet=new Set(selected); let finalSlots:any[]=[];
      let drawLocks=best?activeLocks:[];
      try {
      if(activeCourts===currentActiveCourts){
        const destinations=sportingDestinations(courts,results); const sportingSlots:any[]=[];
        for(const [rankText,d] of Object.entries(destinations) as any){const rank=Number(rankText);const split=crossSplit(d.pairOne,d.pairTwo,partnerCounts,`${session.random_seed}|r${nextNumber}|c${rank}`,drawLocks);for(const [side,ids] of [['A',split.teamA],['B',split.teamB]] as any){for(let i=0;i<2;i++)sportingSlots.push({participant_id:ids[i],ladder_court_rank:rank,team_side:side,slot_number:i+1,destination_from_prior_round:rank});}}
        const sportingSet=new Set(sportingSlots.map((s:any)=>s.participant_id)); const outgoing=sportingSlots.filter((s:any)=>selectedSet.has(s.participant_id)).sort((a:any,b:any)=>a.ladder_court_rank-b.ladder_court_rank||String(a.team_side).localeCompare(String(b.team_side))||a.slot_number-b.slot_number); const replacements=projected.filter((p:any)=>!sportingSet.has(p.id)&&!selectedSet.has(p.id)).map((p:any)=>p.id).sort((a:string,b:string)=>stableHash(`${session.random_seed}|r${nextNumber}|${a}`)-stableHash(`${session.random_seed}|r${nextNumber}|${b}`));
        if(outgoing.length!==replacements.length)return Response.json({ error:'Fairness substitution invariant failed while generating the next round.' }, { status:409 }); // Minimum-cost assignment of returning bench players to the vacated sporting slots.
        // Preferences are soft, never eligibility restrictions. Bench fairness is
        // already decided above. A bench return must not earn an easy promotion.
        // Explicit agreed preference order (court 1 is King Court).
        const returnPreference:any={1:[1,2,3,4],2:[2,3,4,1],3:[3,4,2,1],4:[4,3,2,1]};
        const assignmentCost=(id:string,slot:any)=>{
          const previous=lastPlayedCourt.get(String(id));if(!previous)return 0;
          const court=Number(slot.ladder_court_rank);
          const order=(returnPreference[previous]||Array.from({length:activeCourts},(_:any,i:number)=>i+1)).filter((rank:number)=>rank<=activeCourts);
          const preferenceIndex=order.indexOf(court);
          return preferenceIndex>=0?preferenceIndex:activeCourts;
        };
        const memo=new Map<string,{cost:number,ids:string[]}>();
        const optimise=(index:number,mask:number):{cost:number,ids:string[]}=>{
          if(index===outgoing.length)return {cost:0,ids:[]};
          const key=`${index}|${mask}`;const cached=memo.get(key);if(cached)return cached;
          let best:{cost:number,ids:string[]}|null=null;
          for(let i=0;i<replacements.length;i++)if(!(mask&(1<<i))){const next=optimise(index+1,mask|(1<<i));const candidate={cost:assignmentCost(replacements[i],outgoing[index])+next.cost,ids:[replacements[i],...next.ids]};if(!best||candidate.cost<best.cost)best=candidate;}
          memo.set(key,best!);return best!;
        };
        // Typical four-court sessions have at most three bench substitutions.
        const assigned=outgoing.length<=12?optimise(0,0).ids:replacements;
        const replacementFor=new Map(outgoing.map((s:any,i:number)=>[s.participant_id,assigned[i]])); finalSlots=sportingSlots.map((s:any)=>replacementFor.has(s.participant_id)?{...s,replacement_for_participant_id:s.participant_id,participant_id:replacementFor.get(s.participant_id),assignment_type:'fairness_return'}:{...s,assignment_type:'sporting_movement'});
      }else{
        const activeIds=projected.filter((p:any)=>!selectedSet.has(p.id)).map((p:any)=>p.id).sort((a:string,b:string)=>Number(destinationRank[a]||99)-Number(destinationRank[b]||99)||Number(currentCourtRank[a]||99)-Number(currentCourtRank[b]||99)||stableHash(`${session.random_seed}|court-transition|r${nextNumber}|${a}`)-stableHash(`${session.random_seed}|court-transition|r${nextNumber}|${b}`));
        if(activeIds.length!==activeCourts*4)return Response.json({error:'Court transition did not produce exactly four players per active court.'},{status:409});
        for(let rank=1;rank<=activeCourts;rank++){const four=activeIds.slice((rank-1)*4,rank*4);const split=splitFour(four,partnerCounts,`${session.random_seed}|court-transition|r${nextNumber}|c${rank}`,drawLocks);for(const [side,ids] of [['A',split.teamA],['B',split.teamB]] as any)for(let i=0;i<2;i++)finalSlots.push({participant_id:ids[i],ladder_court_rank:rank,team_side:side,slot_number:i+1,assignment_type:'sporting_movement',destination_from_prior_round:destinationRank[ids[i]]});}
      }
      // Persistent host pair locks are a sporting invariant, not a warning preference.
      // Auto-repair the generated proposal before any RoundSlot/Match is persisted.
      finalSlots=enforcePersistentLocks(finalSlots,drawLocks,new Set(eligible.map((p:any)=>String(p.id))));
      for(const lock of drawLocks){const a=String(lock.participant1_id),b=String(lock.participant2_id);const sa=finalSlots.find((s:any)=>String(s.participant_id)===a),sb=finalSlots.find((s:any)=>String(s.participant_id)===b);if(sa&&sb&&(Number(sa.ladder_court_rank)!==Number(sb.ladder_court_rank)||String(sa.team_side)!==String(sb.team_side)))return Response.json({error:`Locked pair ${lock.pair_name||''} could not be kept together automatically.`},{status:409});}
      } catch(drawError){
        // Retry without advisory partnership constraints; host can amend the proposal.
        drawLocks=[];finalSlots=[];
        const activeIds=projected.filter((p:any)=>!selectedSet.has(String(p.id))).map((p:any)=>String(p.id)).sort((a:string,b:string)=>Number(destinationRank[a]||99)-Number(destinationRank[b]||99)||stableHash(`${session.random_seed}|recovery|${a}`)-stableHash(`${session.random_seed}|recovery|${b}`));
        for(let rank=1;rank<=activeCourts;rank++){const four=activeIds.slice((rank-1)*4,rank*4);const split=splitFour(four,partnerCounts,`${session.random_seed}|recovery|${rank}`,[]);for(const [side,ids] of [['A',split.teamA],['B',split.teamB]] as any)for(let i=0;i<2;i++)finalSlots.push({participant_id:ids[i],ladder_court_rank:rank,team_side:side,slot_number:i+1,assignment_type:'host_review_recovery'});}
      }
      const generationWarnings=pairWarnings(finalSlots,activeLocks);
      const existingNext=(rounds||[]).filter((r:any)=>Number(r.round_number)===nextNumber&&!['superseded','abandoned'].includes(r.status)).sort((a:any,b:any)=>Number(b.proposal_revision||0)-Number(a.proposal_revision||0))[0];
      if(existingNext){
        session=await withRateLimitRetry('prepare reconcile existing round',()=>base44.asServiceRole.entities.KotcSession.update(session.id,{revision:currentSessionRevision+1,last_command_id:commandId,current_round_number:nextNumber,current_round_id:existingNext.id}));
        result={success:true,duplicateGenerationPrevented:true,session,round:existingNext};
        await base44.asServiceRole.entities.KotcCommandLog.update(commandLog.id,{status:'applied',applied_session_revision:Number(session.revision||currentSessionRevision),result_json:JSON.stringify(result),applied_at:nowIso()});
        return Response.json(result);
      }
      const newRound=await withRateLimitRetry('prepare create round',()=>base44.asServiceRole.entities.KotcRound.create({tenant_id:session.tenant_id,club_id:session.club_id,session_id:session.id,round_number:nextNumber,status:'proposed',proposal_revision:1,active_court_count:activeCourts,bench_count:benchPlaces,generated_by_command_id:commandId,engine_input_hash:String(stableHash(JSON.stringify({results,selected,currentActiveCourts,activeCourts}))),engine_output_hash:String(stableHash(JSON.stringify(finalSlots)))}));
      const slotCreates=finalSlots.map((s:any)=>({tenant_id:session.tenant_id,club_id:session.club_id,session_id:session.id,round_id:newRound.id,round_number:nextNumber,ladder_court_rank:s.ladder_court_rank,team_side:s.team_side,slot_number:s.slot_number,participant_id:s.participant_id,assignment_type:s.assignment_type,assignment_revision:1,replacement_for_participant_id:s.replacement_for_participant_id,destination_from_prior_round:s.destination_from_prior_round}));
      const matchCreates=Array.from({length:activeCourts},(_,idx)=>{const rank=idx+1,ss=finalSlots.filter((s:any)=>s.ladder_court_rank===rank);return{tenant_id:session.tenant_id,club_id:session.club_id,session_id:session.id,round_id:newRound.id,round_number:nextNumber,ladder_court_rank:rank,team_a_participant_ids:ss.filter((s:any)=>s.team_side==='A').sort((a:any,b:any)=>a.slot_number-b.slot_number).map((s:any)=>s.participant_id),team_b_participant_ids:ss.filter((s:any)=>s.team_side==='B').sort((a:any,b:any)=>a.slot_number-b.slot_number).map((s:any)=>s.participant_id),status:'scheduled',revision:0,correction_count:0};});
      const returningIds=new Set((participants||[]).filter((p:any)=>['temporarily_unavailable','voluntary_rest'].includes(p.status)&&Number(p.available_again_from_round||0)>0&&nextNumber>=Number(p.available_again_from_round)).map((p:any)=>String(p.id)));
      const participantUpdates=projected.map((p:any)=>({id:p.id,rounds_played:p.rounds_played,fairness_benches:p.fairness_benches,consecutive_rounds_played:p.consecutive_rounds_played,consecutive_court1_rounds:p.consecutive_court1_rounds,court1_rounds:p.court1_rounds,...(returningIds.has(String(p.id))?{status:'present',availability_effective_from_round:null,available_again_from_round:null}:{})}));
      const participationEvents=[...[...returningIds].map((id:string)=>({tenant_id:session.tenant_id,club_id:session.club_id,session_id:session.id,participant_id:id,round_id:newRound.id,round_number:nextNumber,event_type:'returned_available',effective_from_round:nextNumber,fairness_credit:false,command_id:commandId,recorded_by_user_id:user.id,occurred_at:now}))];
      // Base44 live-session rule: keep child writes batched, but do NOT fire the batches
      // concurrently. Concurrent provider calls can trip Base44's burst limit even when
      // the total request count is modest. Each batch retries 429s with backoff.
      if(slotCreates.length)await withRateLimitRetry('prepare round slots',()=>base44.asServiceRole.entities.KotcRoundSlot.bulkCreate(slotCreates));
      if(matchCreates.length)await withRateLimitRetry('prepare round matches',()=>base44.asServiceRole.entities.KotcMatch.bulkCreate(matchCreates));
      if(participantUpdates.length)await withRateLimitRetry('prepare participant counters',()=>base44.asServiceRole.entities.KotcSessionParticipant.bulkUpdate(participantUpdates));
      if(participationEvents.length)await withRateLimitRetry('prepare participation events',()=>base44.asServiceRole.entities.KotcParticipationEvent.bulkCreate(participationEvents));
      if(currentRound.status!=='completed')await withRateLimitRetry('prepare close current round',()=>base44.asServiceRole.entities.KotcRound.update(currentRound.id,{status:'completed',completed_at:now}));
      session=await withRateLimitRetry('prepare advance session',()=>base44.asServiceRole.entities.KotcSession.update(session.id,{revision:currentSessionRevision+1,last_command_id:commandId,current_round_number:nextNumber,current_round_id:newRound.id}));
      result={success:true,session,round:newRound,benchParticipantIds:selected,warnings:generationWarnings};
      if(activeCourts!==currentActiveCourts){try{await base44.asServiceRole.entities.AuditLog.create({tenant_id:session.tenant_id,club_id:session.club_id,user_id:user.id,action:'kotc_court_count_transition',entity_type:'KotcRound',entity_id:newRound.id,scope_type:'KotcSession',scope_id:session.id,before_state:JSON.stringify({activeCourts:currentActiveCourts,eligiblePlayers:currentCourtIds.size}),after_state:JSON.stringify({activeCourts,eligiblePlayers:eligible.length,benchPlaces}),reason:'Availability change required safe court-count remap'});}catch(error){console.warn('KOTC court transition audit skipped',{sessionId:session.id,error:String((error as any)?.message||error)});}}
      await createSnapshot(base44,session,commandId,'round_completed',user.id);
    } else if (commandType === 'set_participant_status') {
      const participants=await base44.asServiceRole.entities.KotcSessionParticipant.filter({id:body.participantId,session_id:session.id});
      const participant=participants?.[0]; if(!participant)return Response.json({error:'Participant not found.'},{status:404});
      const action=String(body.statusAction||''); const currentRoundNumber=Math.max(1,Number(session.current_round_number||1));
      const rounds=await base44.asServiceRole.entities.KotcRound.filter({id:session.current_round_id,session_id:session.id}); const round=rounds?.[0]||null;
      const effectiveRound=round&&['started','completed'].includes(round.status)?currentRoundNumber+1:currentRoundNumber;
      const update:any={}; let eventType='manual_override'; let reason=String(body.reason||'').trim();
      if(action==='voluntary_rest'){update.status='voluntary_rest';update.availability_effective_from_round=effectiveRound;update.available_again_from_round=effectiveRound+1;eventType='voluntary_rest';reason=reason||'Host marked one-round voluntary rest';}
      else if(action==='temporarily_unavailable'){update.status='temporarily_unavailable';update.availability_effective_from_round=effectiveRound;update.available_again_from_round=body.availableAgainFromRound?Number(body.availableAgainFromRound):undefined;eventType='temporary_absence';reason=reason||'Host marked temporarily unavailable';}
      else if(action==='injured'){update.status='injured';update.availability_effective_from_round=effectiveRound;eventType='injury';reason=reason||'Host marked injured';}
      else if(action==='remove_from_roster'){update.status='withdrawn';update.availability_effective_from_round=effectiveRound;update.left_after_round=Math.max(0,effectiveRound-1);eventType='withdrawn';reason=reason||'Host removed player from active session roster';}
      else if(action==='late_not_arrived'){update.status='late_not_arrived';update.availability_effective_from_round=effectiveRound;eventType='late_not_arrived';reason=reason||'Host marked late/not arrived';}
      else if(action==='no_show'){update.status='no_show';update.availability_effective_from_round=effectiveRound;eventType='no_show';reason=reason||'Host marked no-show';}
      else if(action==='scheduled_departure'){const raw=String(body.departureTime||'').trim();if(!/^\d{2}:\d{2}$/.test(raw))return Response.json({error:'Choose a valid departure time.'},{status:400});const [hh,mm]=raw.split(':').map(Number);if(hh>23||mm>59)return Response.json({error:'Departure time must be between 00:00 and 23:59.'},{status:400});const scheduled=new Date();scheduled.setHours(hh,mm,0,0);if(scheduled.getTime()<Date.now()-60*60*1000)scheduled.setDate(scheduled.getDate()+1);update.status='present';update.scheduled_departure_at=scheduled.toISOString();eventType='leaving_early';reason=reason||`Host scheduled departure at ${raw}`;}
      else if(action==='leaving_early'){update.status='leaving_early';update.availability_effective_from_round=effectiveRound;update.left_after_round=Math.max(0,effectiveRound-1);eventType='leaving_early';reason=reason||'Host marked leaving early';}
      else if(action==='back_available'){update.status='present';update.availability_effective_from_round=null;update.available_again_from_round=null;update.left_after_round=null;update.scheduled_departure_at=null;eventType='returned_available';reason=reason||'Host returned player to available';}
      else return Response.json({error:'Unknown participant status action.'},{status:400});
      // Pre-start departure: replace only the affected slot with an available bench player.
      // Never regenerate the draw or change unrelated courts. If no bench player is
      // available, keep the removal and tell the host a court still needs attention.
      let automaticSubstitution:any=null;
      if(['remove_from_roster','injured','no_show','leaving_early'].includes(action)&&round?.status==='proposed'){
        const [roundSlots,roster,roundMatches,pairLocks]=await Promise.all([
          base44.asServiceRole.entities.KotcRoundSlot.filter({round_id:round.id,session_id:session.id}),
          base44.asServiceRole.entities.KotcSessionParticipant.filter({session_id:session.id}),
          base44.asServiceRole.entities.KotcMatch.filter({round_id:round.id,session_id:session.id}),
          base44.asServiceRole.entities.KotcFixedPair.filter({session_id:session.id,status:'active'})
        ]);
        const affected=(roundSlots||[]).find((slot:any)=>String(slot.participant_id)===String(participant.id));
        if(affected){
          const assigned=new Set((roundSlots||[]).map((slot:any)=>String(slot.participant_id)));
          const bench=(roster||[]).filter((p:any)=>!assigned.has(String(p.id))&&String(p.id)!==String(participant.id)&&['present','registered','confirmed'].includes(p.status)&&!(p.scheduled_departure_at&&Date.parse(p.scheduled_departure_at)<=Date.now())).sort((a:any,b:any)=>String(a.id).localeCompare(String(b.id)));
          const locked=(pairLocks||[]).some((lock:any)=>[String(lock.participant1_id),String(lock.participant2_id)].includes(String(participant.id)));
          const match=(roundMatches||[]).find((m:any)=>Number(m.ladder_court_rank)===Number(affected.ladder_court_rank));
          if(bench.length&&!locked&&match?.status==='scheduled'&&match.team_a_score==null&&match.team_b_score==null&&!match.scoring_lock_owner){
            const incoming=bench[0];const side=affected.team_side==='A'?'team_a_participant_ids':'team_b_participant_ids';const oldIds=[...(match[side]||[])].map(String);
            if(oldIds.includes(String(participant.id))){
              await withRateLimitRetry('automatic bench match substitution',()=>base44.asServiceRole.entities.KotcMatch.update(match.id,{[side]:oldIds.map((id:string)=>id===String(participant.id)?String(incoming.id):id),revision:Number(match.revision||0)+1,command_id:commandId}));
              await withRateLimitRetry('automatic bench slot substitution',()=>base44.asServiceRole.entities.KotcRoundSlot.update(affected.id,{participant_id:incoming.id,assignment_type:'manual_override',replacement_for_participant_id:participant.id,assignment_revision:Number(affected.assignment_revision||1)+1}));
              await withRateLimitRetry('automatic bench proposal revision',()=>base44.asServiceRole.entities.KotcRound.update(round.id,{proposal_revision:Number(round.proposal_revision||1)+1}));
              automaticSubstitution={outgoingParticipantId:participant.id,incomingParticipantId:incoming.id,incomingName:incoming.display_name,courtRank:affected.ladder_court_rank};
              await base44.asServiceRole.entities.AuditLog.create({tenant_id:session.tenant_id,club_id:session.club_id,user_id:user.id,action:'kotc_automatic_bench_substitution',entity_type:'KotcRound',entity_id:round.id,scope_type:'KotcSession',scope_id:session.id,after_state:JSON.stringify(automaticSubstitution),reason:'Host removed unavailable player before round started'});
            }
          }
        }
      }
      const updated=await base44.asServiceRole.entities.KotcSessionParticipant.update(participant.id,update);
      // Pre-start roster changes must never auto-redraw or silently rewrite the published draw.
      // The host replaces an unavailable court player with a bench player in the same visible slot,
      // then saves/starts that exact adjusted proposal.
      await base44.asServiceRole.entities.KotcParticipationEvent.create({tenant_id:session.tenant_id,club_id:session.club_id,session_id:session.id,participant_id:participant.id,round_id:round?.id,round_number:effectiveRound,event_type:eventType,effective_from_round:effectiveRound,effective_to_round:action==='voluntary_rest'?effectiveRound:undefined,fairness_credit:false,reason,command_id:commandId,recorded_by_user_id:user.id,occurred_at:now});
      await base44.asServiceRole.entities.AuditLog.create({tenant_id:session.tenant_id,club_id:session.club_id,user_id:user.id,action:'kotc_participant_status_changed',entity_type:'KotcSessionParticipant',entity_id:participant.id,scope_type:'KotcSession',scope_id:session.id,before_state:JSON.stringify({status:participant.status,availability_effective_from_round:participant.availability_effective_from_round,available_again_from_round:participant.available_again_from_round}),after_state:JSON.stringify(update),reason});
      session=await base44.asServiceRole.entities.KotcSession.update(session.id,{revision:currentSessionRevision+1,last_command_id:commandId});
      result={success:true,session,participant:updated,effectiveRound,automaticSubstitution};
    } else if (commandType === 'replace_proposed_player') {
      // Surgical one-slot substitution: preserve all other courts, teams and player links.
      const round=(await withRateLimitRetry('substitution round',()=>base44.asServiceRole.entities.KotcRound.filter({id:body.roundId||session.current_round_id,session_id:session.id})))?.[0];
      if(!round||round.status!=='proposed')return Response.json({error:'Only an unstarted proposed round can be substituted.'},{status:409});
      if(Number(body.expectedProposalRevision)!==Number(round.proposal_revision||1))return Response.json({error:'The draw has changed. Refresh before substituting.',conflict:true,currentProposalRevision:Number(round.proposal_revision||1)},{status:409});
      const outgoingId=String(body.outgoingParticipantId||''),incomingId=String(body.incomingParticipantId||'');
      if(!outgoingId||!incomingId||outgoingId===incomingId)return Response.json({error:'Choose two different participants.'},{status:400});
      const [participants,slots,matches,locks]=await Promise.all([
        base44.asServiceRole.entities.KotcSessionParticipant.filter({session_id:session.id}),
        base44.asServiceRole.entities.KotcRoundSlot.filter({round_id:round.id,session_id:session.id}),
        base44.asServiceRole.entities.KotcMatch.filter({round_id:round.id,session_id:session.id}),
        base44.asServiceRole.entities.KotcFixedPair.filter({session_id:session.id,status:'active'})
      ]);
      const incoming=(participants||[]).find((p:any)=>String(p.id)===incomingId);
      const slot=(slots||[]).find((s:any)=>String(s.participant_id)===outgoingId);
      if(!slot||!incoming)return Response.json({error:'Substitution participants or court slot not found.'},{status:404});
      if((slots||[]).some((s:any)=>String(s.participant_id)===incomingId))return Response.json({error:'Replacement is already assigned to a court.'},{status:409});
      if(!['present','registered','confirmed'].includes(incoming.status)||incoming.scheduled_departure_at&&Date.parse(incoming.scheduled_departure_at)<=Date.now())return Response.json({error:'Replacement is not currently available.'},{status:409});
      if((locks||[]).some((l:any)=>[String(l.participant1_id),String(l.participant2_id)].includes(outgoingId)))return Response.json({error:'A locked partnership cannot be split by a single-player substitution. Unlock the pair or adjust the proposed round first.'},{status:409});
      const match=(matches||[]).find((m:any)=>Number(m.ladder_court_rank)===Number(slot.ladder_court_rank));
      if(!match||match.status!=='scheduled'||match.team_a_score!=null||match.team_b_score!=null||match.scoring_lock_owner)return Response.json({error:'This court is not available for substitution because scoring has started or is claimed.'},{status:409});
      const side=slot.team_side==='A'?'team_a_participant_ids':'team_b_participant_ids';
      const original=[...(match[side]||[])].map(String);
      if(!original.includes(outgoingId))return Response.json({error:'Court assignments are out of sync. Refresh before substituting.'},{status:409});
      const replacement=original.map((id:string)=>id===outgoingId?incomingId:id);
      await withRateLimitRetry('substitute match',()=>base44.asServiceRole.entities.KotcMatch.update(match.id,{[side]:replacement,revision:Number(match.revision||0)+1,command_id:commandId}));
      await withRateLimitRetry('substitute slot',()=>base44.asServiceRole.entities.KotcRoundSlot.update(slot.id,{participant_id:incomingId,assignment_type:'manual_override',replacement_for_participant_id:outgoingId,assignment_revision:Number(slot.assignment_revision||1)+1}));
      const updatedRound=await withRateLimitRetry('substitution proposal revision',()=>base44.asServiceRole.entities.KotcRound.update(round.id,{proposal_revision:Number(round.proposal_revision||1)+1}));
      session=await withRateLimitRetry('substitution session revision',()=>base44.asServiceRole.entities.KotcSession.update(session.id,{revision:currentSessionRevision+1,last_command_id:commandId}));
      try{await base44.asServiceRole.entities.AuditLog.create({tenant_id:session.tenant_id,club_id:session.club_id,user_id:user.id,action:'kotc_surgical_substitution',entity_type:'KotcRound',entity_id:round.id,scope_type:'KotcSession',scope_id:session.id,before_state:JSON.stringify({slotId:slot.id,participantId:outgoingId}),after_state:JSON.stringify({slotId:slot.id,participantId:incomingId}),reason:String(body.reason||'Host replaced unavailable player')});}catch(error){console.warn('KOTC substitution audit unavailable',String(error));}
      result={success:true,session,round:updatedRound,substitution:{outgoingParticipantId:outgoingId,incomingParticipantId:incomingId,courtRank:slot.ladder_court_rank},otherCourtsPreserved:true};
    } else if (commandType === 'bulk_roster_change') {
      // Single host command: record several departures without regenerating a published draw.
      const changes=Array.isArray(body.changes)?body.changes:[];
      if(!changes.length||changes.length>32)return Response.json({error:'Provide 1 to 32 roster changes.'},{status:400});
      const ids=changes.map((c:any)=>String(c.participantId||''));
      if(ids.some((id:string)=>!id)||new Set(ids).size!==ids.length)return Response.json({error:'Each player must appear once.'},{status:400});
      const permitted=new Set(['injured','no_show','leaving_early','late_not_arrived','back_available']);
      if(changes.some((c:any)=>!permitted.has(String(c.statusAction||''))))return Response.json({error:'Unsupported bulk roster action.'},{status:400});
      const participants=await withRateLimitRetry('bulk roster participants',()=>base44.asServiceRole.entities.KotcSessionParticipant.filter({session_id:session.id}));
      const byId=new Map((participants||[]).map((p:any)=>[String(p.id),p]));
      if(ids.some((id:string)=>!byId.has(id)))return Response.json({error:'One or more players are not in this session.'},{status:404});
      const round=(await base44.asServiceRole.entities.KotcRound.filter({id:session.current_round_id,session_id:session.id}))?.[0]||null;
      const effectiveRound=round&&['started','completed'].includes(round.status)?Number(session.current_round_number||1)+1:Math.max(1,Number(session.current_round_number||1));
      // A proposed round is immutable until the host explicitly replaces its affected slots.
      // Reject changes that would strand an unavailable player in the published proposal.
      if(round?.status==='proposed'){
        const slots=await withRateLimitRetry('bulk roster proposed slots',()=>base44.asServiceRole.entities.KotcRoundSlot.filter({round_id:round.id,session_id:session.id}));
        const assigned=new Set((slots||[]).map((s:any)=>String(s.participant_id)));
        const conflicts=changes.filter((c:any)=>c.statusAction!=='back_available'&&assigned.has(String(c.participantId)));
        if(conflicts.length)return Response.json({error:'One or more departing players are assigned to the proposed round. Replace those court slots first; no roster statuses were changed.',requiresCourtSubstitution:true,participantIds:conflicts.map((c:any)=>String(c.participantId))},{status:409});
      }
      const applied:any[]=[];
      for(const change of changes){
        const participant=byId.get(String(change.participantId));
        const action=String(change.statusAction);
        const update:any=action==='back_available'?{status:'present',availability_effective_from_round:null,available_again_from_round:null,left_after_round:null,scheduled_departure_at:null}:{
          status:action,availability_effective_from_round:effectiveRound,
          ...(action==='leaving_early'?{left_after_round:Math.max(0,effectiveRound-1)}:{})
        };
        await withRateLimitRetry('bulk roster update',()=>base44.asServiceRole.entities.KotcSessionParticipant.update(participant.id,update));
        applied.push({participantId:participant.id,previousStatus:participant.status,status:update.status});
        try{await withRateLimitRetry('bulk roster participation event',()=>base44.asServiceRole.entities.KotcParticipationEvent.create({tenant_id:session.tenant_id,club_id:session.club_id,session_id:session.id,participant_id:participant.id,round_id:round?.id,round_number:effectiveRound,event_type:action==='back_available'?'returned_available':action==='injured'?'injury':action,effective_from_round:effectiveRound,fairness_credit:false,reason:String(body.reason||'Host batch roster change'),command_id:commandId,recorded_by_user_id:user.id,occurred_at:nowIso()}));}catch(error){console.warn('KOTC bulk participation event unavailable',String(error));}
      }
      session=await withRateLimitRetry('bulk roster session revision',()=>base44.asServiceRole.entities.KotcSession.update(session.id,{revision:currentSessionRevision+1,last_command_id:commandId}));
      try{await base44.asServiceRole.entities.AuditLog.create({tenant_id:session.tenant_id,club_id:session.club_id,user_id:user.id,action:'kotc_bulk_roster_change',entity_type:'KotcSession',entity_id:session.id,scope_type:'KotcSession',scope_id:session.id,after_state:JSON.stringify(applied),reason:String(body.reason||'Host batch roster update')});}catch(error){console.warn('KOTC bulk roster audit unavailable',String(error));}
      result={success:true,session,changes:applied,effectiveRound,drawPreserved:true,requiresCourtSubstitution:!!round&&['proposed','started'].includes(round.status)};
    } else if (commandType === 'restore_participant_status') {
      const participants=await base44.asServiceRole.entities.KotcSessionParticipant.filter({id:body.participantId,session_id:session.id});
      const participant=participants?.[0]; if(!participant)return Response.json({error:'Participant not found.'},{status:404});
      const allowedStatuses=['registered','confirmed','present','late_not_arrived','temporarily_unavailable','voluntary_rest','injured','leaving_early','left','no_show','withdrawn','replaced'];
      const restoreStatus=String(body.restoreStatus||'present');if(!allowedStatuses.includes(restoreStatus))return Response.json({error:'Cannot restore that participant status.'},{status:400});
      const restored=await base44.asServiceRole.entities.KotcSessionParticipant.update(participant.id,{status:restoreStatus,availability_effective_from_round:body.restoreAvailabilityEffectiveFromRound??null,available_again_from_round:body.restoreAvailableAgainFromRound??null,left_after_round:body.restoreLeftAfterRound??null,scheduled_departure_at:body.restoreScheduledDepartureAt??null});
      await base44.asServiceRole.entities.AuditLog.create({tenant_id:session.tenant_id,club_id:session.club_id,user_id:user.id,action:'kotc_participant_status_restored',entity_type:'KotcSessionParticipant',entity_id:participant.id,scope_type:'KotcSession',scope_id:session.id,before_state:JSON.stringify({status:participant.status,availability_effective_from_round:participant.availability_effective_from_round,available_again_from_round:participant.available_again_from_round,left_after_round:participant.left_after_round,scheduled_departure_at:participant.scheduled_departure_at}),after_state:JSON.stringify({status:restoreStatus}),reason:String(body.reason||'Host undo roster change').trim()});
      session=await base44.asServiceRole.entities.KotcSession.update(session.id,{revision:currentSessionRevision+1,last_command_id:commandId});
      result={success:true,session,participant:restored};
    } else if (commandType === 'adjust_proposed_round') {
      const rounds = await base44.asServiceRole.entities.KotcRound.filter({ id:body.roundId, session_id:session.id });
      const round = rounds?.[0];
      if (!round) return Response.json({ error:'Round not found.' }, { status:404 });
      if (round.status !== 'proposed') return Response.json({ error:'Only a proposed round can be manually adjusted.' }, { status:409 });
      const currentProposalRevision = Number(round.proposal_revision || 1);
      if (Number(body.expectedProposalRevision) !== currentProposalRevision) return Response.json({ conflict:true, error:'Round proposal changed since you opened it.', currentProposalRevision }, { status:409 });
      const slots = (await base44.asServiceRole.entities.KotcRoundSlot.filter({ round_id:round.id, session_id:session.id })).sort((a:any,b:any)=>Number(a.ladder_court_rank)-Number(b.ladder_court_rank)||String(a.team_side).localeCompare(String(b.team_side))||Number(a.slot_number)-Number(b.slot_number));
      if (!slots.length) return Response.json({ error:'Round has no slots to adjust.' }, { status:409 });
      const requested = body.slotParticipantIds || {};
      const originalIds = slots.map((s:any)=>String(s.participant_id));
      const nextIds = slots.map((s:any)=>String(requested[s.id] || s.participant_id));
      if (new Set(nextIds).size !== nextIds.length) return Response.json({ error:'A player cannot appear in more than one slot.' }, { status:400 });
      const participants = await base44.asServiceRole.entities.KotcSessionParticipant.filter({ session_id:session.id });
      const eligibleList=(participants||[]).filter((p:any)=>['registered','confirmed','present','leaving_early'].includes(p.status)&&!(p.scheduled_departure_at&&Date.parse(p.scheduled_departure_at)<=Date.now())&&!(p.availability_effective_from_round&&Number(p.availability_effective_from_round)<=Number(round.round_number)&&['leaving_early','injured','no_show','withdrawn'].includes(p.status)));
      const eligible = new Set(eligibleList.map((p:any)=>String(p.id)));
      if (nextIds.some((id:string)=>!eligible.has(id))) return Response.json({ error:'Unavailable, injured, left or withdrawn players cannot be placed on court.' }, { status:400 });
      if(nextIds.length!==Number(round.active_court_count||0)*4)return Response.json({error:'Round must have exactly four players on every active court.'},{status:400});
      const pairLocks=(await base44.asServiceRole.entities.KotcFixedPair.filter({session_id:session.id,status:'active'})).filter((l:any)=>l.pair_source==='host_selected');
      const warnings=pairWarnings(slots.map((slot:any,i:number)=>({...slot,participant_id:nextIds[i]})),pairLocks);
      const before = slots.map((s:any)=>({slotId:s.id,court:Number(s.ladder_court_rank),team:s.team_side,slot:Number(s.slot_number),participantId:String(s.participant_id)}));
      const changed:any[]=[];
      for (let i=0;i<slots.length;i++) {
        const slot=slots[i], participantId=nextIds[i];
        if (participantId !== String(slot.participant_id)) {
          const updated=await base44.asServiceRole.entities.KotcRoundSlot.update(slot.id,{participant_id:participantId,assignment_type:'manual_override',assignment_revision:Number(slot.assignment_revision||1)+1});
          changed.push({slotId:slot.id,fromParticipantId:String(slot.participant_id),toParticipantId:participantId,court:Number(slot.ladder_court_rank),team:slot.team_side,slot:Number(slot.slot_number)});
          slots[i]=updated;
        }
      }
      if (!changed.length) return Response.json({ success:true, noChange:true, session, round });
      const matches = await base44.asServiceRole.entities.KotcMatch.filter({ round_id:round.id, session_id:session.id });
      for (const match of matches) {
        const rank=Number(match.ladder_court_rank); const courtSlots=slots.filter((s:any)=>Number(s.ladder_court_rank)===rank);
        const teamA=courtSlots.filter((s:any)=>s.team_side==='A').sort((a:any,b:any)=>Number(a.slot_number)-Number(b.slot_number)).map((s:any)=>String(s.participant_id));
        const teamB=courtSlots.filter((s:any)=>s.team_side==='B').sort((a:any,b:any)=>Number(a.slot_number)-Number(b.slot_number)).map((s:any)=>String(s.participant_id));
        if(teamA.length!==2||teamB.length!==2)return Response.json({ error:`Court ${rank} is incomplete after adjustment.` }, { status:409 });
        await base44.asServiceRole.entities.KotcMatch.update(match.id,{team_a_participant_ids:teamA,team_b_participant_ids:teamB,revision:Number(match.revision||0)+1,command_id:commandId});
      }
      const updatedRound=await base44.asServiceRole.entities.KotcRound.update(round.id,{proposal_revision:currentProposalRevision+1,engine_output_hash:String(stableHash(JSON.stringify(slots.map((s:any)=>({court:s.ladder_court_rank,team:s.team_side,slot:s.slot_number,participant:s.participant_id})))))});
      session=await base44.asServiceRole.entities.KotcSession.update(session.id,{revision:currentSessionRevision+1,last_command_id:commandId});
      await base44.asServiceRole.entities.AuditLog.create({tenant_id:session.tenant_id,club_id:session.club_id,user_id:user.id,action:'kotc_round_host_adjustment',entity_type:'KotcRound',entity_id:round.id,scope_type:'KotcSession',scope_id:session.id,before_state:JSON.stringify(before),after_state:JSON.stringify(changed),reason:String(body.reason||'Host adjusted proposed round').trim()});
      result={success:true,session,round:updatedRound,changes:changed,warnings};
      await createSnapshot(base44,session,commandId,'command',user.id);
    } else if (commandType === 'adjust_started_round') {
      // Emergency host override: the live timer and all untouched courts keep running.
      // No scored, autosaved or actively claimed court may be changed.
      const round=(await base44.asServiceRole.entities.KotcRound.filter({id:body.roundId,session_id:session.id}))?.[0];
      if(!round||round.status!=='started'||String(session.current_round_id)!==String(round.id)||session.status!=='in_progress')
        return Response.json({error:'Only the current live round can be changed.'},{status:409});
      const currentProposalRevision=Number(round.proposal_revision||1);
      if(Number(body.expectedProposalRevision)!==currentProposalRevision)
        return Response.json({conflict:true,error:'Court allocations changed. Refresh before making another change.',currentProposalRevision},{status:409});
      const [slotRows,matchRows,participantRows,lockRows]=await Promise.all([
        base44.asServiceRole.entities.KotcRoundSlot.filter({round_id:round.id,session_id:session.id}),
        base44.asServiceRole.entities.KotcMatch.filter({round_id:round.id,session_id:session.id}),
        base44.asServiceRole.entities.KotcSessionParticipant.filter({session_id:session.id}),
        base44.asServiceRole.entities.KotcFixedPair.filter({session_id:session.id,status:'active'})
      ]);
      const slots=(slotRows||[]).sort((a:any,b:any)=>Number(a.ladder_court_rank)-Number(b.ladder_court_rank)||String(a.team_side).localeCompare(String(b.team_side))||Number(a.slot_number)-Number(b.slot_number));
      const requested=body.slotParticipantIds||{};
      const nextIds=slots.map((slot:any)=>String(requested[slot.id]||slot.participant_id));
      const currentIds=slots.map((slot:any)=>String(slot.participant_id));
      if(!slots.length||nextIds.length!==Number(round.active_court_count||0)*4||new Set(nextIds).size!==nextIds.length)
        return Response.json({error:'Each active court needs four unique players.'},{status:400});
      const eligibleList=(participantRows||[]).filter((p:any)=>['registered','confirmed','present','leaving_early'].includes(p.status)&&!(p.scheduled_departure_at&&Date.parse(p.scheduled_departure_at)<=Date.now()));
      const eligibleIds=new Set(eligibleList.map((p:any)=>String(p.id)));
      if(nextIds.some((id:string)=>!eligibleIds.has(id)))return Response.json({error:'An unavailable player cannot be placed on court.'},{status:400});
      const affected=new Set<number>();const changes:any[]=[];
      for(let i=0;i<slots.length;i++)if(nextIds[i]!==currentIds[i]){
        affected.add(Number(slots[i].ladder_court_rank));
        changes.push({slotId:slots[i].id,court:Number(slots[i].ladder_court_rank),fromParticipantId:currentIds[i],toParticipantId:nextIds[i]});
      }
      if(!changes.length){result={success:true,noChange:true,session,round};}
      else {
        const nowMs=Date.now();
        for(const match of matchRows||[]){
          if(!affected.has(Number(match.ladder_court_rank)))continue;
          const locked=match.scoring_lock_owner&&match.scoring_lock_expires_at&&Date.parse(match.scoring_lock_expires_at)>nowMs;
          if(match.status!=='scheduled'||match.team_a_score!=null||match.team_b_score!=null||match.autosaved_at||locked)
            return Response.json({error:`Court ${match.ladder_court_rank} is being scored or already has a score. Its players cannot be changed; use score correction/recovery.`},{status:409});
        }
        const teams:any={};
        for(let i=0;i<slots.length;i++){
          const slot=slots[i],key=`${slot.ladder_court_rank}-${slot.team_side}`;
          (teams[key]||(teams[key]=[])).push(nextIds[i]);
        }
        if(Object.values(teams).some((ids:any)=>ids.length!==2))return Response.json({error:'Every team must have exactly two players.'},{status:400});
        const warnings=pairWarnings(slots.map((slot:any,i:number)=>({...slot,participant_id:nextIds[i]})),(lockRows||[]).filter((x:any)=>x.pair_source==='host_selected'));
        for(let i=0;i<slots.length;i++)if(nextIds[i]!==currentIds[i])
          await withRateLimitRetry('live slot override',()=>base44.asServiceRole.entities.KotcRoundSlot.update(slots[i].id,{participant_id:nextIds[i],assignment_type:'manual_override',assignment_revision:Number(slots[i].assignment_revision||1)+1}));
        for(const match of matchRows||[]){
          if(!affected.has(Number(match.ladder_court_rank)))continue;
          const rank=Number(match.ladder_court_rank);
          const courtSlots=slots.map((slot:any,i:number)=>({...slot,participant_id:nextIds[i]})).filter((slot:any)=>Number(slot.ladder_court_rank)===rank);
          const teamA=courtSlots.filter((slot:any)=>slot.team_side==='A').sort((a:any,b:any)=>Number(a.slot_number)-Number(b.slot_number)).map((slot:any)=>String(slot.participant_id));
          const teamB=courtSlots.filter((slot:any)=>slot.team_side==='B').sort((a:any,b:any)=>Number(a.slot_number)-Number(b.slot_number)).map((slot:any)=>String(slot.participant_id));
          await withRateLimitRetry('live match override',()=>base44.asServiceRole.entities.KotcMatch.update(match.id,{team_a_participant_ids:teamA,team_b_participant_ids:teamB,revision:Number(match.revision||0)+1,command_id:commandId}));
        }
        const newBench=eligibleList.map((p:any)=>String(p.id)).filter((id:string)=>!nextIds.includes(id));
        const updatedRound=await base44.asServiceRole.entities.KotcRound.update(round.id,{proposal_revision:currentProposalRevision+1,bench_count:newBench.length,engine_output_hash:String(stableHash(nextIds.join('|')))});
        session=await base44.asServiceRole.entities.KotcSession.update(session.id,{revision:currentSessionRevision+1,last_command_id:commandId});
        // Bench fairness for future draws uses the actual revised slots; preserve
        // evidence of this late override independently of prior proposed bench events.
        try{await base44.asServiceRole.entities.AuditLog.create({tenant_id:session.tenant_id,club_id:session.club_id,user_id:user.id,action:'kotc_live_round_host_adjustment',entity_type:'KotcRound',entity_id:round.id,scope_type:'KotcSession',scope_id:session.id,before_state:JSON.stringify({slotIds:currentIds}),after_state:JSON.stringify({slotIds:nextIds,newBench}),reason:String(body.reason||'Host changed players during live round').trim()});}catch(error){console.warn('KOTC live override audit deferred',String(error?.message||error));}
        result={success:true,session,round:updatedRound,changes,affectedCourts:[...affected],bench:newBench,warnings};
      }
    } else if (commandType === 'set_pair_lock') {
      const p1=String(body.participant1Id||''),p2=String(body.participant2Id||'');
      if(!p1||!p2||p1===p2)return Response.json({error:'Choose two different players for a pair lock.'},{status:400});
      const participants=await base44.asServiceRole.entities.KotcSessionParticipant.filter({session_id:session.id});
      const byId=new Map((participants||[]).map((p:any)=>[String(p.id),p]));
      if(!byId.has(p1)||!byId.has(p2))return Response.json({error:'Pair-lock players are not in this session.'},{status:400});
      const existing=await base44.asServiceRole.entities.KotcFixedPair.filter({session_id:session.id,status:'active'});
      const hostLocks=(existing||[]).filter((p:any)=>p.pair_source==='host_selected');
      for(const lock of hostLocks){
        const overlaps=[String(lock.participant1_id),String(lock.participant2_id)].some(id=>id===p1||id===p2);
        if(overlaps)await base44.asServiceRole.entities.KotcFixedPair.update(lock.id,{status:'withdrawn'});
      }
      let pair=null;
      if(body.locked!==false){pair=await base44.asServiceRole.entities.KotcFixedPair.create({tenant_id:session.tenant_id,club_id:session.club_id,session_id:session.id,pair_name:`${byId.get(p1)?.display_name||'Player'} / ${byId.get(p2)?.display_name||'Player'}`,participant1_id:p1,participant2_id:p2,pair_source:'host_selected',status:'active'});}
      session=await base44.asServiceRole.entities.KotcSession.update(session.id,{revision:currentSessionRevision+1,last_command_id:commandId});
      result={success:true,session,pair,locked:body.locked!==false};
    } else if (commandType === 'takeover_host') {
      if (!String(body.reason || '').trim()) return Response.json({ error:'Host takeover reason is required.' }, { status:400 });
      const leases = await base44.asServiceRole.entities.KotcHostLease.filter({ session_id:session.id, status:'active' });
      const activeLease = (leases || []).sort((a:any,b:any) => Number(b.lease_revision || 0) - Number(a.lease_revision || 0))[0] || null;
      const currentLeaseRevision = Number(activeLease?.lease_revision || 0);
      if (Number(body.expectedLeaseRevision) !== currentLeaseRevision) return Response.json({ conflict:true, error:'Host lease changed since you opened it.', currentLeaseRevision }, { status:409 });
      if (activeLease?.holder_user_id === user.id) {
        result = { success:true, alreadyHolder:true, lease:activeLease };
      } else {
        if (activeLease) await base44.asServiceRole.entities.KotcHostLease.update(activeLease.id, { status:'superseded', released_at:now, superseded_by_user_id:user.id, takeover_reason:String(body.reason).trim() });
        const lease = await base44.asServiceRole.entities.KotcHostLease.create({ tenant_id:session.tenant_id, club_id:session.club_id, session_id:session.id, holder_user_id:user.id, lease_revision:currentLeaseRevision + 1, status:'active', acquired_at:now, last_heartbeat_at:now, takeover_reason:String(body.reason).trim() });
        session = await base44.asServiceRole.entities.KotcSession.update(session.id, { revision:currentSessionRevision + 1, last_command_id:commandId });
        await base44.asServiceRole.entities.AuditLog.create({ tenant_id:session.tenant_id, club_id:session.club_id, user_id:user.id, action:'kotc_host_takeover', entity_type:'KotcSession', entity_id:session.id, scope_type:'KotcSession', scope_id:session.id, before_state:JSON.stringify(activeLease ? { holder_user_id:activeLease.holder_user_id, lease_revision:activeLease.lease_revision } : {}), after_state:JSON.stringify({ holder_user_id:user.id, lease_revision:currentLeaseRevision + 1 }), reason:String(body.reason).trim() });
        result = { success:true, lease, session };
        await createSnapshot(base44, session, commandId, 'command', user.id);
      }
    } else if (commandType === 'end_first_court_round') {
      if(session.scoring_mode!=='first_court_to_target'||session.status!=='in_progress')return Response.json({error:'Only a live first-court-to-target round can be called.'},{status:409});
      const round=(await withRateLimitRetry('call round lookup',()=>base44.asServiceRole.entities.KotcRound.filter({id:session.current_round_id,session_id:session.id})))?.[0];
      if(round?.status!=='started')return Response.json({error:'The current round is not playing.'},{status:409});
      let timer:any={};try{timer=JSON.parse(session.timer_state_json||'{}')}catch{}
      if(timer.firstCourtCalledRoundId===round.id)return Response.json({success:true,alreadyCalled:true,session});
      timer={...timer,firstCourtCalledRoundId:round.id,firstCourtCalledAt:nowIso(),running:false,deadlineAt:null};
      session=await base44.asServiceRole.entities.KotcSession.update(session.id,{timer_state_json:JSON.stringify(timer),revision:currentSessionRevision+1,last_command_id:commandId});
      result={success:true,session};
    } else if (commandType === 'update_prestart_scoring_mode') {
      const mode=String(body.scoringMode||'');
      if(!['timed','first_court_to_target'].includes(mode))return Response.json({error:'Choose Timed or First to 11 (all courts stop).'},{status:400});
      if(Number(session.current_round_number)!==1||!session.current_round_id)return Response.json({error:'Pre-start scoring change is only available before Round 1.'},{status:409});
      const proposed=(await base44.asServiceRole.entities.KotcRound.filter({id:session.current_round_id,session_id:session.id}))?.[0];
      if(proposed?.status!=='proposed')return Response.json({error:'Round 1 has already started.'},{status:409});
      const recorded=await base44.asServiceRole.entities.KotcMatch.filter({session_id:session.id});
      if((recorded||[]).some((m:any)=>m.status==='completed'||m.status==='started'))return Response.json({error:'Scoring mode cannot change after play has begun.'},{status:409});
      session=await base44.asServiceRole.entities.KotcSession.update(session.id,{scoring_mode:mode,score_target:mode==='first_court_to_target'?11:null,win_by_two:false,score_cap:null,revision:currentSessionRevision+1,last_command_id:commandId});
      result={success:true,session};
      await base44.asServiceRole.entities.AuditLog.create({tenant_id:session.tenant_id,club_id:session.club_id,user_id:user.id,action:'kotc_prestart_scoring_mode_updated',entity_type:'KotcSession',entity_id:session.id,scope_type:'KotcSession',scope_id:session.id,after_state:JSON.stringify({scoringMode:mode})});
    } else if (commandType === 'update_timer_settings') {
      const playMinutes = Number(body.playMinutes);
      const changeoverMinutes = Number(body.changeoverMinutes);
      if (!Number.isFinite(playMinutes) || playMinutes < 1 || playMinutes > 60) return Response.json({ error:'Play minutes must be between 1 and 60.' }, { status:400 });
      if (!Number.isFinite(changeoverMinutes) || changeoverMinutes < 0 || changeoverMinutes > 30) return Response.json({ error:'Changeover minutes must be between 0 and 30.' }, { status:400 });
      session = await base44.asServiceRole.entities.KotcSession.update(session.id, { play_minutes:playMinutes, changeover_minutes:changeoverMinutes, revision:currentSessionRevision + 1, last_command_id:commandId });
      result = { success:true, session };
      await base44.asServiceRole.entities.AuditLog.create({ tenant_id:session.tenant_id, club_id:session.club_id, user_id:user.id, action:'kotc_timer_settings_updated', entity_type:'KotcSession', entity_id:session.id, scope_type:'KotcSession', scope_id:session.id, after_state:JSON.stringify({ play_minutes:playMinutes, changeover_minutes:changeoverMinutes }) });
      await createSnapshot(base44, session, commandId, 'command', user.id);
    } else if (commandType === 'pause_session' || commandType === 'resume_session' || commandType === 'finish_session_now' || commandType === 'abandon_session' || commandType === 'finish_after_round') {
      const allowedTransitions:any = {
        pause_session:{ from:['in_progress'], to:'paused' },
        resume_session:{ from:['paused'], to:'in_progress' },
        finish_session_now:{ from:['in_progress','paused'], to:'completed' },
        abandon_session:{ from:['in_progress','paused'], to:'abandoned' },
      };
      if (commandType === 'finish_after_round') {
        session = await base44.asServiceRole.entities.KotcSession.update(session.id, { finish_after_current_round:true, revision:currentSessionRevision + 1, last_command_id:commandId });
      } else {
        if (commandType === 'finish_session_now') {
          const matches = await base44.asServiceRole.entities.KotcMatch.filter({ session_id:session.id });
          const unresolved = (matches || []).filter((m:any) => !RESOLVED.has(m.status));
          for(const m of unresolved)await base44.asServiceRole.entities.KotcMatch.update(m.id,{status:'not_played',result_method:'not_played',completed_at:now,revision:Number(m.revision||0)+1,command_id:commandId});
          const rounds=await base44.asServiceRole.entities.KotcRound.filter({session_id:session.id});
          for(const r of (rounds||[]).filter((r:any)=>['proposed','confirmed','started'].includes(r.status))){
            const rm=await base44.asServiceRole.entities.KotcMatch.filter({round_id:r.id,session_id:session.id});
            const played=(rm||[]).some((m:any)=>m.status==='completed');
            await base44.asServiceRole.entities.KotcRound.update(r.id,{status:played?'completed':'abandoned',completed_at:played?now:undefined,abandonment_reason:played?undefined:'Session finished before this round was played'});
          }
        }
        const transition = allowedTransitions[commandType];
        if (!transition.from.includes(session.status)) return Response.json({ error:`Invalid session transition for ${commandType}` }, { status:409 });
        const update:any = { status:transition.to, revision:currentSessionRevision + 1, last_command_id:commandId };
        if (['completed','abandoned'].includes(transition.to)) update.actual_session_end = now;
        if (transition.to === 'abandoned') update.abandonment_reason = String(body.reason || '').trim();
        session = await base44.asServiceRole.entities.KotcSession.update(session.id, update);
        if(commandType==='finish_session_now'){
          if(session.tournament_id)await base44.asServiceRole.entities.Tournament.update(session.tournament_id,{status:'Completed',finalised_at:now});
          await refreshKotcAggregates(base44,session);
        }
      }
      result = { success:true, session };
      await createSnapshot(base44, session, commandId, commandType === 'pause_session' ? 'session_paused' : commandType === 'finish_session_now' ? 'session_completed' : 'command', user.id);
    } else if (commandType === 'confirm_round' || commandType === 'start_round' || commandType === 'start_proposed_round') {
      const rounds = await base44.asServiceRole.entities.KotcRound.filter({ id:body.roundId, session_id:session.id });
      const round = rounds?.[0];
      if (!round) throw new Error('Round not found');
      if (Number(body.expectedProposalRevision) !== Number(round.proposal_revision || 1)) return Response.json({ conflict:true, error:'Round proposal changed since you opened it.', currentProposalRevision:Number(round.proposal_revision || 1) }, { status:409 });
      if(commandType==='start_proposed_round'&&body.slotParticipantIds){
        const slots=(await base44.asServiceRole.entities.KotcRoundSlot.filter({round_id:round.id,session_id:session.id})).sort((a:any,b:any)=>Number(a.ladder_court_rank)-Number(b.ladder_court_rank)||String(a.team_side).localeCompare(String(b.team_side))||Number(a.slot_number)-Number(b.slot_number));
        const participants=await base44.asServiceRole.entities.KotcSessionParticipant.filter({session_id:session.id});const eligible=new Set((participants||[]).filter((p:any)=>['registered','confirmed','present','leaving_early'].includes(p.status)).map((p:any)=>String(p.id)));
        const nextIds=slots.map((s:any)=>String(body.slotParticipantIds[s.id]||s.participant_id));
        if(nextIds.length!==Number(round.active_court_count||0)*4||new Set(nextIds).size!==nextIds.length)return Response.json({error:'Round not ready: every active court needs four unique players.'},{status:409});
        if(nextIds.some((id:string)=>!eligible.has(id)))return Response.json({error:'Round not ready: an unavailable player is assigned to court.'},{status:409});
        const locks=(await base44.asServiceRole.entities.KotcFixedPair.filter({session_id:session.id,status:'active'})).filter((p:any)=>p.pair_source==='host_selected');
        const teams:any={};for(let i=0;i<slots.length;i++){const s=slots[i],id=nextIds[i];const key=`${s.ladder_court_rank}-${s.team_side}`;(teams[key]||(teams[key]=[])).push(id);}
        const startWarnings=pairWarnings(slots.map((slot:any,i:number)=>({...slot,participant_id:nextIds[i]})),locks);
        for(let i=0;i<slots.length;i++)if(nextIds[i]!==String(slots[i].participant_id))await base44.asServiceRole.entities.KotcRoundSlot.update(slots[i].id,{participant_id:nextIds[i],assignment_type:'manual_override',assignment_revision:Number(slots[i].assignment_revision||1)+1});
        const matches=await base44.asServiceRole.entities.KotcMatch.filter({round_id:round.id,session_id:session.id});for(const m of matches.filter((m:any)=>!m.preset_finish_index)){const rank=Number(m.ladder_court_rank);const court=slots.map((s:any,i:number)=>({...s,participant_id:nextIds[i]})).filter((s:any)=>Number(s.ladder_court_rank)===rank);await base44.asServiceRole.entities.KotcMatch.update(m.id,{team_a_participant_ids:court.filter((s:any)=>s.team_side==='A').sort((a:any,b:any)=>a.slot_number-b.slot_number).map((s:any)=>s.participant_id),team_b_participant_ids:court.filter((s:any)=>s.team_side==='B').sort((a:any,b:any)=>a.slot_number-b.slot_number).map((s:any)=>s.participant_id),revision:Number(m.revision||0)+1,command_id:commandId});}
      }
      const target = commandType === 'confirm_round' ? 'confirmed' : 'started';
      const valid = commandType === 'confirm_round' ? round.status === 'proposed' : commandType === 'start_proposed_round' ? round.status === 'proposed' : round.status === 'confirmed';
      if (!valid) return Response.json({ error:`Round cannot transition ${round.status} -> ${target}` }, { status:409 });
      if (target === 'started') {
        const slots = await base44.asServiceRole.entities.KotcRoundSlot.filter({ round_id:round.id, session_id:session.id });
        const ids=(slots||[]).map((s:any)=>String(s.participant_id));
        const expected=Number(round.active_court_count||0)*4;
        if(ids.length!==expected)return Response.json({error:`Round not ready: expected ${expected} court slots but found ${ids.length}.`},{status:409});
        if(new Set(ids).size!==ids.length)return Response.json({error:'Round not ready: a player appears more than once.'},{status:409});
      }
      const roundUpdate:any = { status:target };
      if (target === 'confirmed') { roundUpdate.confirmed_at = now; roundUpdate.confirmed_by_user_id = user.id; }
      if (target === 'started') { roundUpdate.started_at = now; if(commandType==='start_proposed_round'){roundUpdate.confirmed_at=now;roundUpdate.confirmed_by_user_id=user.id;} }
      const updatedRound = await base44.asServiceRole.entities.KotcRound.update(round.id, roundUpdate);
      const sessionUpdate:any = { revision:currentSessionRevision + 1, last_command_id:commandId, current_round_number:round.round_number, current_round_id:round.id };
      if (target === 'started' && session.status === 'ready') sessionUpdate.status = 'in_progress';
      if (target === 'started' && !session.actual_first_round_start) sessionUpdate.actual_first_round_start = now;
      session = await base44.asServiceRole.entities.KotcSession.update(session.id, sessionUpdate);
      if(target==='started'&&session.tournament_id)await base44.asServiceRole.entities.Tournament.update(session.tournament_id,{status:'In Progress'});
      result = { success:true, session, round:updatedRound };
      await createSnapshot(base44, session, commandId, target === 'confirmed' ? 'round_confirmed' : 'round_started', user.id);
    } else if (commandType === 'undo_start_round') {
      const rounds=await base44.asServiceRole.entities.KotcRound.filter({id:body.roundId,session_id:session.id}); const round=rounds?.[0];
      if(!round)return Response.json({error:'Round not found.'},{status:404});
      if(round.status!=='started')return Response.json({error:'Only the current started round can be returned to setup.'},{status:409});
      if(Number(round.round_number)!==Number(session.current_round_number))return Response.json({error:'Only the current round can be returned to setup.'},{status:409});
      const matches=await base44.asServiceRole.entities.KotcMatch.filter({round_id:round.id,session_id:session.id});
      const touched=(matches||[]).filter((m:any)=>RESOLVED.has(m.status)||m.team_a_score!=null||m.team_b_score!=null||m.autosaved_at);
      if(touched.length)return Response.json({error:'A score has already been entered or saved. Use score correction instead of Undo Start.'},{status:409});
      const updatedRound=await base44.asServiceRole.entities.KotcRound.update(round.id,{status:'proposed',started_at:undefined,confirmed_at:undefined,confirmed_by_user_id:undefined});
      session=await base44.asServiceRole.entities.KotcSession.update(session.id,{revision:currentSessionRevision+1,last_command_id:commandId,status:session.status==='in_progress'&&Number(round.round_number)===1?'ready':session.status});
      await base44.asServiceRole.entities.AuditLog.create({tenant_id:session.tenant_id,club_id:session.club_id,user_id:user.id,action:'kotc_round_start_undone',entity_type:'KotcRound',entity_id:round.id,scope_type:'KotcSession',scope_id:session.id,reason:'Host returned unscored round to setup'});
      result={success:true,session,round:updatedRound}; await createSnapshot(base44,session,commandId,'command',user.id);
    } else {
      return Response.json({ error:`Command ${commandType} is not wired in Gate 2.4 yet.` }, { status:400 });
    }

    try{await base44.asServiceRole.entities.KotcCommandLog.update(commandLog.id,{status:'applied',applied_session_revision:Number(session.revision||currentSessionRevision),result_json:JSON.stringify(result),applied_at:nowIso()});}catch(error){console.warn('KOTC command-log finalisation skipped after successful sporting write',{sessionId:session.id,commandId,error:String((error as any)?.message||error)});}
    return Response.json(result);
  } catch (error) {
    try {
      if (commandLog) {
        const base44 = createClientFromRequest(req);
        await base44.asServiceRole.entities.KotcCommandLog.update(commandLog.id, { status:'failed', error_message:error?.message || 'Unexpected KOTC command error', applied_at:nowIso() });
      }
    } catch (_) {}
    return Response.json({ error:error?.message || 'Unexpected KOTC command error' }, { status:500 });
  }
});