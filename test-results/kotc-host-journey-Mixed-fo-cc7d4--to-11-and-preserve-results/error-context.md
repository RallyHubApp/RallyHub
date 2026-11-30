# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: kotc-host-journey.spec.mjs >> Mixed format: 17 players prepare timed presets before First to 11 and preserve results
- Location: e2e/kotc-host-journey.spec.mjs:683:2

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByTestId('kotc-preset-finish-editor')
Expected: visible
Timeout: 3000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByTestId('kotc-preset-finish-editor') with timeout 3000ms
  - waiting for getByTestId('kotc-preset-finish-editor')

```

```yaml
- main:
  - paragraph: Round 1 — ROUND READY
  - paragraph: 4 courts · 2 bench
  - button "Roster":
    - img
    - text: Roster
  - button "Leaderboard":
    - img
    - text: Leaderboard
  - button "Links":
    - img
    - text: Links
  - button "Menu":
    - img
    - text: Menu
  - paragraph: What happens next
  - paragraph: Round 1 ready
  - paragraph: "Next: check the 4 court assignments and bench, then Start Round 1."
  - paragraph: ROUND 1 HAS NOT STARTED
  - paragraph: Call the court assignments below, make any host changes, then press START ROUND. The timer is not running and score entry is hidden until you start.
  - paragraph: Bench This Round
  - button "Player 17"
  - button "Player 18"
  - paragraph: Tap a court player, then a bench player, to swap them.
  - heading "Host Round Editor" [level=4]
  - paragraph: Tap two players to swap them, or drag a whole court by its handle to move that four-player group to another court rank.
  - img
  - text: Court 1
  - button "Move whole Court 1":
    - img
    - text: Move court
  - paragraph: Team A
  - button "Lock pair":
    - img
    - text: Lock pair
  - button "Player 01":
    - img
    - text: Player 01
  - button "Player 08":
    - img
    - text: Player 08
  - paragraph: Team B
  - button "Lock pair":
    - img
    - text: Lock pair
  - button "Player 09":
    - img
    - text: Player 09
  - button "Player 16":
    - img
    - text: Player 16
  - text: Court 2
  - button "Move whole Court 2":
    - img
    - text: Move court
  - paragraph: Team A
  - button "Lock pair":
    - img
    - text: Lock pair
  - button "Player 02":
    - img
    - text: Player 02
  - button "Player 07":
    - img
    - text: Player 07
  - paragraph: Team B
  - button "Lock pair":
    - img
    - text: Lock pair
  - button "Player 10":
    - img
    - text: Player 10
  - button "Player 15":
    - img
    - text: Player 15
  - text: Court 3
  - button "Move whole Court 3":
    - img
    - text: Move court
  - paragraph: Team A
  - button "Lock pair":
    - img
    - text: Lock pair
  - button "Player 03":
    - img
    - text: Player 03
  - button "Player 06":
    - img
    - text: Player 06
  - paragraph: Team B
  - button "Lock pair":
    - img
    - text: Lock pair
  - button "Player 11":
    - img
    - text: Player 11
  - button "Player 14":
    - img
    - text: Player 14
  - text: Court 4
  - button "Move whole Court 4":
    - img
    - text: Move court
  - paragraph: Team A
  - button "Lock pair":
    - img
    - text: Lock pair
  - button "Player 04":
    - img
    - text: Player 04
  - button "Player 05":
    - img
    - text: Player 05
  - paragraph: Team B
  - button "Lock pair":
    - img
    - text: Lock pair
  - button "Player 12":
    - img
    - text: Player 12
  - button "Player 13":
    - img
    - text: Player 13
  - paragraph: Round setup is saved
  - paragraph: You can leave this screen and return without losing the court layout.
  - button "Saved ✓" [disabled]
  - paragraph: Pre-Round Check
  - paragraph: Confirm the round time and hall sound before players begin.
  - button "Timed"
  - button "First to 11 · All Stop"
  - paragraph: Audio & announcements check
  - paragraph: "Current KOTC announcement: “5, 4, 3, 2, 1. Hand in your scores.” No other automatic round warnings."
  - button "Test Full Announcement":
    - img
    - text: Test Full Announcement
  - button "START ROUND 1":
    - img
    - text: START ROUND 1
  - paragraph: Change or redo the opening draw
  - paragraph: "For one or two changes, swap players in the editor above and save: other courts stay intact. To change the complete Round 1 draw or roster, return to setup; the unplayed draw is discarded but the roster is kept. Create Round 1 again after your changes."
  - button "Return to Setup / Redo Round 1 Draw":
    - img
    - text: Return to Setup / Redo Round 1 Draw
  - button "Restore Original Draw (undo unsaved edits)":
    - img
    - text: Restore Original Draw (undo unsaved edits)
  - paragraph: Player Device Verification
  - paragraph: Only check pending device requests when needed. Reduces background database traffic.
  - button "Check requests"
```

# Test source

```ts
  592 | });
  593 | 
  594 | 
  595 | test('First court to 11: whistle, partial scores, serving tie, 18-player bench and round transition',async({page})=>{
  596 |  const model=createModel();await installMockBackend(page,model);page.on('dialog',d=>d.accept());
  597 |  await page.goto('/e2e/kotcHarness.html');
  598 |  await expect(page.getByTestId('kotc-setup')).toBeVisible();
  599 |  await page.getByRole('combobox').first().click();
  600 |  await page.getByRole('option',{name:/First court to 11/}).click();
  601 |  await page.getByRole('button',{name:'Player 17',exact:true}).click();
  602 |  await page.getByRole('button',{name:'Player 18',exact:true}).click();
  603 |  await page.getByTestId('kotc-create-session').click();
  604 |  await expect(page.getByTestId('kotc-round-editor')).toBeVisible();
  605 |  expect(model.session.scoring_mode).toBe('first_court_to_target');
  606 |  expect(model.session.score_target).toBe(11);
  607 |  await expect(page.getByTestId('kotc-bench')).toContainText('Player 17');
  608 |  await expect(page.getByTestId('kotc-bench')).toContainText('Player 18');
  609 |  await page.getByTestId('kotc-start-round').click();
  610 |  await expect(page.getByText('Round 1 — LIVE')).toBeVisible();
  611 |  const scores=[[11,7],[8,6],[5,5],[9,4]];
  612 |  for(let c=1;c<=4;c++){
  613 |   await page.getByTestId(`kotc-score-${c}-a`).fill(String(scores[c-1][0]));
  614 |   await page.getByTestId(`kotc-score-${c}-b`).fill(String(scores[c-1][1]));
  615 |   if(c===3){await page.getByTestId('kotc-serving-3-b').click();}
  616 |   await page.getByTestId(`kotc-complete-${c}`).click();
  617 |   await expect(page.getByTestId(`kotc-score-card-${c}`)).toContainText('Saved');
  618 |  }
  619 |  expect(model.matches.find(m=>m.ladder_court_rank===3).winner_side).toBe('B');
  620 |  await expect(page.getByRole('button',{name:'End Round — First Court Reached 11'})).toBeVisible();
  621 |  await page.getByRole('button',{name:'End Round — First Court Reached 11'}).click();
  622 |  await expect(page.getByText(/Whistle called · Collect scores/)).toBeVisible();
  623 |  expect(JSON.parse(model.session.timer_state_json).firstCourtCalledRoundId).toBe('round-1');
  624 |  await page.getByTestId('kotc-prepare-next-round').click();
  625 |  await expect(page.getByTestId('kotc-start-round')).toContainText('START ROUND 2');
  626 |  expect(model.rounds.find(r=>r.round_number===1).status).toBe('completed');
  627 |  expect(model.rounds.find(r=>r.round_number===2).bench_count).toBe(2);
  628 |  expect(model.matches.filter(m=>m.round_number===1).map(m=>m.winner_side)).toEqual(['A','A','B','A']);
  629 | });
  630 | 
  631 | 
  632 | test('Preset Finish: host saves two timed layouts, activates preset and preserves previous scores', async ({page})=>{
  633 |  const model=createModel();await installMockBackend(page,model);page.on('dialog',d=>d.accept());
  634 |  await page.goto('/e2e/kotcHarness.html');
  635 |  await page.getByRole('button',{name:'Player 17',exact:true}).click();
  636 |  await page.getByRole('button',{name:'Player 18',exact:true}).click();
  637 |  await page.getByTestId('kotc-create-session').click();
  638 |  await expect(page.getByTestId('kotc-preset-finish-editor')).toBeVisible();
  639 |  await page.getByTestId('kotc-preset-finish-editor').getByRole('button',{name:'Configure'}).click();
  640 |  await expect(page.getByLabel('Preset 1 minutes')).toHaveValue('15');
  641 |  await expect(page.getByLabel('Preset 2 minutes')).toHaveValue('15');
  642 |  const presetOne=page.getByTestId('kotc-court-layout-preset-1');
  643 |  const presetTwo=page.getByTestId('kotc-court-layout-preset-2');
  644 |  await expect(presetOne.getByTestId('kotc-whole-court-1')).toBeVisible();
  645 |  await expect(presetTwo.getByTestId('kotc-whole-court-4')).toBeVisible();
  646 |  await expect(presetOne.getByText('Move court').first()).toBeVisible();
  647 |  await expect(presetOne.getByRole('button',{name:'Lock pair'}).first()).toBeVisible();
  648 |  await expect(presetOne.getByTestId('kotc-bench')).toContainText('Player 17');
  649 |  await presetOne.getByRole('button',{name:'Lock pair'}).first().click();
  650 |  await expect(presetOne.getByText('LOCKED PAIR').first()).toBeVisible();
  651 |  await presetOne.getByTestId('kotc-bench').getByRole('button',{name:'Player 17'}).click();
  652 |  await presetOne.getByTestId('kotc-whole-court-1').getByRole('button',{name:'Player 09'}).click();
  653 |  await expect(presetOne.getByTestId('kotc-whole-court-1')).toContainText('Player 17');
  654 |  await page.getByLabel('Preset 1 minutes').fill('10');
  655 |  await page.getByLabel('Preset 2 minutes').fill('12');
  656 |  await page.getByTestId('kotc-save-preset-finish').click();
  657 |  await expect.poll(()=>model.calls.some(c=>c.name==='saveKotcPresetFinish')).toBe(true);
  658 |  expect(JSON.parse(model.session.preset_finish_json).presets.map(p=>p.minutes)).toEqual([10,12]);
  659 |  await page.getByTestId('kotc-start-round').click();
  660 |  await expect(page.getByText('Round 1 — LIVE')).toBeVisible();
  661 |  await scoreCurrentRound(page);
  662 |  await expect(page.getByTestId('kotc-activate-preset-finish')).toBeVisible();
  663 |  const before=model.matches.filter(m=>m.round_number===1).map(m=>({id:m.id,a:m.team_a_score,b:m.team_b_score}));
  664 |  await page.getByTestId('kotc-activate-preset-finish').getByRole('button',{name:'Activate Preset 1'}).click();
  665 |  await expect(page.getByTestId('kotc-start-round')).toContainText('START ROUND 2',{timeout:5000});
  666 |  expect(model.rounds.find(r=>r.round_number===2).preset_finish_index).toBe(1);
  667 |  expect(model.session.play_minutes).toBe(10);
  668 |  expect(model.matches.filter(m=>m.round_number===1).map(m=>({id:m.id,a:m.team_a_score,b:m.team_b_score}))).toEqual(before);
  669 |  await expect(page.getByTestId('kotc-preset-finish-editor')).toBeVisible();
  670 |  await page.getByTestId('kotc-start-round').click();
  671 |  await expect(page.getByText('Round 2 — LIVE')).toBeVisible();
  672 |  await scoreCurrentRound(page);
  673 |  await expect(page.getByTestId('kotc-activate-preset-finish')).toContainText('Preset 2');
  674 |  await page.getByTestId('kotc-activate-preset-finish').getByRole('button',{name:'Activate Preset 2'}).click();
  675 |  await expect(page.getByTestId('kotc-start-round')).toContainText('START ROUND 3',{timeout:5000});
  676 |  expect(model.rounds.find(r=>r.round_number===3).preset_finish_index).toBe(2);
  677 |  expect(model.session.play_minutes).toBe(12);
  678 |  expect(model.matches.filter(m=>m.round_number===1).map(m=>({id:m.id,a:m.team_a_score,b:m.team_b_score}))).toEqual(before);
  679 | 
  680 | });
  681 | 
  682 | 
  683 |  test('Mixed format: 17 players prepare timed presets before First to 11 and preserve results', async ({page})=>{
  684 |  const model=createModel();await installMockBackend(page,model);page.on('dialog',d=>d.accept());
  685 |  await page.goto('/e2e/kotcHarness.html');
  686 |  await page.getByRole('combobox').first().click();
  687 |  await page.getByRole('option',{name:/First court to 11/}).click();
  688 |  await page.getByRole('button',{name:'Player 17',exact:true}).click();
  689 |  await page.getByTestId('kotc-create-session').click();
  690 |  await expect(page.getByTestId('kotc-round-editor')).toBeVisible();
  691 |  expect(model.session.scoring_mode).toBe('first_court_to_target');
> 692 |  await expect(page.getByTestId('kotc-preset-finish-editor')).toBeVisible();
      |                                                              ^ Error: expect(locator).toBeVisible() failed
  693 |  await page.getByTestId('kotc-preset-finish-editor').getByRole('button',{name:'Configure'}).click();
  694 |  await expect(page.getByLabel('Preset 1 minutes')).toHaveValue('15');
  695 |  await expect(page.getByLabel('Preset 2 minutes')).toHaveValue('15');
  696 |  await page.getByTestId('kotc-save-preset-finish').click();
  697 |  await expect.poll(()=>model.calls.some(c=>c.name==='saveKotcPresetFinish')).toBe(true);
  698 |  expect(model.session.scoring_mode).toBe('first_court_to_target');
  699 |  await page.getByTestId('kotc-start-round').click();
  700 |  await expect(page.getByText('Round 1 — LIVE')).toBeVisible();
  701 |  for(let c=1;c<=4;c++){
  702 |  await page.getByTestId(`kotc-score-${c}-a`).fill(c===1?'11':'8');
  703 |  await page.getByTestId(`kotc-score-${c}-b`).fill('6');
  704 |  await page.getByTestId(`kotc-complete-${c}`).click();
  705 |  await expect(page.getByTestId(`kotc-score-card-${c}`)).toContainText('Saved');
  706 |  }
  707 |  const before=model.matches.filter(m=>m.round_number===1).map(m=>[m.id,m.team_a_score,m.team_b_score]);
  708 |  for(let i=1;i<=2;i++){
  709 |  await page.getByTestId('kotc-activate-preset-finish').getByRole('button',{name:`Activate Preset ${i}`}).click();
  710 |  await expect(page.getByTestId('kotc-start-round')).toContainText(`START ROUND ${i+1}`);
  711 |  expect(model.session.scoring_mode).toBe('timed');
  712 |  expect(model.session.play_minutes).toBe(15);
  713 |  await page.getByTestId('kotc-start-round').click();
  714 |  await expect(page.getByText(`Round ${i+1} — LIVE`)).toBeVisible();
  715 |  await expect(page.getByTestId('kotc-timer-start')).toBeVisible();
  716 |  await scoreCurrentRound(page);
  717 |  expect(model.matches.filter(m=>m.round_number===1).map(m=>[m.id,m.team_a_score,m.team_b_score])).toEqual(before);
  718 |  }
  719 |  });
  720 | 
```