# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: kotc-host-journey.spec.mjs >> Mixed format: 17 players prepare timed presets before First to 11 and preserve results
- Location: e2e/kotc-host-journey.spec.mjs:684:2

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
  593 | });
  594 | 
  595 | 
  596 | test('First court to 11: whistle, partial scores, serving tie, 18-player bench and round transition',async({page})=>{
  597 |  const model=createModel();await installMockBackend(page,model);page.on('dialog',d=>d.accept());
  598 |  await page.goto('/e2e/kotcHarness.html');
  599 |  await expect(page.getByTestId('kotc-setup')).toBeVisible();
  600 |  await page.getByRole('combobox').first().click();
  601 |  await page.getByRole('option',{name:/First court to 11/}).click();
  602 |  await page.getByRole('button',{name:'Player 17',exact:true}).click();
  603 |  await page.getByRole('button',{name:'Player 18',exact:true}).click();
  604 |  await page.getByTestId('kotc-create-session').click();
  605 |  await expect(page.getByTestId('kotc-round-editor')).toBeVisible();
  606 |  expect(model.session.scoring_mode).toBe('first_court_to_target');
  607 |  expect(model.session.score_target).toBe(11);
  608 |  await expect(page.getByTestId('kotc-bench')).toContainText('Player 17');
  609 |  await expect(page.getByTestId('kotc-bench')).toContainText('Player 18');
  610 |  await page.getByTestId('kotc-start-round').click();
  611 |  await expect(page.getByText('Round 1 — LIVE')).toBeVisible();
  612 |  const scores=[[11,7],[8,6],[5,5],[9,4]];
  613 |  for(let c=1;c<=4;c++){
  614 |   await page.getByTestId(`kotc-score-${c}-a`).fill(String(scores[c-1][0]));
  615 |   await page.getByTestId(`kotc-score-${c}-b`).fill(String(scores[c-1][1]));
  616 |   if(c===3){await page.getByTestId('kotc-serving-3-b').click();}
  617 |   await page.getByTestId(`kotc-complete-${c}`).click();
  618 |   await expect(page.getByTestId(`kotc-score-card-${c}`)).toContainText('Saved');
  619 |  }
  620 |  expect(model.matches.find(m=>m.ladder_court_rank===3).winner_side).toBe('B');
  621 |  await expect(page.getByRole('button',{name:'End Round — First Court Reached 11'})).toBeVisible();
  622 |  await page.getByRole('button',{name:'End Round — First Court Reached 11'}).click();
  623 |  await expect(page.getByText(/Whistle called · Collect scores/)).toBeVisible();
  624 |  expect(JSON.parse(model.session.timer_state_json).firstCourtCalledRoundId).toBe('round-1');
  625 |  await page.getByTestId('kotc-prepare-next-round').click();
  626 |  await expect(page.getByTestId('kotc-start-round')).toContainText('START ROUND 2');
  627 |  expect(model.rounds.find(r=>r.round_number===1).status).toBe('completed');
  628 |  expect(model.rounds.find(r=>r.round_number===2).bench_count).toBe(2);
  629 |  expect(model.matches.filter(m=>m.round_number===1).map(m=>m.winner_side)).toEqual(['A','A','B','A']);
  630 | });
  631 | 
  632 | 
  633 | test('Preset Finish: host saves two timed layouts, activates preset and preserves previous scores', async ({page})=>{
  634 |  const model=createModel();await installMockBackend(page,model);page.on('dialog',d=>d.accept());
  635 |  await page.goto('/e2e/kotcHarness.html');
  636 |  await page.getByRole('button',{name:'Player 17',exact:true}).click();
  637 |  await page.getByRole('button',{name:'Player 18',exact:true}).click();
  638 |  await page.getByTestId('kotc-create-session').click();
  639 |  await expect(page.getByTestId('kotc-preset-finish-editor')).toBeVisible();
  640 |  await page.getByTestId('kotc-preset-finish-editor').getByRole('button',{name:'Configure'}).click();
  641 |  await expect(page.getByLabel('Preset 1 minutes')).toHaveValue('15');
  642 |  await expect(page.getByLabel('Preset 2 minutes')).toHaveValue('15');
  643 |  const presetOne=page.getByTestId('kotc-court-layout-preset-1');
  644 |  const presetTwo=page.getByTestId('kotc-court-layout-preset-2');
  645 |  await expect(presetOne.getByTestId('kotc-whole-court-1')).toBeVisible();
  646 |  await expect(presetTwo.getByTestId('kotc-whole-court-4')).toBeVisible();
  647 |  await expect(presetOne.getByText('Move court').first()).toBeVisible();
  648 |  await expect(presetOne.getByRole('button',{name:'Lock pair'}).first()).toBeVisible();
  649 |  await expect(presetOne.getByTestId('kotc-bench')).toContainText('Player 17');
  650 |  await presetOne.getByRole('button',{name:'Lock pair'}).first().click();
  651 |  await expect(presetOne.getByText('LOCKED PAIR').first()).toBeVisible();
  652 |  await presetOne.getByTestId('kotc-bench').getByRole('button',{name:'Player 17'}).click();
  653 |  await presetOne.getByTestId('kotc-whole-court-1').getByRole('button',{name:'Player 09'}).click();
  654 |  await expect(presetOne.getByTestId('kotc-whole-court-1')).toContainText('Player 17');
  655 |  await page.getByLabel('Preset 1 minutes').fill('10');
  656 |  await page.getByLabel('Preset 2 minutes').fill('12');
  657 |  await page.getByTestId('kotc-save-preset-finish').click();
  658 |  await expect.poll(()=>model.calls.some(c=>c.name==='saveKotcPresetFinish')).toBe(true);
  659 |  expect(JSON.parse(model.session.preset_finish_json).presets.map(p=>p.minutes)).toEqual([10,12]);
  660 |  await page.getByTestId('kotc-start-round').click();
  661 |  await expect(page.getByText('Round 1 — LIVE')).toBeVisible();
  662 |  await scoreCurrentRound(page);
  663 |  await expect(page.getByTestId('kotc-activate-preset-finish')).toBeVisible();
  664 |  const before=model.matches.filter(m=>m.round_number===1).map(m=>({id:m.id,a:m.team_a_score,b:m.team_b_score}));
  665 |  await page.getByTestId('kotc-activate-preset-finish').getByRole('button',{name:'Activate Preset 1'}).click();
  666 |  await expect(page.getByTestId('kotc-start-round')).toContainText('START ROUND 2',{timeout:5000});
  667 |  expect(model.rounds.find(r=>r.round_number===2).preset_finish_index).toBe(1);
  668 |  expect(model.session.play_minutes).toBe(10);
  669 |  expect(model.matches.filter(m=>m.round_number===1).map(m=>({id:m.id,a:m.team_a_score,b:m.team_b_score}))).toEqual(before);
  670 |  await expect(page.getByTestId('kotc-preset-finish-editor')).toBeVisible();
  671 |  await page.getByTestId('kotc-start-round').click();
  672 |  await expect(page.getByText('Round 2 — LIVE')).toBeVisible();
  673 |  await scoreCurrentRound(page);
  674 |  await expect(page.getByTestId('kotc-activate-preset-finish')).toContainText('Preset 2');
  675 |  await page.getByTestId('kotc-activate-preset-finish').getByRole('button',{name:'Activate Preset 2'}).click();
  676 |  await expect(page.getByTestId('kotc-start-round')).toContainText('START ROUND 3',{timeout:5000});
  677 |  expect(model.rounds.find(r=>r.round_number===3).preset_finish_index).toBe(2);
  678 |  expect(model.session.play_minutes).toBe(12);
  679 |  expect(model.matches.filter(m=>m.round_number===1).map(m=>({id:m.id,a:m.team_a_score,b:m.team_b_score}))).toEqual(before);
  680 | 
  681 | });
  682 | 
  683 | 
  684 |  test('Mixed format: 17 players prepare timed presets before First to 11 and preserve results', async ({page})=>{
  685 |  const model=createModel();await installMockBackend(page,model);page.on('dialog',d=>d.accept());
  686 |  await page.goto('/e2e/kotcHarness.html');
  687 |  await page.getByRole('combobox').first().click();
  688 |  await page.getByRole('option',{name:/First court to 11/}).click();
  689 |  await page.getByRole('button',{name:'Player 17',exact:true}).click();
  690 |  await page.getByTestId('kotc-create-session').click();
  691 |  await expect(page.getByTestId('kotc-round-editor')).toBeVisible();
  692 |  expect(model.session.scoring_mode).toBe('first_court_to_target');
> 693 |  await expect(page.getByTestId('kotc-preset-finish-editor')).toBeVisible();
      |                                                              ^ Error: expect(locator).toBeVisible() failed
  694 |  await page.getByTestId('kotc-preset-finish-editor').getByRole('button',{name:'Configure'}).click();
  695 |  await expect(page.getByLabel('Preset 1 minutes')).toHaveValue('15');
  696 |  await expect(page.getByLabel('Preset 2 minutes')).toHaveValue('15');
  697 |  await page.getByTestId('kotc-save-preset-finish').click();
  698 |  await expect.poll(()=>model.calls.some(c=>c.name==='saveKotcPresetFinish')).toBe(true);
  699 |  expect(model.session.scoring_mode).toBe('first_court_to_target');
  700 |  await page.getByTestId('kotc-start-round').click();
  701 |  await expect(page.getByText('Round 1 — LIVE')).toBeVisible();
  702 |  for(let c=1;c<=4;c++){
  703 |  await page.getByTestId(`kotc-score-${c}-a`).fill(c===1?'11':'8');
  704 |  await page.getByTestId(`kotc-score-${c}-b`).fill('6');
  705 |  await page.getByTestId(`kotc-complete-${c}`).click();
  706 |  await expect(page.getByTestId(`kotc-score-card-${c}`)).toContainText('Saved');
  707 |  }
  708 |  await page.getByRole('button',{name:'End Round — First Court Reached 11'}).click();
  709 |  await expect(page.getByText(/Whistle called · Collect scores/)).toBeVisible();
  710 |  const before=model.matches.filter(m=>m.round_number===1).map(m=>[m.id,m.team_a_score,m.team_b_score]);
  711 |  for(let i=1;i<=2;i++){
  712 |  await page.getByTestId('kotc-activate-preset-finish').getByRole('button',{name:`Activate Preset ${i}`}).click();
  713 |  await expect(page.getByTestId('kotc-start-round')).toContainText(`START ROUND ${i+1}`);
  714 |  expect(model.session.scoring_mode).toBe('timed');
  715 |  expect(model.session.play_minutes).toBe(15);
  716 |  await page.getByTestId('kotc-start-round').click();
  717 |  await expect(page.getByText(`Round ${i+1} — LIVE`)).toBeVisible();
  718 |  await expect(page.getByTestId('kotc-timer-start')).toBeVisible();
  719 |  await scoreCurrentRound(page);
  720 |  expect(model.matches.filter(m=>m.round_number===1).map(m=>[m.id,m.team_a_score,m.team_b_score])).toEqual(before);
  721 |  }
  722 |  });
  723 | 
```