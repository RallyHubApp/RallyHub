import { test, expect } from '@playwright/test';

const APP_ID = process.env.VITE_BASE44_APP_ID || '6a01dc00702b7dd2a2978c28';
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

function createModel() {
  const players = Array.from({ length: 18 }, (_, index) => ({
    id: `player-${String(index + 1).padStart(2, '0')}`,
    full_name: `Player ${String(index + 1).padStart(2, '0')}`,
  }));
  const participantByPlayer = new Map(players.map((player, index) => [player.id, {
    id: `participant-${String(index + 1).padStart(2, '0')}`,
    player_id: player.id,
    display_name: player.full_name,
    status: 'present',
    rounds_played: 0,
    fairness_benches: 0,
    consecutive_rounds_played: 0,
    consecutive_court1_rounds: 0,
    court1_rounds: 0,
  }]));

  const model = {
    players,
    session: null,
    participants: [],
    rounds: [],
    slots: [],
    matches: [],
    fixedPairs: [],
    timer: null,
    calls: [],
  };

  const currentRound = () => model.rounds.find(r => r.id === model.session?.current_round_id) || null;
  const currentSlots = () => model.slots.filter(s => s.round_id === model.session?.current_round_id);
  const currentMatches = () => model.matches.filter(m => m.round_id === model.session?.current_round_id);

  function arrangeActive(ids) {
    const active = [...ids];
    const lock = model.fixedPairs.find(pair => pair.status === 'active');
    if (lock && active.includes(lock.participant1_id) && active.includes(lock.participant2_id)) {
      const rest = active.filter(id => id !== lock.participant1_id && id !== lock.participant2_id);
      return [lock.participant1_id, lock.participant2_id, ...rest];
    }
    return active;
  }

  function makeRound(roundNumber, preferredBench = []) {
    const eligible = model.participants.filter(p => {
      if (['injured', 'left', 'no_show', 'withdrawn', 'replaced'].includes(p.status)) return false;
      if (p.status === 'voluntary_rest') return Number(p.available_again_from_round || 999) <= roundNumber;
      if (p.status === 'temporarily_unavailable') return p.available_again_from_round && Number(p.available_again_from_round) <= roundNumber;
      return ['registered', 'confirmed', 'present', 'leaving_early'].includes(p.status);
    });
    for (const p of model.participants) {
      if (['voluntary_rest', 'temporarily_unavailable'].includes(p.status) && Number(p.available_again_from_round || 999) <= roundNumber) {
        p.status = 'present';
        p.available_again_from_round = null;
        p.availability_effective_from_round = null;
      }
    }
    const refreshedEligible = model.participants.filter(p => ['registered', 'confirmed', 'present', 'leaving_early'].includes(p.status));
    const courtCount = Math.min(4, Math.floor(refreshedEligible.length / 4));
    const benchCount = refreshedEligible.length - courtCount * 4;
    const eligibleIds = refreshedEligible.map(p => p.id);
    const priorBench = preferredBench.filter(id => eligibleIds.includes(id));
    const benchIds = [];
    for (const id of priorBench) if (benchIds.length < benchCount && !benchIds.includes(id)) benchIds.push(id);
    for (const id of eligibleIds.slice().reverse()) if (benchIds.length < benchCount && !benchIds.includes(id)) benchIds.push(id);
    let activeIds = arrangeActive(eligibleIds.filter(id => !benchIds.includes(id))).slice(0, courtCount * 4);
    const roundId = `round-${roundNumber}`;
    const round = { id: roundId, session_id: model.session.id, round_number: roundNumber, status: 'proposed', proposal_revision: 1, active_court_count: courtCount, bench_count: benchCount };
    model.rounds.push(round);
    for (let court = 1; court <= courtCount; court++) {
      const four = activeIds.slice((court - 1) * 4, court * 4);
      const courtSlots = [
        { side: 'A', slot: 1, participant: four[0] },
        { side: 'A', slot: 2, participant: four[1] },
        { side: 'B', slot: 1, participant: four[2] },
        { side: 'B', slot: 2, participant: four[3] },
      ];
      for (const item of courtSlots) model.slots.push({
        id: `r${roundNumber}-c${court}-${item.side}-${item.slot}`,
        session_id: model.session.id,
        round_id: roundId,
        round_number: roundNumber,
        ladder_court_rank: court,
        team_side: item.side,
        slot_number: item.slot,
        participant_id: item.participant,
        assignment_type: 'sporting_movement',
        assignment_revision: 1,
      });
      model.matches.push({
        id: `match-r${roundNumber}-c${court}`,
        session_id: model.session.id,
        round_id: roundId,
        round_number: roundNumber,
        ladder_court_rank: court,
        team_a_participant_ids: four.slice(0, 2),
        team_b_participant_ids: four.slice(2, 4),
        status: 'scheduled',
        revision: 0,
        correction_count: 0,
      });
    }
    model.session.current_round_number = roundNumber;
    model.session.current_round_id = roundId;
    return round;
  }

  function syncMatchesFromSlots(roundId) {
    const slots = model.slots.filter(s => s.round_id === roundId);
    for (const match of model.matches.filter(m => m.round_id === roundId)) {
      const court = slots.filter(s => Number(s.ladder_court_rank) === Number(match.ladder_court_rank));
      match.team_a_participant_ids = court.filter(s => s.team_side === 'A').sort((a, b) => a.slot_number - b.slot_number).map(s => s.participant_id);
      match.team_b_participant_ids = court.filter(s => s.team_side === 'B').sort((a, b) => a.slot_number - b.slot_number).map(s => s.participant_id);
    }
  }

  model.handleFunction = async (name, body) => {
    model.calls.push({ name, body, at: Date.now() });
    if (name === 'getKotcV2State') {
      await sleep(40);
      return {
        session: model.session,
        participants: model.participants,
        rounds: model.rounds,
        slots: model.slots,
        matches: model.matches,
        fixedPairs: model.fixedPairs,
        contactDirectory: {},
        currentAccessRole: 'admin',
        isAdmin: true,
      };
    }

    if (name === 'saveKotcPresetFinish') {
      model.session.preset_finish_json=JSON.stringify({presets:body.presets});
      model.session.revision+=1;
      return {success:true,session:model.session};
    }
    if (name === 'createKotcV2Session') {
      await sleep(450);
      model.participants = players.map(player => ({ ...participantByPlayer.get(player.id) }));
      model.session = {
        id: 'e2e-session', tournament_id: 'e2e-kotc-tournament', name: 'E2E 18 Player KOTC', status: 'ready',
        current_round_number: 1, current_round_id: null, revision: 0, play_minutes: Number(body.playMinutes || 8),
        scoring_mode: body.scoringMode || 'timed', score_target: Number(body.scoreTarget || 11), win_by_two: !!body.winByTwo,
        venue_court_limit: Number(body.venueCourtLimit || 4), available_court_limit: Number(body.venueCourtLimit || 4),
        actual_first_round_start: null, finish_after_current_round: false,
      };
      const benchPlayerIds = new Set(body.round1BenchIds || []);
      const participantOrder = (body.playerOrder || players.map(p => p.id)).map(id => participantByPlayer.get(id)?.id).filter(Boolean);
      const benchParticipantIds = [...benchPlayerIds].map(id => participantByPlayer.get(id)?.id).filter(Boolean);
      const activeIds = participantOrder.filter(id => !benchParticipantIds.includes(id));
      const orderedParticipants = [...activeIds, ...benchParticipantIds].map(id => model.participants.find(p => p.id === id));
      model.participants = orderedParticipants;
      makeRound(1, benchParticipantIds);
      return { success: true, session: model.session };
    }

    if (name === 'kotcTimer') {
      await sleep(80);
      const duration = Number(model.session?.play_minutes || 8) * 60;
      if (!model.timer || model.timer.roundId !== body.roundId) model.timer = { roundId: body.roundId, durationSeconds: duration, remainingSeconds: duration, running: false, deadlineAt: null, lastAction: 'reset' };
      if (body.action === 'get') return { state: model.timer };
      if (body.action === 'start' || body.action === 'resume') {
        const remaining = Number(body.remainingSeconds || duration);
        model.timer = { ...model.timer, remainingSeconds: remaining, running: true, deadlineAt: new Date(Date.now() + remaining * 1000).toISOString(), lastAction: body.action };
      } else if (body.action === 'pause') {
        model.timer = { ...model.timer, remainingSeconds: Number(body.remainingSeconds || model.timer.remainingSeconds), running: false, deadlineAt: null, lastAction: 'pause' };
      } else if (body.action === 'reset') {
        model.timer = { ...model.timer, remainingSeconds: duration, running: false, deadlineAt: null, lastAction: 'reset' };
      }
      return { success: true, state: model.timer };
    }

    if (name === 'setKotcPairLock') {
      await sleep(260);
      const round=currentRound();
      let draftSaved=false;
      if(body.locked!==false&&body.slotParticipantIds&&round?.status==='proposed'){
        const roundSlots=currentSlots();
        for(const slot of roundSlots){const next=body.slotParticipantIds[slot.id];if(next&&next!==slot.participant_id){slot.participant_id=next;slot.assignment_type='manual_override';slot.assignment_revision=Number(slot.assignment_revision||1)+1;draftSaved=true;}}
        if(draftSaved){round.proposal_revision=Number(round.proposal_revision||1)+1;syncMatchesFromSlots(round.id);}
      }
      model.fixedPairs = model.fixedPairs.filter(pair => pair.status !== 'active');
      if (body.locked !== false) model.fixedPairs.push({ id: 'pair-lock-1', session_id: model.session.id, participant1_id: body.participant1Id, participant2_id: body.participant2Id, pair_name: 'Locked Pair', pair_source: 'host_selected', status: 'active' });
      model.session.revision += 1;
      return { success: true, session: model.session, round, slots:currentSlots(), matches:model.matches.filter(m=>m.round_id===round?.id), pair: model.fixedPairs[0] || null, locked: body.locked !== false, draftSaved, runtimeVersion:'kotc-2026-09-10-r7' };
    }

    if (name === 'kotcCommand' || name === 'startKotcRound' || name === 'saveKotcScore' || name === 'prepareKotcNextRound') {
      if(body.commandType==='update_prestart_scoring_mode'){
        if(currentRound()?.status!=='proposed'||model.session.current_round_number!==1||body.expectedSessionRevision!==model.session.revision)return {success:false,error:'Invalid prestart change'};
        Object.assign(model.session,{scoring_mode:body.scoringMode,score_target:body.scoringMode==='first_court_to_target'?11:null,win_by_two:false,revision:model.session.revision+1});return {success:true,session:model.session};
      }
      if (body.commandType === 'end_first_court_round') {
        if(model.session.scoring_mode!=='first_court_to_target')return {success:false,error:'Wrong scoring mode'};
        model.session.timer_state_json=JSON.stringify({firstCourtCalledRoundId:currentRound().id,firstCourtCalledAt:new Date().toISOString()});
        model.session.revision += 1;
        return {success:true,session:model.session};
      }

      if (body.commandType === 'host_claim_score') {
        const match = model.matches.find(m => m.id === body.matchId);
        if (!match) return { success: false, error: 'Match not found' };
        const displaced = !!match.scoring_lock_owner && match.scoring_lock_owner !== 'host:e2e';
        match.scoring_lock_owner = 'host:e2e';
        match.scoring_lock_expires_at = new Date(Date.now() + 5 * 60 * 1000).toISOString();
        return { success: true, hostAuthority: true, displacedScorer: displaced };
      }

      if (body.commandType === 'set_pair_lock') {
        await sleep(260);
        model.fixedPairs = model.fixedPairs.filter(pair => pair.status !== 'active');
        if (body.locked !== false) model.fixedPairs.push({ id: 'pair-lock-1', session_id: model.session.id, participant1_id: body.participant1Id, participant2_id: body.participant2Id, pair_name: 'Locked Pair', pair_source: 'host_selected', status: 'active' });
        model.session.revision += 1;
        return { success: true, session: model.session, pair: model.fixedPairs[0], locked: body.locked !== false };
      }

      if (body.commandType === 'adjust_proposed_round') {
        await sleep(280);
        const round = currentRound();
        let changed = 0;
        for (const slot of currentSlots()) {
          const next = body.slotParticipantIds?.[slot.id];
          if (next && next !== slot.participant_id) { slot.participant_id = next; slot.assignment_type = 'manual_override'; slot.assignment_revision = Number(slot.assignment_revision || 1) + 1; changed += 1; }
        }
        syncMatchesFromSlots(round.id);
        if (changed) round.proposal_revision = Number(round.proposal_revision || 1) + 1;
        model.session.revision += 1;
        return { success: true, noChange: changed === 0, session: model.session, round, changes: Array.from({ length: changed }, (_, index) => ({ index })) };
      }

      if (body.commandType === 'start_proposed_round' || name === 'startKotcRound') {
        await sleep(600);
        const round = currentRound();
        for (const slot of currentSlots()) if (body.slotParticipantIds?.[slot.id]) slot.participant_id = body.slotParticipantIds[slot.id];
        syncMatchesFromSlots(round.id);
        round.status = 'started';
        round.started_at = new Date().toISOString();
        round.confirmed_at = round.started_at;
        model.session.status = 'in_progress';
        model.session.revision += 1;
        if (!model.session.actual_first_round_start) model.session.actual_first_round_start = round.started_at;
        return { success: true, session: model.session, round };
      }

      if (body.commandType === 'undo_start_round') {
        await sleep(800);
        const round = currentRound();
        round.status = 'proposed';
        round.started_at = null;
        round.confirmed_at = null;
        model.session.status = Number(round.round_number) === 1 ? 'ready' : 'in_progress';
        model.session.revision += 1;
        if (Number(round.round_number) === 1) model.session.actual_first_round_start = null;
        const duration = Number(model.session.play_minutes || 8) * 60;
        model.timer = { roundId: round.id, durationSeconds: duration, remainingSeconds: duration, running: false, deadlineAt: null, lastAction: 'reset' };
        return { success: true, session: model.session, round };
      }

      if (name === 'saveKotcScore' || body.commandType === 'complete_match' || body.commandType === 'correct_match') {
        await sleep(320);
        const match = model.matches.find(m => m.id === body.matchId);
        const correction = body.commandType === 'correct_match';
        match.team_a_score = Number(body.teamAScore);
        match.team_b_score = Number(body.teamBScore);
        match.winner_side = match.team_a_score === match.team_b_score ? body.servingSideAtHorn : match.team_a_score > match.team_b_score ? 'A' : 'B';
        match.status = 'completed';
        match.completed_at = match.completed_at || new Date().toISOString();
        match.scoring_lock_owner = null;
        match.scoring_lock_expires_at = null;
        if (correction) match.correction_count = Number(match.correction_count || 0) + 1;
        match.revision += 1;
        return { success: true, match, correction };
      }

      if (name === 'prepareKotcNextRound' || body.commandType === 'generate_next_round') {
        if(model.session.scoring_mode==='first_court_to_target'){
          const call=JSON.parse(model.session.timer_state_json||'{}');
          if(call.firstCourtCalledRoundId!==currentRound().id)return {success:false,error:'Call End Round first'};
          if(!currentMatches().some(m=>Math.max(Number(m.team_a_score||0),Number(m.team_b_score||0))===11))return {success:false,error:'One court must reach 11'};
          if(currentMatches().some(m=>m.status!=='completed'))return {success:false,error:'Unresolved court'};
        }

        await sleep(500);
        const prior = currentRound();
        prior.status = 'completed';
        prior.completed_at = new Date().toISOString();
        const priorActive = new Set(currentSlots().map(slot => slot.participant_id));
        const priorBench = model.participants.filter(p => ['present', 'registered', 'confirmed', 'leaving_early'].includes(p.status) && !priorActive.has(p.id)).map(p => p.id);

        const next = makeRound(Number(prior.round_number) + 1, priorBench.slice().reverse());
        if(body.presetIndex){
          const preset=JSON.parse(model.session.preset_finish_json).presets[body.presetIndex-1];
          next.preset_finish_index=body.presetIndex;
          model.session.play_minutes=preset.minutes;
          model.session.scoring_mode='timed';
          const ss=model.slots.filter(slot=>slot.round_id===next.id).sort((a,b)=>a.ladder_court_rank-b.ladder_court_rank||a.team_side.localeCompare(b.team_side)||a.slot_number-b.slot_number);
          ss.forEach((slot,i)=>{const court=preset.courts[Math.floor(i/4)];slot.participant_id=(i%4<2?court.A:court.B)[i%2];});
          syncMatchesFromSlots(next.id);
          model.matches.filter(m=>m.round_id===next.id).forEach(m=>m.preset_finish_index=body.presetIndex);
        }

        model.session.revision += 1;
        return { success: true, session: model.session, round: next, slots:model.slots.filter(s=>s.round_id===next.id), matches:model.matches.filter(m=>m.round_id===next.id), participants:model.participants, runtimeVersion:'kotc-2026-09-10-r6' };
      }

      if (body.commandType === 'set_participant_status') {
        await sleep(300);
        const participant = model.participants.find(p => p.id === body.participantId);
        if (body.statusAction === 'voluntary_rest') {
          participant.status = 'voluntary_rest';
          participant.availability_effective_from_round = Number(model.session.current_round_number) + 1;
          participant.available_again_from_round = Number(model.session.current_round_number) + 2;
        } else if (body.statusAction === 'back_available') {
          participant.status = 'present';
          participant.availability_effective_from_round = null;
          participant.available_again_from_round = null;
        }
        model.session.revision += 1;
        return { success: true, session: model.session, participant };
      }

      if (body.commandType === 'pause_session' || body.commandType === 'resume_session') {
        await sleep(200);
        model.session.status = body.commandType === 'pause_session' ? 'paused' : 'in_progress';
        model.session.revision += 1;
        return { success: true, session: model.session };
      }
      return { success: true, session: model.session };
    }

    if (name === 'endKotcSession') {
      await sleep(450);
      if (body.action === 'finish') model.session.status = 'completed';
      if (body.action === 'abandon') model.session.status = 'abandoned';
      model.session.actual_session_end = new Date().toISOString();
      return { success: true, session: model.session };
    }

    if (name === 'kotcResultsShare') return { success: true, token: 'e2e-results', sent: 18 };
    return { success: true };
  };

  return model;
}

async function installMockBackend(page, model) {
  await page.route('**/api/apps/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname;
    if (path.includes('/entities/KotcPlayerAggregate')) return json(route, []);
    const marker = `/api/apps/${APP_ID}/functions/`;
    const index = path.indexOf(marker);
    if (index >= 0) {
      const name = decodeURIComponent(path.slice(index + marker.length).split('/')[0]);
      let body = {};
      try { body = request.postDataJSON() || {}; } catch { body = {}; }
      const payload = await model.handleFunction(name, body);
      return json(route, payload);
    }
    return json(route, []);
  });
}

async function dismissTimerFullscreen(page) {
  // The normal host flow must never manufacture a full-screen timer state. If a prior
  // explicit test/user action left it full-screen, return it to the docked in-page state.
  const exit = page.getByTitle('Exit full screen timer');
  if (await exit.count()) await exit.first().click();
  const dock = page.getByTitle('Dock timer back in page');
  if (await dock.count()) await dock.first().click();
}

async function scoreCurrentRound(page, courtCount = 4, baseScore = 11) {
  const timings = [];
  for (let court = 1; court <= courtCount; court++) {
    await page.getByTestId(`kotc-score-${court}-a`).fill(String(baseScore));
    await page.getByTestId(`kotc-score-${court}-b`).fill(String(Math.max(0, baseScore - 4 - court)));
    const button = page.getByTestId(`kotc-complete-${court}`);
    const started = Date.now();
    await button.click();
    await expect(page.getByTestId(`kotc-score-card-${court}`)).toContainText('Saved', { timeout: 2000 });
    timings.push(Date.now() - started);
  }
  return timings;
}

function metric(report, name, value, max) {
  report[name] = value;
  expect(value, `${name} should be <= ${max}ms but was ${value}ms`).toBeLessThanOrEqual(max);
}

test.use({ viewport: { width: 390, height: 844 } });

test('18-player mobile host journey: setup → controls → rounds → podium', async ({ page }, testInfo) => {
  const model = createModel();
  const report = {};
  await installMockBackend(page, model);
  page.on('dialog', dialog => dialog.accept());

  await page.goto('/e2e/kotcHarness.html');
  await expect(page.getByTestId('kotc-setup')).toBeVisible();
  await expect(page.getByTestId('kotc-setup')).toContainText('18 players');
  await expect(page.getByTestId('kotc-setup')).toContainText('4 courts');
  await expect(page.getByTestId('kotc-setup')).toContainText('2 bench');

  await page.getByRole('button', { name: 'Player 17', exact: true }).click();
  await page.getByRole('button', { name: 'Player 18', exact: true }).click();
  const create = page.getByTestId('kotc-create-session');
  const createAt = Date.now();
  await create.click();
  await expect(create).toContainText('Creating Round 1…');
  metric(report, 'create_ack_ms', Date.now() - createAt, 250);
  await expect(page.getByTestId('kotc-round-editor')).toBeVisible({ timeout: 2000 });
  metric(report, 'create_to_editor_ms', Date.now() - createAt, 1500);
  await expect(page.getByTestId('kotc-bench')).toContainText('Player 17');
  await expect(page.getByTestId('kotc-bench')).toContainText('Player 18');

  // The host must be able to get the scoring/public links from the live Round screen
  // without navigating backwards through the app.
  await page.getByTestId('kotc-quick-links').click();
  await expect(page.getByTestId('kotc-session-menu-panel')).toBeVisible();
  await expect(page.getByRole('button', { name: /Player Link, Broadcasts & Access/ })).toBeVisible();
  await page.getByTestId('kotc-session-menu').click();

  // Mobile back/forward-cache recovery: returning to the host page must force a fresh
  // authoritative state read and leave Start Round actionable rather than stuck disabled.
  const stateReadsBeforeReturn=model.calls.filter(c=>c.name==='getKotcV2State').length;
  await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
  await expect.poll(()=>model.calls.filter(c=>c.name==='getKotcV2State').length).toBeGreaterThan(stateReadsBeforeReturn);
  await expect(page.getByTestId('kotc-start-round')).toBeEnabled();

  // Real host adjustment: swap a court player with a bench player before Round 1.
  const firstSlot = page.getByTestId('kotc-slot-r1-c1-A-1');
  const outgoingPlayer = (await firstSlot.innerText()).trim();
  await firstSlot.click();
  await page.getByTestId('kotc-bench-player-participant-17').click();
  await expect(page.getByTestId('kotc-bench')).toContainText(outgoingPlayer);

  // Lock one pair and make sure the editor reflects the saved lock. The lock action must
  // also persist the current proposed-round draft, so the court/bench swap is no longer
  // stranded only in the browser until START ROUND is pressed.
  const swappedSlotId='r1-c1-A-1';
  const swappedParticipantBeforeLock=model.slots.find(s=>s.id===swappedSlotId)?.participant_id;
  await page.getByRole('button', { name: 'Lock pair' }).first().click();
  await expect(page.getByRole('button', { name: 'Unlock' }).first()).toBeVisible({ timeout: 1500 });
  const pairLockCall=[...model.calls].reverse().find(c=>c.name==='setKotcPairLock');
  expect(pairLockCall?.body?.slotParticipantIds).toBeTruthy();
  expect(model.slots.find(s=>s.id===swappedSlotId)?.participant_id).not.toBe(swappedParticipantBeforeLock);
  expect(Number(model.rounds.find(r=>r.id==='round-1')?.proposal_revision||0)).toBeGreaterThan(1);

  // Busy-hall setup: move an entire four-player court as one unit, save it without
  // starting the round, then reload and prove that the saved court layout survives.
  const court4Before=model.slots.filter(s=>s.round_id==='round-1'&&Number(s.ladder_court_rank)===4).sort((a,b)=>String(a.team_side).localeCompare(String(b.team_side))||Number(a.slot_number)-Number(b.slot_number)).map(s=>s.participant_id);
  const courtMove=page.getByTestId('kotc-whole-court-drag-4');
  await courtMove.focus();await courtMove.press('Space');await courtMove.press('ArrowUp');await courtMove.press('ArrowUp');await courtMove.press('Space');
  const saveRound=page.getByTestId('kotc-save-round-setup');
  await expect(saveRound).toBeEnabled();
  const saveBefore=model.calls.filter(c=>c.name==='kotcCommand'&&c.body.commandType==='adjust_proposed_round').length;
  const saveStarted=Date.now();await saveRound.click();await expect(page.getByText('Saving Round 1 setup… command sent')).toBeVisible({timeout:300});metric(report,'round_setup_save_ack_ms',Date.now()-saveStarted,300);await expect(page.getByTestId('kotc-save-round-status')).toContainText('Round setup saved',{timeout:1800});
  expect(model.calls.filter(c=>c.name==='kotcCommand'&&c.body.commandType==='adjust_proposed_round').length-saveBefore).toBe(1);
  const court2After=model.slots.filter(s=>s.round_id==='round-1'&&Number(s.ladder_court_rank)===2).sort((a,b)=>String(a.team_side).localeCompare(String(b.team_side))||Number(a.slot_number)-Number(b.slot_number)).map(s=>s.participant_id);
  expect(court2After).toEqual(court4Before);report.whole_court_drag_saved=true;
  const movedCourtName=model.participants.find(p=>p.id===court4Before[0])?.display_name;
  await page.reload();await expect(page.getByTestId('kotc-round-editor')).toBeVisible({timeout:1800});await expect(page.getByTestId('kotc-whole-court-2')).toContainText(movedCourtName);report.round_setup_survives_reload=true;

  // START ROUND must acknowledge instantly and transition to LIVE promptly.
  let started = Date.now();
  const startRound = page.getByTestId('kotc-start-round');
  await startRound.click();
  await expect(startRound).toContainText('Starting…');
  metric(report, 'start_ack_ms', Date.now() - started, 250);
  await expect(page.getByText('Round 1 — LIVE')).toBeVisible({ timeout: 2000 });
  metric(report, 'start_to_live_ms', Date.now() - started, 1500);
  await expect(page.getByTestId('kotc-timer-pause')).toBeVisible({ timeout: 1000 });
  metric(report, 'start_to_timer_running_ms', Date.now() - started, 1700);

  // Timer controls: pause → reset → explicit Start Timer.
  await page.getByTestId('kotc-timer-pause').click();
  await expect(page.getByTestId('kotc-timer-start')).toContainText(/Resume Timer|Start Timer/);
  await page.getByTestId('kotc-timer-reset').click();
  await expect(page.getByTestId('kotc-timer-value')).toHaveText('08:00');
  await expect(page.getByTestId('kotc-timer-start')).toContainText('Start Timer');
  await page.getByTestId('kotc-timer-start').click();
  await expect(page.getByTestId('kotc-timer-pause')).toBeVisible();
  await dismissTimerFullscreen(page);

  // Undo must keep accepted feedback visible for the entire backend delay.
  const undo = page.getByTestId('kotc-undo-start');
  await undo.scrollIntoViewIfNeeded();
  started = Date.now();
  await undo.evaluate(element => element.click());
  await expect(undo).toContainText('Returning to Round Setup…');
  await expect(undo).toHaveAttribute('aria-busy', 'true');
  metric(report, 'undo_ack_ms', Date.now() - started, 250);
  await sleep(350);
  await expect(undo).toContainText('Returning to Round Setup…');
  await expect(undo).toBeDisabled();
  await expect(page.getByTestId('kotc-round-editor')).toBeVisible({ timeout: 1600 });
  metric(report, 'undo_to_editor_ms', Date.now() - started, 1500);
  expect(model.timer?.running).toBe(false);
  expect(model.timer?.remainingSeconds).toBe(480);

  // Start again and complete Round 1.
  started = Date.now();
  await page.getByTestId('kotc-start-round').click();
  await expect(page.getByText('Round 1 — LIVE')).toBeVisible({ timeout: 1800 });
  metric(report, 'restart_to_live_ms', Date.now() - started, 1500);
  await dismissTimerFullscreen(page);
  // Host-only sessions remain fast: ordinary score entry does not create scorer-lease traffic.
  // Collaborative first-claim-wins locking is covered separately by the host + two scorer robot.
  const claimsBefore=model.calls.filter(c=>c.body?.commandType==='host_claim_score').length;
  await page.getByTestId('kotc-score-1-a').focus();
  expect(model.calls.filter(c=>c.body?.commandType==='host_claim_score').length).toBe(claimsBefore);
  report.round1_score_save_ms = await scoreCurrentRound(page, 4, 11);
  for (const ms of report.round1_score_save_ms) expect(ms).toBeLessThanOrEqual(1200);

  await expect(page.getByText('All scores saved for Round 1')).toBeVisible({ timeout: 1800 });
  expect(model.rounds.find(r => r.round_number === 1)?.status).toBe('started');
  started = Date.now();
  await page.getByTestId('kotc-prepare-next-round').click();
  await expect(page.getByTestId('kotc-start-round')).toContainText('START ROUND 2', { timeout: 2200 });
  metric(report, 'round1_review_to_round2_editor_ms', Date.now() - started, 2200);
  expect(model.rounds.find(r => r.round_number === 1)?.status).toBe('completed');

  // Round 2: start, then use the real Session Menu to sit one player out for the next round.
  await page.getByTestId('kotc-start-round').click();
  await expect(page.getByText('Round 2 — LIVE')).toBeVisible({ timeout: 1800 });
  await dismissTimerFullscreen(page);
  await page.getByTestId('kotc-session-menu').click();
  await page.getByTestId('kotc-players-menu').click();
  await expect(page.getByTestId('kotc-add-player-visible')).toBeVisible();
  await page.getByTestId('kotc-add-player-visible').click();
  await expect(page.getByTestId('kotc-add-player-panel')).toBeVisible();
  await page.getByTestId('kotc-add-player-visible').click();
  await page.getByTestId('kotc-player-participant-03').click();
  await page.getByTestId('kotc-player-sit-out').click();
  await expect(page.getByTestId('kotc-player-participant-03')).toContainText('Bench · this round', { timeout: 1500 });
  expect(model.participants.find(p => p.id === 'participant-03')?.status).toBe('voluntary_rest');

  report.round2_score_save_ms = await scoreCurrentRound(page, 4, 10);
  await expect(page.getByText('All scores saved for Round 2')).toBeVisible({ timeout: 1800 });
  await page.getByTestId('kotc-prepare-next-round').click();
  await expect(page.getByTestId('kotc-start-round')).toContainText('START ROUND 3', { timeout: 2200 });
  const round3Ids = new Set(model.slots.filter(s => s.round_id === 'round-3').map(s => s.participant_id));
  expect(round3Ids.has('participant-03'), 'one-round rest player must not be assigned in Round 3').toBe(false);

  // Round 3: prove the reduced available roster still stages correctly, then finish the session.
  await page.getByTestId('kotc-start-round').click();
  await expect(page.getByText('Round 3 — LIVE')).toBeVisible({ timeout: 1800 });
  await dismissTimerFullscreen(page);
  const round3CourtCount = model.rounds.find(r => r.id === 'round-3')?.active_court_count || 4;
  report.round3_score_save_ms = await scoreCurrentRound(page, round3CourtCount, 9);
  await expect(page.getByText('All scores saved for Round 3')).toBeVisible({ timeout: 1800 });

  const finishButton = page.getByTestId('kotc-finish-session');
  if (!(await finishButton.isVisible().catch(() => false))) await page.getByTestId('kotc-session-menu').click();
  await expect(finishButton).toBeVisible();
  started = Date.now();
  await finishButton.click();
  await expect(page.getByTestId('kotc-podium')).toBeVisible({ timeout: 1800 });
  metric(report, 'finish_to_podium_ms', Date.now() - started, 1500);
  await expect(page.getByText('Session complete')).toBeVisible();
  await expect(page.getByText('Gold')).toBeVisible();
  await expect(page.getByText('Silver')).toBeVisible();
  await expect(page.getByText('Bronze')).toBeVisible();

  // Post-event audit correction: reopen Round 1 / Court 1, reverse the result and
  // confirm RallyHub stores it as a correction without rewriting later court assignments.
  await expect(page.getByText('Review & Correct Results')).toBeVisible();
  await page.getByRole('button',{name:'Round 1',exact:true}).click();
  const preCorrectionRound2=JSON.stringify(model.slots.filter(s=>s.round_id==='round-2'));
  const reviewCard=page.getByTestId('kotc-score-card-1').first();
  await reviewCard.getByRole('button',{name:'Edit result'}).click();
  await reviewCard.getByTestId('kotc-score-1-a').fill('2');
  await reviewCard.getByTestId('kotc-score-1-b').fill('12');
  await reviewCard.getByRole('button',{name:'Save Correction'}).click();
  await expect(reviewCard).toContainText('Saved 2–12',{timeout:1800});
  const corrected=model.matches.find(m=>m.id==='match-r1-c1');
  expect(corrected.correction_count).toBe(1);
  expect(corrected.winner_side).toBe('B');
  expect(JSON.stringify(model.slots.filter(s=>s.round_id==='round-2'))).toBe(preCorrectionRound2);
  report.post_event_score_correction=true;

  report.rounds_created = model.rounds.length;
  report.function_calls = model.calls.length;
  console.log(`KOTC HOST JOURNEY REPORT\n${JSON.stringify(report, null, 2)}`);
  await testInfo.attach('kotc-host-journey-report.json', { body: JSON.stringify(report, null, 2), contentType: 'application/json' });
});


test('First court to 11: whistle, partial scores, serving tie, 18-player bench and round transition',async({page})=>{
 const model=createModel();await installMockBackend(page,model);page.on('dialog',d=>d.accept());
 await page.goto('/e2e/kotcHarness.html');
 await expect(page.getByTestId('kotc-setup')).toBeVisible();
 await page.getByRole('combobox').first().click();
 await page.getByRole('option',{name:/First court to 11/}).click();
 await page.getByRole('button',{name:'Player 17',exact:true}).click();
 await page.getByRole('button',{name:'Player 18',exact:true}).click();
 await page.getByTestId('kotc-create-session').click();
 await expect(page.getByTestId('kotc-round-editor')).toBeVisible();
 expect(model.session.scoring_mode).toBe('first_court_to_target');
 expect(model.session.score_target).toBe(11);
 await expect(page.getByTestId('kotc-bench')).toContainText('Player 17');
 await expect(page.getByTestId('kotc-bench')).toContainText('Player 18');
 await page.getByTestId('kotc-start-round').click();
 await expect(page.getByText('Round 1 — LIVE')).toBeVisible();
 const scores=[[11,7],[8,6],[5,5],[9,4]];
 for(let c=1;c<=4;c++){
  await page.getByTestId(`kotc-score-${c}-a`).fill(String(scores[c-1][0]));
  await page.getByTestId(`kotc-score-${c}-b`).fill(String(scores[c-1][1]));
  if(c===3){await page.getByTestId('kotc-serving-3-b').click();}
  await page.getByTestId(`kotc-complete-${c}`).click();
  await expect(page.getByTestId(`kotc-score-card-${c}`)).toContainText('Saved');
 }
 expect(model.matches.find(m=>m.ladder_court_rank===3).winner_side).toBe('B');
 await expect(page.getByRole('button',{name:'End Round — First Court Reached 11'})).toBeVisible();
 await page.getByRole('button',{name:'End Round — First Court Reached 11'}).click();
 await expect(page.getByText(/Whistle called · Collect scores/)).toBeVisible();
 expect(JSON.parse(model.session.timer_state_json).firstCourtCalledRoundId).toBe('round-1');
 await page.getByTestId('kotc-prepare-next-round').click();
 await expect(page.getByTestId('kotc-start-round')).toContainText('START ROUND 2');
 expect(model.rounds.find(r=>r.round_number===1).status).toBe('completed');
 expect(model.rounds.find(r=>r.round_number===2).bench_count).toBe(2);
 expect(model.matches.filter(m=>m.round_number===1).map(m=>m.winner_side)).toEqual(['A','A','B','A']);
});


test('Preset Finish: host saves two timed layouts, activates preset and preserves previous scores', async ({page})=>{
 const model=createModel();await installMockBackend(page,model);page.on('dialog',d=>d.accept());
 await page.goto('/e2e/kotcHarness.html');
 await page.getByRole('button',{name:'Player 17',exact:true}).click();
 await page.getByRole('button',{name:'Player 18',exact:true}).click();
 await page.getByTestId('kotc-create-session').click();
 await expect(page.getByTestId('kotc-preset-finish-editor')).toBeVisible();
 await page.getByTestId('kotc-preset-finish-editor').getByRole('button',{name:'Configure'}).click();
 await expect(page.getByLabel('Preset 1 minutes')).toHaveValue('15');
 await expect(page.getByLabel('Preset 2 minutes')).toHaveValue('15');
 const presetOne=page.getByTestId('kotc-court-layout-preset-1');
 const presetTwo=page.getByTestId('kotc-court-layout-preset-2');
 await expect(presetOne.getByTestId('kotc-whole-court-1')).toBeVisible();
 await expect(presetTwo.getByTestId('kotc-whole-court-4')).toBeVisible();
 await expect(presetOne.getByText('Move court').first()).toBeVisible();
 await expect(presetOne.getByRole('button',{name:'Lock pair'}).first()).toBeVisible();
 await expect(presetOne.getByTestId('kotc-bench')).toContainText('Player 17');
 await presetOne.getByRole('button',{name:'Lock pair'}).first().click();
 await expect(presetOne.getByText('LOCKED PAIR').first()).toBeVisible();
 await presetOne.getByTestId('kotc-bench').getByRole('button',{name:'Player 17'}).click();
 await presetOne.getByTestId('kotc-whole-court-1').getByRole('button',{name:'Player 09'}).click();
 await expect(presetOne.getByTestId('kotc-whole-court-1')).toContainText('Player 17');
 await page.getByLabel('Preset 1 minutes').fill('10');
 await page.getByLabel('Preset 2 minutes').fill('12');
 await page.getByTestId('kotc-save-preset-finish').click();
 await expect.poll(()=>model.calls.some(c=>c.name==='saveKotcPresetFinish')).toBe(true);
 expect(JSON.parse(model.session.preset_finish_json).presets.map(p=>p.minutes)).toEqual([10,12]);
 await page.getByTestId('kotc-start-round').click();
 await expect(page.getByText('Round 1 — LIVE')).toBeVisible();
 await scoreCurrentRound(page);
 await expect(page.getByTestId('kotc-activate-preset-finish')).toBeVisible();
 const before=model.matches.filter(m=>m.round_number===1).map(m=>({id:m.id,a:m.team_a_score,b:m.team_b_score}));
 await page.getByTestId('kotc-activate-preset-finish').getByRole('button',{name:'Activate Preset 1'}).click();
 await expect(page.getByTestId('kotc-start-round')).toContainText('START ROUND 2',{timeout:5000});
 expect(model.rounds.find(r=>r.round_number===2).preset_finish_index).toBe(1);
 expect(model.session.play_minutes).toBe(10);
 expect(model.matches.filter(m=>m.round_number===1).map(m=>({id:m.id,a:m.team_a_score,b:m.team_b_score}))).toEqual(before);
 await expect(page.getByTestId('kotc-preset-finish-editor')).toBeVisible();
 await page.getByTestId('kotc-start-round').click();
 await expect(page.getByText('Round 2 — LIVE')).toBeVisible();
 await scoreCurrentRound(page);
 await expect(page.getByTestId('kotc-activate-preset-finish')).toContainText('Preset 2');
 await page.getByTestId('kotc-activate-preset-finish').getByRole('button',{name:'Activate Preset 2'}).click();
 await expect(page.getByTestId('kotc-start-round')).toContainText('START ROUND 3',{timeout:5000});
 expect(model.rounds.find(r=>r.round_number===3).preset_finish_index).toBe(2);
 expect(model.session.play_minutes).toBe(12);
 expect(model.matches.filter(m=>m.round_number===1).map(m=>({id:m.id,a:m.team_a_score,b:m.team_b_score}))).toEqual(before);

});


 test('Mixed format: 17 players prepare timed presets before First to 11 and preserve results', async ({page})=>{
 const model=createModel();await installMockBackend(page,model);page.on('dialog',d=>d.accept());
 await page.goto('/e2e/kotcHarness.html');
 await page.getByRole('combobox').first().click();
 await page.getByRole('option',{name:/First court to 11/}).click();
 await page.getByRole('button',{name:'Player 17',exact:true}).click();
 await page.getByTestId('kotc-create-session').click();
 await expect(page.getByTestId('kotc-round-editor')).toBeVisible();
 expect(model.session.scoring_mode).toBe('first_court_to_target');
 await expect(page.getByTestId('kotc-preset-finish-editor')).toBeVisible();
 await page.getByTestId('kotc-preset-finish-editor').getByRole('button',{name:'Configure'}).click();
 await expect(page.getByLabel('Preset 1 minutes')).toHaveValue('15');
 await expect(page.getByLabel('Preset 2 minutes')).toHaveValue('15');
 await page.getByTestId('kotc-save-preset-finish').click();
 await expect.poll(()=>model.calls.some(c=>c.name==='saveKotcPresetFinish')).toBe(true);
 expect(model.session.scoring_mode).toBe('first_court_to_target');
 await page.getByTestId('kotc-start-round').click();
 await expect(page.getByText('Round 1 — LIVE')).toBeVisible();
 for(let c=1;c<=4;c++){
 await page.getByTestId(`kotc-score-${c}-a`).fill(c===1?'11':'8');
 await page.getByTestId(`kotc-score-${c}-b`).fill('6');
 await page.getByTestId(`kotc-complete-${c}`).click();
 await expect(page.getByTestId(`kotc-score-card-${c}`)).toContainText('Saved');
 }
 await page.getByRole('button',{name:'End Round — First Court Reached 11'}).click();
 await expect(page.getByText(/Whistle called · Collect scores/)).toBeVisible();
 const before=model.matches.filter(m=>m.round_number===1).map(m=>[m.id,m.team_a_score,m.team_b_score]);
 for(let i=1;i<=2;i++){
 await page.getByTestId('kotc-activate-preset-finish').getByRole('button',{name:`Activate Preset ${i}`}).click();
 await expect(page.getByTestId('kotc-start-round')).toContainText(`START ROUND ${i+1}`);
 expect(model.session.scoring_mode).toBe('timed');
 expect(model.session.play_minutes).toBe(15);
 await page.getByTestId('kotc-start-round').click();
 await expect(page.getByText(`Round ${i+1} — LIVE`)).toBeVisible();
 await expect(page.getByTestId('kotc-timer-pause')).toBeVisible();
 await page.getByTestId('kotc-timer-pause').click();
 await page.getByTestId('kotc-timer-reset').click();
 await expect(page.getByTestId('kotc-timer-value')).toHaveText('15:00');
 await page.getByTestId('kotc-timer-start').click();
 await expect(page.getByTestId('kotc-timer-pause')).toBeVisible();
 await dismissTimerFullscreen(page);
 await scoreCurrentRound(page);
 expect(model.matches.filter(m=>m.round_number===1).map(m=>[m.id,m.team_a_score,m.team_b_score])).toEqual(before);
 }
 expect(model.matches.filter(m=>m.status==='completed')).toHaveLength(12);
 const finish=page.getByTestId('kotc-finish-session');
 if(!(await finish.isVisible()))await page.getByTestId('kotc-session-menu').click();
 await finish.click();
 await expect(page.getByTestId('kotc-podium')).toBeVisible();
 await expect(page.getByText('Session complete')).toBeVisible();
 await expect(page.getByText('Gold')).toBeVisible();
 await expect(page.getByText('Silver')).toBeVisible();
 await expect(page.getByText('Bronze')).toBeVisible();
 });

test('Save scoring format before start and retain after reload',async({page})=>{
 const model=createModel();await installMockBackend(page,model);await page.goto('/e2e/kotcHarness.html');await page.getByTestId('kotc-create-session').click();await expect(page.getByTestId('kotc-round-editor')).toBeVisible();
 for(const [label,mode] of [['First to 11 · All Stop','first_court_to_target'],['Timed','timed'],['First to 11 · All Stop','first_court_to_target']]){
 await page.getByTestId('kotc-prestart-scoring-mode').getByRole('button',{name:label,exact:true}).click();await page.getByTestId('kotc-save-scoring-mode').click();await expect(page.getByTestId('kotc-save-scoring-mode')).toHaveText('Scoring format saved');expect(model.session.scoring_mode).toBe(mode);expect(model.rounds[0].status).toBe('proposed');await page.reload();await expect(page.getByTestId('kotc-save-scoring-mode')).toBeDisabled();expect(model.session.scoring_mode).toBe(mode);
 }
 await page.getByTestId('kotc-start-round').click();await expect(page.getByText('Round 1 — LIVE')).toBeVisible();expect(model.session.scoring_mode).toBe('first_court_to_target');
});

test('mobile flags a stale four-court opening draw after withdrawal and bench selection', async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  const model=createModel();
  const ids=model.players.slice(0,16).map(p=>p.id);
  await model.handleFunction('createKotcV2Session',{playerOrder:ids,rankingOrder:ids,round1BenchIds:[],venueCourtLimit:4,playMinutes:8,scoringMode:'timed'});
  const round=model.rounds[0];
  const roster=model.participants.filter(p=>ids.includes(p.player_id));
  expect(roster).toHaveLength(16);
  roster[15].status='withdrawn';
  for(const p of roster.slice(12,15)){p.status='voluntary_rest';p.availability_effective_from_round=1;p.available_again_from_round=2;}
  await installMockBackend(page,model);
  await page.goto('/e2e/kotcHarness.html');
  const warning=page.getByTestId('kotc-opening-roster-conflict');
  await expect(warning).toContainText('Round 1 still shows the old draw');
  await expect(warning).toContainText('3 courts and 3 on the bench');
  expect(round.status).toBe('proposed');
  expect(model.session.status).toBe('ready');
  expect(model.calls.filter(c=>c.name==='startKotcRound')).toHaveLength(0);
});
