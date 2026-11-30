# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: kotc-host-desktop.spec.mjs >> Base44 resilience: genuine prepare failure stays explicit and safely retryable
- Location: e2e/kotc-host-desktop.spec.mjs:551:1

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: getByTestId('kotc-prepare-status')
Expected substring: "Could not prepare the next round"
Received string:    "Base44 is temporarily busy. No second round request was sent. Refresh to check whether the round is ready before retrying."
Timeout: 2200ms

Call log:
  - Expect "toContainText" getByTestId('kotc-prepare-status') with timeout 2200ms
  - waiting for getByTestId('kotc-prepare-status')
    7 × locator resolved to <div data-dynamic-content="true" data-testid="kotc-prepare-status" data-collection-item-field="prepareStatus" data-source-location="src/components/kotc/KotcV2SessionView.jsx:439:7312" class="rounded-lg border p-2 text-xs font-semibold border-amber-400/30 bg-amber-500/10">Preparing the next round…</div>
      - unexpected value "Preparing the next round…"
    16 × locator resolved to <div data-dynamic-content="true" data-testid="kotc-prepare-status" data-collection-item-field="prepareStatus" data-source-location="src/components/kotc/KotcV2SessionView.jsx:439:7312" class="rounded-lg border p-2 text-xs font-semibold border-amber-400/30 bg-amber-500/10">Base44 is temporarily busy. No second round reque…</div>
       - unexpected value "Base44 is temporarily busy. No second round request was sent. Refresh to check whether the round is ready before retrying."

```

```yaml
- text: Base44 is temporarily busy. No second round request was sent. Refresh to check whether the round is ready before retrying.
```

# Test source

```ts
  455 |   await dismissTimerFullscreen(page);
  456 |   // Host-only sessions remain fast: ordinary score entry does not create scorer-lease traffic.
  457 |   // Collaborative first-claim-wins locking is covered separately by the host + two scorer robot.
  458 |   const claimsBefore=model.calls.filter(c=>c.body?.commandType==='host_claim_score').length;
  459 |   await page.getByTestId('kotc-score-1-a').focus();
  460 |   expect(model.calls.filter(c=>c.body?.commandType==='host_claim_score').length).toBe(claimsBefore);
  461 |   report.round1_score_save_ms = await scoreCurrentRound(page, 4, 11);
  462 |   for (const ms of report.round1_score_save_ms) expect(ms).toBeLessThanOrEqual(1200);
  463 | 
  464 |   await expect(page.getByText('All scores saved for Round 1')).toBeVisible({ timeout: 1800 });
  465 |   expect(model.rounds.find(r => r.round_number === 1)?.status).toBe('started');
  466 |   started = Date.now();
  467 |   await page.getByTestId('kotc-prepare-next-round').click();
  468 |   await expect(page.getByTestId('kotc-start-round')).toContainText('START ROUND 2', { timeout: 2200 });
  469 |   metric(report, 'round1_review_to_round2_editor_ms', Date.now() - started, 2200);
  470 |   expect(model.rounds.find(r => r.round_number === 1)?.status).toBe('completed');
  471 | 
  472 |   // Round 2: start, then use the real Session Menu to sit one player out for the next round.
  473 |   await page.getByTestId('kotc-start-round').click();
  474 |   await expect(page.getByText('Round 2 — LIVE')).toBeVisible({ timeout: 1800 });
  475 |   await dismissTimerFullscreen(page);
  476 |   await page.getByTestId('kotc-session-menu').click();
  477 |   await page.getByTestId('kotc-players-menu').click();
  478 |   await page.getByTestId('kotc-player-participant-03').click();
  479 |   await page.getByTestId('kotc-player-sit-out').click();
  480 |   await expect(page.getByTestId('kotc-player-participant-03')).toContainText('voluntary rest', { timeout: 1500 });
  481 |   expect(model.participants.find(p => p.id === 'participant-03')?.status).toBe('voluntary_rest');
  482 | 
  483 |   report.round2_score_save_ms = await scoreCurrentRound(page, 4, 10);
  484 |   await expect(page.getByText('All scores saved for Round 2')).toBeVisible({ timeout: 1800 });
  485 |   await page.getByTestId('kotc-prepare-next-round').click();
  486 |   await expect(page.getByTestId('kotc-start-round')).toContainText('START ROUND 3', { timeout: 2200 });
  487 |   const round3Ids = new Set(model.slots.filter(s => s.round_id === 'round-3').map(s => s.participant_id));
  488 |   expect(round3Ids.has('participant-03'), 'one-round rest player must not be assigned in Round 3').toBe(false);
  489 | 
  490 |   // Round 3: prove the reduced available roster still stages correctly, then finish the session.
  491 |   await page.getByTestId('kotc-start-round').click();
  492 |   await expect(page.getByText('Round 3 — LIVE')).toBeVisible({ timeout: 1800 });
  493 |   await dismissTimerFullscreen(page);
  494 |   const round3CourtCount = model.rounds.find(r => r.id === 'round-3')?.active_court_count || 4;
  495 |   report.round3_score_save_ms = await scoreCurrentRound(page, round3CourtCount, 9);
  496 |   await expect(page.getByText('All scores saved for Round 3')).toBeVisible({ timeout: 1800 });
  497 | 
  498 |   const finishButton = page.getByTestId('kotc-finish-session');
  499 |   if (!(await finishButton.isVisible().catch(() => false))) await page.getByTestId('kotc-session-menu').click();
  500 |   await expect(finishButton).toBeVisible();
  501 |   started = Date.now();
  502 |   await finishButton.click();
  503 |   await expect(page.getByTestId('kotc-podium')).toBeVisible({ timeout: 1800 });
  504 |   metric(report, 'finish_to_podium_ms', Date.now() - started, 1500);
  505 |   await expect(page.getByText('Session complete')).toBeVisible();
  506 |   await expect(page.getByText('Gold')).toBeVisible();
  507 |   await expect(page.getByText('Silver')).toBeVisible();
  508 |   await expect(page.getByText('Bronze')).toBeVisible();
  509 | 
  510 |   // Post-event audit correction: reopen Round 1 / Court 1, reverse the result and
  511 |   // confirm RallyHub stores it as a correction without rewriting later court assignments.
  512 |   await expect(page.getByText('Review & Correct Results')).toBeVisible();
  513 |   await page.getByRole('button',{name:'Round 1',exact:true}).click();
  514 |   const preCorrectionRound2=JSON.stringify(model.slots.filter(s=>s.round_id==='round-2'));
  515 |   const reviewCard=page.getByTestId('kotc-score-card-1').first();
  516 |   await reviewCard.getByRole('button',{name:'Edit result'}).click();
  517 |   await reviewCard.getByTestId('kotc-score-1-a').fill('2');
  518 |   await reviewCard.getByTestId('kotc-score-1-b').fill('12');
  519 |   await reviewCard.getByRole('button',{name:'Save Correction'}).click();
  520 |   await expect(reviewCard).toContainText('Saved 2–12',{timeout:1800});
  521 |   const corrected=model.matches.find(m=>m.id==='match-r1-c1');
  522 |   expect(corrected.correction_count).toBe(1);
  523 |   expect(corrected.winner_side).toBe('B');
  524 |   expect(JSON.stringify(model.slots.filter(s=>s.round_id==='round-2'))).toBe(preCorrectionRound2);
  525 |   report.post_event_score_correction=true;
  526 | 
  527 |   report.rounds_created = model.rounds.length;
  528 |   report.function_calls = model.calls.length;
  529 |   console.log(`KOTC DESKTOP HOST JOURNEY REPORT\n${JSON.stringify(report, null, 2)}`);
  530 |   await testInfo.attach('kotc-host-desktop-journey-report.json', { body: JSON.stringify(report, null, 2), contentType: 'application/json' });
  531 | });
  532 | 
  533 | test('Base44 resilience: score committed but response fails is reconciled as Saved',async({page})=>{
  534 |   const model=createModel({commitThenFailScore:true});await installMockBackend(page,model);page.on('dialog',d=>d.accept());
  535 |   await createAndStartRoundOne(page);
  536 |   await page.getByTestId('kotc-score-1-a').fill('11');await page.getByTestId('kotc-score-1-b').fill('7');
  537 |   await page.getByTestId('kotc-complete-1').click();
  538 |   await expect(page.getByTestId('kotc-score-card-1')).toContainText('Saved 11–7',{timeout:2200});
  539 |   await expect(page.getByTestId('kotc-score-card-1')).not.toContainText('Retry Save');
  540 |   expect(model.scoreFailureInjected).toBe(true);expect(model.matches.find(m=>m.id==='match-r1-c1').revision).toBe(1);
  541 | });
  542 | 
  543 | test('Base44 resilience: next round committed but response fails is reconciled without duplicate generation',async({page})=>{
  544 |   const model=createModel({commitThenFailPrepare:true});await installMockBackend(page,model);page.on('dialog',d=>d.accept());
  545 |   await createAndStartRoundOne(page);await scoreCurrentRound(page,4,11);
  546 |   await page.getByTestId('kotc-prepare-next-round').click();
  547 |   await expect(page.getByTestId('kotc-start-round')).toContainText('START ROUND 2',{timeout:2500});
  548 |   expect(model.prepareFailureInjected).toBe(true);expect(model.rounds.filter(r=>r.round_number===2)).toHaveLength(1);
  549 | });
  550 | 
  551 | test('Base44 resilience: genuine prepare failure stays explicit and safely retryable',async({page})=>{
  552 |   const model=createModel({failPrepareBeforeCommit:true});await installMockBackend(page,model);page.on('dialog',d=>d.accept());
  553 |   await createAndStartRoundOne(page);await scoreCurrentRound(page,4,11);
  554 |   await page.getByTestId('kotc-prepare-next-round').click();
> 555 |   await expect(page.getByTestId('kotc-prepare-status')).toContainText('Could not prepare the next round',{timeout:2200});
      |                                                         ^ Error: expect(locator).toContainText(expected) failed
  556 |   expect(model.rounds.filter(r=>r.round_number===2)).toHaveLength(0);
  557 |   await expect(page.getByTestId('kotc-prepare-next-round')).toBeEnabled();
  558 | });
  559 | 
  560 | test('desktop usability: long host screens expose mouse-click up/down navigation',async({page})=>{
  561 |   const model=createModel();await installMockBackend(page,model);
  562 |   await page.goto('/e2e/kotcHarness.html');
  563 |   await expect(page.getByTestId('kotc-scroll-controls')).toBeVisible({timeout:1800});
  564 |   const before=await page.evaluate(()=>window.scrollY);
  565 |   await page.getByRole('button',{name:'Scroll down'}).click();
  566 |   await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBeGreaterThan(before+100);
  567 |   await expect(page.getByRole('button',{name:'Scroll up'})).toBeEnabled();
  568 |   await page.getByRole('button',{name:'Scroll up'}).click();
  569 |   await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBeLessThan(120);
  570 | });
  571 | 
  572 | test('desktop timer: full screen centres a dominant clock and exits back into the page',async({page})=>{
  573 |   const model=createModel();await installMockBackend(page,model);page.on('dialog',d=>d.accept());
  574 |   await createAndStartRoundOne(page);
  575 |   await page.getByTitle('Full screen timer').click();
  576 |   await expect(page.getByTitle('Exit full screen timer')).toBeVisible({timeout:1500});
  577 |   const metrics=await page.evaluate(()=>{const timer=document.querySelector('[data-testid="kotc-timer"]')?.getBoundingClientRect();const value=document.querySelector('[data-testid="kotc-timer-value"]')?.getBoundingClientRect();const style=getComputedStyle(document.querySelector('[data-testid="kotc-timer-value"]'));return{timer,value,fontSize:parseFloat(style.fontSize),w:innerWidth,h:innerHeight};});
  578 |   expect(metrics.timer.width).toBeGreaterThan(metrics.w*0.9);expect(metrics.timer.height).toBeGreaterThan(metrics.h*0.9);expect(metrics.fontSize).toBeGreaterThan(140);
  579 |   const valueCenterY=metrics.value.y+metrics.value.height/2;expect(Math.abs(valueCenterY-metrics.h/2)).toBeLessThan(metrics.h*0.22);
  580 |   await page.getByTitle('Exit full screen timer').click();
  581 |   await expect.poll(()=>page.evaluate(()=>document.fullscreenElement===null),{timeout:2000}).toBe(true);
  582 |   await expect(page.getByTitle('Full screen timer')).toBeVisible({timeout:1500});
  583 |   await expect.poll(async()=>Math.round((await page.getByTestId('kotc-timer').boundingBox())?.height||9999),{timeout:2000}).toBeLessThan(520);
  584 | });
  585 | 
  586 | test('KOTC hall-pressure simulator: 18 players, 12 rounds, slow provider, rapid scoring, phone focus churn',async({page},testInfo)=>{
  587 |   test.setTimeout(120000);
  588 |   await page.setViewportSize({width:390,height:844});
  589 |   const stressProfile={
  590 |     getKotcV2State:[220,900,350],
  591 |     createKotcV2Session:[850],
  592 |     startKotcRound:[1250,420,1750,680,1100,510,1500,760],
  593 |     saveKotcScore:[900,1650,520,1250,700,1450,430,1050],
  594 |     prepareKotcNextRound:[1850,620,2250,880,1600,700],
  595 |     kotcTimer:[70,110,60],
  596 |     endKotcSession:[1450],
  597 |   };
  598 |   const model=createModel({stressProfile});
  599 |   const report={rounds:12,start_ack_ms:[],start_confirm_ms:[],score_ack_ms:[],score_burst_confirm_ms:[],prepare_ack_ms:[],prepare_confirm_ms:[]};
  600 |   await installMockBackend(page,model);page.on('dialog',d=>d.accept());
  601 |   await page.goto('/e2e/kotcHarness.html');
  602 |   await page.getByRole('button',{name:'Player 17',exact:true}).click();
  603 |   await page.getByRole('button',{name:'Player 18',exact:true}).click();
  604 |   await page.getByTestId('kotc-create-session').click();
  605 |   await expect(page.getByTestId('kotc-round-editor')).toBeVisible({timeout:3000});
  606 | 
  607 |   for(let round=1;round<=12;round++){
  608 |     const start=page.getByTestId('kotc-start-round');
  609 |     await expect(start).toContainText(`START ROUND ${round}`);
  610 |     const startAt=Date.now();
  611 |     await start.click();
  612 |     await expect(start).toContainText('Starting…',{timeout:250});
  613 |     report.start_ack_ms.push(Date.now()-startAt);
  614 |     await expect(page.getByTestId('kotc-host-action-status')).toContainText(`Starting Round ${round}`,{timeout:300});
  615 |     await sleep(180);
  616 |     await page.evaluate(()=>{window.dispatchEvent(new Event('focus'));document.dispatchEvent(new Event('visibilitychange'));window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:false}));});
  617 |     if(await page.getByTestId('kotc-host-action-status').isVisible().catch(()=>false)){
  618 |       await expect(page.getByTestId('kotc-host-action-status')).toContainText(`Starting Round ${round}`);
  619 |       await expect(start).toBeDisabled();
  620 |     }
  621 |     await expect(page.getByText(`Round ${round} — LIVE`)).toBeVisible({timeout:3500});
  622 |     report.start_confirm_ms.push(Date.now()-startAt);
  623 | 
  624 |     const hostClaimsBefore=model.calls.filter(c=>c.body?.commandType==='host_claim_score').length;
  625 |     for(let court=1;court<=4;court++){
  626 |       await page.getByTestId(`kotc-score-${court}-a`).fill(String(8+((round+court)%6)));
  627 |       await page.getByTestId(`kotc-score-${court}-b`).fill(String(2+((round*2+court)%5)));
  628 |     }
  629 |     const burstAt=Date.now();
  630 |     for(let court=1;court<=4;court++){
  631 |       const button=page.getByTestId(`kotc-complete-${court}`);
  632 |       const ackAt=Date.now();
  633 |       await button.click();
  634 |       await expect(button).toContainText('Saving…',{timeout:250});
  635 |       report.score_ack_ms.push(Date.now()-ackAt);
  636 |     }
  637 |     await sleep(220);
  638 |     await page.evaluate(()=>{window.dispatchEvent(new Event('focus'));document.dispatchEvent(new Event('visibilitychange'));});
  639 |     for(let court=1;court<=4;court++)await expect(page.getByTestId(`kotc-score-card-${court}`)).toContainText('Saved',{timeout:3000});
  640 |     report.score_burst_confirm_ms.push(Date.now()-burstAt);
  641 |     const hostClaimsAfter=model.calls.filter(c=>c.body?.commandType==='host_claim_score').length;
  642 |     expect(hostClaimsAfter,`Round ${round} must not claim scorer leases when no player scorer owns a court`).toBe(hostClaimsBefore);
  643 |     await expect(page.getByText(`All scores saved for Round ${round}`)).toBeVisible();
  644 | 
  645 |     if(round<12){
  646 |       const prepare=page.getByTestId('kotc-prepare-next-round');
  647 |       const prepAt=Date.now();
  648 |       await prepare.click();
  649 |       await expect(prepare).toContainText('Preparing Round…',{timeout:250});
  650 |       report.prepare_ack_ms.push(Date.now()-prepAt);
  651 |       await expect(page.getByTestId('kotc-host-action-status')).toContainText(new RegExp(`Checking Round ${round} scores|Preparing Round ${round+1}`),{timeout:300});
  652 |       await sleep(300);
  653 |       await page.evaluate(()=>{window.dispatchEvent(new Event('focus'));document.dispatchEvent(new Event('visibilitychange'));});
  654 |       if(await page.getByTestId('kotc-host-action-status').isVisible().catch(()=>false)){
  655 |         await expect(page.getByTestId('kotc-host-action-status')).toContainText(new RegExp(`Checking Round ${round} scores|Preparing Round ${round+1}`));
```