# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: kotc-host-two-scorers-sync.spec.mjs >> host + two scorer devices: first claim wins, mixed parallel scoring, manual host refresh only
- Location: e2e/kotc-host-two-scorers-sync.spec.mjs:110:1

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 1
Received: 2
```

# Page snapshot

```yaml
- main [ref=e3]:
  - generic [ref=e4]:
    - generic [ref=e5]:
      - generic [ref=e6]:
        - paragraph [ref=e7]: Round 1 — LIVE
        - paragraph [ref=e8]: 4 courts · 2 bench · 3/4 scores saved
      - generic [ref=e9]:
        - button "Roster" [ref=e10] [cursor=pointer]
        - button "Leaderboard" [ref=e11] [cursor=pointer]
        - button "Links" [ref=e12] [cursor=pointer]
        - button "Menu" [ref=e13] [cursor=pointer]
    - generic [ref=e14]:
      - paragraph [ref=e15]: What happens next
      - paragraph [ref=e16]: Round 1 live · 3/4 scores saved
      - paragraph [ref=e17]: "Next: collect Court 4 result. You can correct any saved score before advancing."
    - generic [ref=e18]:
      - generic [ref=e19]:
        - generic [ref=e20]:
          - paragraph [ref=e21]: Preset Finish · Optional
          - paragraph [ref=e22]: The same court editor as normal rounds. Save one or two timed layouts; normal King of the Court continues until activated.
        - button "Configure" [ref=e23] [cursor=pointer]
      - generic [ref=e25]:
        - generic [ref=e26]:
          - paragraph [ref=e27]: Player preferences · Optional
          - paragraph [ref=e28]: Never blocks play. Suggestions are editable and are not automatically activated.
        - button "Review" [ref=e29] [cursor=pointer]
    - generic [ref=e30]:
      - button "Change players / bench · Live round" [ref=e31] [cursor=pointer]
      - paragraph [ref=e32]: No need to restart or return to setup. Scored courts remain protected.
    - generic [ref=e33]:
      - generic [ref=e34]:
        - generic [ref=e35]:
          - paragraph [ref=e36]: Play Time
          - paragraph [ref=e37]: 8 min round timer
        - generic [ref=e38]:
          - button "Test speaker and spoken announcement" [ref=e39] [cursor=pointer]
          - button "Float and move timer" [ref=e40] [cursor=pointer]
          - button "Full screen timer" [ref=e41] [cursor=pointer]
      - generic [ref=e42]: 06:45
      - paragraph [ref=e46]: Cue and announcements play at full RallyHub volume using this device’s default voice. Set the actual hall loudness with the device media-volume buttons before play.
      - generic [ref=e47]:
        - button "Pause Timer" [ref=e48] [cursor=pointer]
        - button "Reset" [ref=e49] [cursor=pointer]
      - paragraph [ref=e50]: Tap the speaker once before play to enable sound. The timer itself starts automatically when the sporting round starts.
    - paragraph [ref=e51]: Need to finish early? Pause the timer and enter the final scores now — you do not need to wait for 00:00.
    - generic [ref=e52]: Undo Start unavailable. A score has already been entered or saved for this round. Correct the score if needed, or continue the round; RallyHub will not silently rewind scored play.
    - generic [ref=e53]:
      - paragraph [ref=e54]: Bench This Round
      - paragraph [ref=e55]: Player 17 · Player 18
    - generic [ref=e56]: 3 of 4 saved — Waiting for Court 4
    - generic [ref=e58]:
      - generic [ref=e59]:
        - paragraph [ref=e60]: Player Scores
        - paragraph [ref=e61]: 3/4 saved
        - paragraph [ref=e62]: When the courts give the thumbs-up, refresh once to pull in their latest scores.
      - button "Refresh Player Scores" [ref=e64] [cursor=pointer]
    - generic [ref=e65]:
      - generic [ref=e66]:
        - generic [ref=e67]:
          - generic [ref=e68]: Court 1
          - generic [ref=e72]: SAVED
        - generic [ref=e73]:
          - generic [ref=e74]:
            - paragraph [ref=e75]: Team A
            - paragraph [ref=e76]: Player 01 & Player 02
            - paragraph [ref=e83]: WINNERS
          - textbox [disabled] [ref=e84]: "11"
        - generic [ref=e85]:
          - generic [ref=e86]:
            - paragraph [ref=e87]: Team B
            - paragraph [ref=e88]: Player 03 & Player 04
          - textbox [disabled] [ref=e89]: "1"
        - generic [ref=e90]: ✓ Saved 11–1 · Player 01 & Player 02 win 11–1
        - button "Edit result" [ref=e91] [cursor=pointer]
      - generic [ref=e92]:
        - generic [ref=e93]:
          - generic [ref=e94]: Court 2
          - generic [ref=e96]: SAVED
        - generic [ref=e97]:
          - generic [ref=e98]:
            - paragraph [ref=e99]: Team A
            - paragraph [ref=e100]: Player 05 & Player 06
          - textbox [disabled] [ref=e101]: "7"
        - generic [ref=e102]:
          - generic [ref=e103]:
            - paragraph [ref=e104]: Team B
            - paragraph [ref=e105]: Player 07 & Player 08
            - paragraph [ref=e112]: WINNERS
          - textbox [disabled] [ref=e113]: "8"
        - generic [ref=e114]: ✓ Saved 7–8 · Player 07 & Player 08 win 8–7
        - button "Edit result" [ref=e115] [cursor=pointer]
      - generic [ref=e116]:
        - generic [ref=e117]:
          - generic [ref=e118]: Court 3
          - generic [ref=e120]: SAVED
        - generic [ref=e121]:
          - generic [ref=e122]:
            - paragraph [ref=e123]: Team A
            - paragraph [ref=e124]: Player 09 & Player 10
            - paragraph [ref=e131]: WINNERS
          - textbox [disabled] [ref=e132]: "6"
        - generic [ref=e133]:
          - generic [ref=e134]:
            - paragraph [ref=e135]: Team B
            - paragraph [ref=e136]: Player 11 & Player 12
          - textbox [disabled] [ref=e137]: "4"
        - generic [ref=e138]: ✓ Saved 6–4 · Player 09 & Player 10 win 6–4
        - button "Edit result" [ref=e139] [cursor=pointer]
      - generic [ref=e140]:
        - generic [ref=e141]:
          - generic [ref=e142]: Court 4
          - generic [ref=e144]: LIVE
        - generic [ref=e145]:
          - generic [ref=e146]:
            - paragraph [ref=e147]: Team A
            - paragraph [ref=e148]: Player 13 & Player 14
          - textbox [ref=e149]
        - generic [ref=e150]:
          - generic [ref=e151]:
            - paragraph [ref=e152]: Team B
            - paragraph [ref=e153]: Player 15 & Player 16
          - textbox [ref=e154]
        - generic [ref=e155]: Start typing in either score box to claim this court as host.
    - generic [ref=e156]:
      - generic [ref=e157]:
        - paragraph [ref=e158]: Round 1 · 3/4 scores showing on this device
        - paragraph [ref=e159]: If players used the court scoring link, press the button below. RallyHub will check the latest saved court scores before advancing.
      - button "Check Scores & Prepare Next Round" [ref=e161] [cursor=pointer]
    - generic [ref=e163]:
      - generic [ref=e164]:
        - paragraph [ref=e165]: Player Device Verification
        - paragraph [ref=e166]: Only check pending device requests when needed. Reduces background database traffic.
      - button "Check requests" [ref=e167] [cursor=pointer]
  - generic [ref=e168]:
    - button "Scroll up" [ref=e169] [cursor=pointer]
    - button "Scroll down" [disabled]
```

# Test source

```ts
  64  |         m.team_a_score=Number(body.teamAScore);m.team_b_score=Number(body.teamBScore);m.winner_side=m.team_a_score>m.team_b_score?'A':'B';m.status='completed';m.revision+=1;if(!correcting)m.completed_at=new Date().toISOString();m.scoring_lock_owner=null;m.scoring_lock_expires_at=null;m.scorer_correction_owner_client_id=clientId;
  65  |         return {success:true,message:correcting?'Updated score saved':'Score saved',match:{...m,can_correct:correctionOpen(m,clientId),correction_seconds_remaining:correctionOpen(m,clientId)?Math.max(0,Math.ceil((Date.parse(m.completed_at)+90000-Date.now())/1000)):0,lock_status:'free'}};
  66  |       }
  67  |     }
  68  |     if(name==='kotcCommand'&&body.commandType==='host_claim_score'){
  69  |       const m=model.matches.find(x=>x.id===body.matchId);if(!m)return {status:404,body:{error:'Match not found'}};
  70  |       const correction=body.forCorrection===true;
  71  |       if(m.status==='completed'&&!correction)return {status:409,body:{error:`Court ${m.ladder_court_rank} has already been saved. Refresh player scores to load the result before making any correction.`,saved:true,refresh_required:true}};
  72  |       if(m.status!=='completed'&&correction)return {status:409,body:{error:`Court ${m.ladder_court_rank} has not been saved yet.`}};
  73  |       if(active(m)&&m.scoring_lock_owner!=='host:host-e2e')return {status:423,body:{error:correction?`Court ${m.ladder_court_rank} is already being corrected on another device.`:`Court ${m.ladder_court_rank} is already being entered by a player. Wait for them to save or cancel, then refresh player scores.`,locked:true}};
  74  |       await new Promise(r=>setTimeout(r,10));m.scoring_lock_owner='host:host-e2e';m.scoring_lock_expires_at=new Date(Date.now()+90000).toISOString();await new Promise(r=>setTimeout(r,35));
  75  |       if(m.scoring_lock_owner!=='host:host-e2e'||!active(m))return {status:423,body:{error:`Court ${m.ladder_court_rank} was claimed by another scorer.`,locked:true}};
  76  |       return {success:true,hostAuthority:true,expires_at:m.scoring_lock_expires_at};
  77  |     }
  78  |     if(name==='kotcCommand'&&body.commandType==='host_release_score'){
  79  |       const m=model.matches.find(x=>x.id===body.matchId);if(m?.scoring_lock_owner==='host:host-e2e'){m.scoring_lock_owner=null;m.scoring_lock_expires_at=null;}return {success:true,released:true};
  80  |     }
  81  |     if(name==='kotcCommand'&&body.commandType==='correct_match'){
  82  |       const m=model.matches.find(x=>x.id===body.matchId);if(!m)return {status:404,body:{error:'Match not found'}};
  83  |       if(!active(m)||m.scoring_lock_owner!=='host:host-e2e')return {status:423,body:{error:'This saved score is being corrected elsewhere or your correction lock expired. Refresh before trying again.',locked:true}};
  84  |       if(Number(body.expectedMatchRevision)!==m.revision)return {status:409,body:{error:'Match changed since you opened it.'}};
  85  |       m.team_a_score=Number(body.teamAScore);m.team_b_score=Number(body.teamBScore);m.winner_side=m.team_a_score>m.team_b_score?'A':'B';m.revision+=1;m.scoring_lock_owner=null;m.scoring_lock_expires_at=null;m.scorer_correction_owner_client_id=null;return {success:true,match:{...m},correction:true};
  86  |     }
  87  |     if(name==='saveKotcScore'){
  88  |       const m=model.matches.find(x=>x.id===body.matchId);if(!m)return {status:404,body:{error:'Match not found'}};
  89  |       if(active(m)&&m.scoring_lock_owner!=='host:host-e2e')return {status:423,body:{error:`Court ${m.ladder_court_rank} is already being entered by a player.`}};
  90  |       if(Number(body.expectedMatchRevision)!==m.revision)return {status:409,body:{error:'Match changed since you opened it.'}};
  91  |       m.team_a_score=Number(body.teamAScore);m.team_b_score=Number(body.teamBScore);m.winner_side=m.team_a_score>m.team_b_score?'A':'B';m.status='completed';m.revision+=1;m.completed_at=new Date().toISOString();m.scoring_lock_owner=null;m.scoring_lock_expires_at=null;m.scorer_correction_owner_client_id=null;return {success:true,match:{...m}};
  92  |     }
  93  |     return {success:true};
  94  |   };
  95  |   return model;
  96  | }
  97  | 
  98  | async function install(context,model,source){
  99  |   await context.route('**/api/apps/**',async route=>{
  100 |     const req=route.request(),url=new URL(req.url()),marker=`/api/apps/${APP_ID}/functions/`;
  101 |     if(!url.pathname.includes(marker))return json(route,[]);
  102 |     const name=decodeURIComponent(url.pathname.split(marker)[1]?.split('/')[0]||'');let body={};try{body=req.postDataJSON()||{};}catch{}
  103 |     const out=await model.handle(source,name,body);if(out?.status)return json(route,out.body,out.status);return json(route,out);
  104 |   });
  105 | }
  106 | 
  107 | async function openScorer(context){const page=await context.newPage();await page.goto('/e2e/kotcScorerHarness.html');await expect(page.getByText('Collaborative Score E2E')).toBeVisible();return page;}
  108 | async function fillCourt(page,court,a,b){const card=page.getByTestId(`scorer-court-${court}`);await card.locator('input').nth(0).fill(String(a));await card.locator('input').nth(1).fill(String(b));return card;}
  109 | 
  110 | test('host + two scorer devices: first claim wins, mixed parallel scoring, manual host refresh only',async({browser})=>{
  111 |   test.setTimeout(60000);
  112 |   const model=createModel();
  113 |   const hostCtx=await browser.newContext({viewport:{width:1280,height:900}}),aCtx=await browser.newContext({viewport:{width:390,height:844}}),bCtx=await browser.newContext({viewport:{width:390,height:844}});
  114 |   await install(hostCtx,model,'host');await install(aCtx,model,'scorer-a');await install(bCtx,model,'scorer-b');
  115 |   const host=await hostCtx.newPage();await host.goto('/e2e/kotcHarness.html');await expect(host.getByText('Round 1 — LIVE')).toBeVisible();
  116 |   await expect(host.getByTestId('kotc-refresh-player-scores')).toBeVisible();
  117 | 
  118 |   // No background host score polling: wait longer than the old polling interval.
  119 |   const before=model.calls.filter(c=>c.source==='host'&&c.name==='getKotcV2State'&&c.body.liveScoresOnly).length;
  120 |   await host.waitForTimeout(4500);
  121 |   expect(model.calls.filter(c=>c.source==='host'&&c.name==='getKotcV2State'&&c.body.liveScoresOnly).length).toBe(before);
  122 | 
  123 |   const [a,b]=await Promise.all([openScorer(aCtx),openScorer(bCtx)]);
  124 |   const scorerStateBefore=model.calls.filter(c=>c.name==='kotcScorer'&&c.body.action==='state').length;
  125 |   await a.waitForTimeout(5500);
  126 |   expect(model.calls.filter(c=>c.name==='kotcScorer'&&c.body.action==='state').length).toBe(scorerStateBefore);
  127 |   await a.getByTestId('scorer-court-1').locator('input').nth(0).fill('1');
  128 |   await b.getByTestId('scorer-court-2').locator('input').nth(0).fill('7');
  129 |   await expect(a.getByTestId('scorer-court-1')).toContainText('locked to you');
  130 |   await expect(b.getByTestId('scorer-court-2')).toContainText('locked to you');
  131 | 
  132 |   // Host learns ownership only when deliberately refreshing; claimed player courts become unavailable to host.
  133 |   await host.getByTestId('kotc-refresh-player-scores').click();
  134 |   await expect(host.getByTestId('kotc-score-card-1')).toContainText('Player entering this court');
  135 |   await expect(host.getByTestId('kotc-score-1-a')).toBeDisabled();
  136 |   await expect(host.getByTestId('kotc-score-card-2')).toContainText('Player entering this court');
  137 |   await expect(host.getByTestId('kotc-score-2-a')).toBeDisabled();
  138 | 
  139 |   // Host claims a different free court on the first actual digit. The scorer page does not poll;
  140 |   // one explicit scorer refresh reveals the host lock.
  141 |   await host.getByTestId('kotc-score-3-a').fill('6');
  142 |   await expect(host.getByTestId('kotc-score-card-3')).toContainText('HOST ENTERING');
  143 |   await a.getByTestId('scorer-refresh').click();
  144 |   await expect(a.getByTestId('scorer-court-3')).toContainText(/host or another scorer|LOCKED/);
  145 | 
  146 |   // All three can score in parallel on separate courts.
  147 |   const cardA=await fillCourt(a,1,11,1),cardB=await fillCourt(b,2,7,8);
  148 |   await host.getByTestId('kotc-score-3-b').fill('4');
  149 |   await Promise.all([
  150 |     cardA.getByRole('button',{name:'Save Result'}).click(),
  151 |     cardB.getByRole('button',{name:'Save Result'}).click(),
  152 |     host.getByTestId('kotc-complete-3').click(),
  153 |   ]);
  154 |   await expect(cardA).toContainText('Score saved: 11–1');await expect(cardB).toContainText('Score saved: 7–8');await expect(host.getByTestId('kotc-score-card-3')).toContainText('Saved 6–4');
  155 | 
  156 |   // Player saves do not magically appear on host: host has only its local Court 3 result until a deliberate action.
  157 |   await expect(host.getByTestId('kotc-next-action')).toContainText('1/4 scores saved');
  158 |   await expect(host.getByTestId('kotc-player-score-toolbar')).toBeVisible();
  159 |   await expect(host.getByTestId('kotc-player-score-toolbar')).toContainText('1/4 saved');
  160 |   const toolbarBeforeCourtOne=await host.evaluate(()=>{const toolbar=document.querySelector('[data-testid="kotc-player-score-toolbar"]'),court=document.querySelector('[data-testid="kotc-score-card-1"]');if(!toolbar||!court)return false;return !!(toolbar.compareDocumentPosition(court)&Node.DOCUMENT_POSITION_FOLLOWING);});
  161 |   expect(toolbarBeforeCourtOne,'Player Scores refresh toolbar should sit immediately before the court score grid').toBe(true);
  162 |   const refreshReadsBefore=model.calls.filter(c=>c.source==='host'&&c.name==='getKotcV2State'&&c.body.liveScoresOnly).length;
  163 |   await host.waitForTimeout(1500);
> 164 |   expect(model.calls.filter(c=>c.source==='host'&&c.name==='getKotcV2State'&&c.body.liveScoresOnly).length).toBe(refreshReadsBefore);
      |                                                                                                             ^ Error: expect(received).toBe(expected) // Object.is equality
  165 | 
  166 |   // Normal manual refresh pulls both player saves in and remains cheap.
  167 |   await host.getByTestId('kotc-refresh-player-scores').click();
  168 |   await expect(host.getByTestId('kotc-next-action')).toContainText('3/4 scores saved');
  169 |   await expect(host.getByTestId('kotc-score-card-1')).toContainText('Saved 11–1');
  170 |   await expect(host.getByTestId('kotc-score-card-2')).toContainText('Saved 7–8');
  171 | 
  172 |   // Host can take the remaining free court on first digit and finish the round locally.
  173 |   await host.getByTestId('kotc-score-4-a').fill('9');await host.getByTestId('kotc-score-4-b').fill('5');await host.getByTestId('kotc-complete-4').click();
  174 |   await expect(host.getByText('All scores saved for Round 1')).toBeVisible();
  175 | 
  176 |   await hostCtx.close();await aCtx.close();await bCtx.close();
  177 | });
  178 | 
  179 | test('stale host cannot type over a helper score that was already saved',async({browser})=>{
  180 |   const model=createModel();
  181 |   const hostCtx=await browser.newContext({viewport:{width:1280,height:900}}),scorerCtx=await browser.newContext({viewport:{width:390,height:844}});
  182 |   await install(hostCtx,model,'host');await install(scorerCtx,model,'scorer-a');
  183 |   const host=await hostCtx.newPage();await host.goto('/e2e/kotcHarness.html');await expect(host.getByText('Round 1 — LIVE')).toBeVisible();
  184 |   const scorer=await openScorer(scorerCtx);
  185 | 
  186 |   // Host deliberately never refreshes after the helper starts. From the host's stale local view Court 1 still looks free.
  187 |   const helperCard=await fillCourt(scorer,1,11,2);await helperCard.getByRole('button',{name:'Save Result'}).click();
  188 |   await expect(helperCard).toContainText('Score saved: 11–2');
  189 |   await expect(host.getByTestId('kotc-score-1-a')).toHaveValue('');
  190 |   await expect(host.getByTestId('kotc-score-1-a')).toBeEnabled();
  191 | 
  192 |   // First attempted host digit hits the authoritative claim endpoint. Because the helper already saved,
  193 |   // the digit must never appear; the UI performs one lightweight refresh and renders 11–2 instead.
  194 |   await host.getByTestId('kotc-score-1-a').fill('5');
  195 |   await expect(host.getByTestId('kotc-score-card-1')).toContainText('Saved 11–2');
  196 |   await expect(host.getByTestId('kotc-score-1-a')).toHaveValue('11');
  197 |   expect(model.matches[0].team_a_score).toBe(11);expect(model.matches[0].team_b_score).toBe(2);expect(model.matches[0].revision).toBe(1);
  198 |   expect(model.calls.some(c=>c.source==='host'&&c.name==='kotcCommand'&&c.body.commandType==='host_claim_score')).toBe(true);
  199 | 
  200 |   await hostCtx.close();await scorerCtx.close();
  201 | });
  202 | 
  203 | test('same-millisecond host/helper first digits leave exactly one court owner',async({browser})=>{
  204 |   const model=createModel();
  205 |   const hostCtx=await browser.newContext({viewport:{width:1280,height:900}}),scorerCtx=await browser.newContext({viewport:{width:390,height:844}});
  206 |   await install(hostCtx,model,'host');await install(scorerCtx,model,'scorer-a');
  207 |   const host=await hostCtx.newPage();await host.goto('/e2e/kotcHarness.html');await expect(host.getByText('Round 1 — LIVE')).toBeVisible();
  208 |   const scorer=await openScorer(scorerCtx);
  209 |   const hostInput=host.getByTestId('kotc-score-1-a'),scorerInput=scorer.getByTestId('scorer-court-1').locator('input').nth(0);
  210 | 
  211 |   await Promise.allSettled([hostInput.fill('8'),scorerInput.fill('9')]);
  212 |   await host.waitForTimeout(250);
  213 |   const scorerClaim=model.calls.find(c=>c.source==='scorer-a'&&c.name==='kotcScorer'&&c.body.action==='claim');
  214 |   const scorerClient=scorerClaim?.body.clientId;
  215 |   const owner=model.matches[0].scoring_lock_owner;
  216 |   expect(['host:host-e2e',scorerClient]).toContain(owner);
  217 |   expect(owner).toBeTruthy();
  218 | 
  219 |   if(owner==='host:host-e2e'){
  220 |     await expect(hostInput).toHaveValue('8');
  221 |     await expect(scorerInput).toHaveValue('');
  222 |     await host.getByTestId('kotc-score-card-1').getByRole('button',{name:'Cancel'}).click();
  223 |     await scorer.getByTestId('scorer-refresh').click();
  224 |     await scorerInput.fill('4');await expect(scorerInput).toHaveValue('4');
  225 |     await expect(scorer.getByTestId('scorer-court-1')).toContainText('locked to you');
  226 |   }else{
  227 |     await expect(scorerInput).toHaveValue('9');
  228 |     await expect(hostInput).toHaveValue('');
  229 |     await scorer.getByTestId('scorer-court-1').getByRole('button',{name:'Cancel'}).click();
  230 |     await host.getByTestId('kotc-refresh-player-scores').click();
  231 |     await hostInput.fill('4');await expect(hostInput).toHaveValue('4');
  232 |     await expect(host.getByTestId('kotc-score-card-1')).toContainText('HOST ENTERING');
  233 |   }
  234 |   expect(model.matches[0].scoring_lock_owner).toBeTruthy();
  235 |   await hostCtx.close();await scorerCtx.close();
  236 | });
  237 | 
  238 | test('host/helper simultaneous correction attempts use first-claim-wins correction lock',async({browser})=>{
  239 |   const model=createModel();
  240 |   const hostCtx=await browser.newContext({viewport:{width:1280,height:900}}),scorerCtx=await browser.newContext({viewport:{width:390,height:844}});
  241 |   await install(hostCtx,model,'host');await install(scorerCtx,model,'scorer-a');
  242 |   const host=await hostCtx.newPage();await host.goto('/e2e/kotcHarness.html');await expect(host.getByText('Round 1 — LIVE')).toBeVisible();
  243 |   const scorer=await openScorer(scorerCtx);
  244 | 
  245 |   const helperCard=await fillCourt(scorer,1,11,2);await helperCard.getByRole('button',{name:'Save Result'}).click();await expect(helperCard).toContainText('Score saved: 11–2');
  246 |   await host.getByTestId('kotc-refresh-player-scores').click();await expect(host.getByTestId('kotc-score-card-1')).toContainText('Saved 11–2');
  247 |   const hostEdit=host.getByTestId('kotc-score-card-1').getByRole('button',{name:'Edit result'}),helperEdit=helperCard.getByRole('button',{name:/Undo \/ Update Score/});
  248 |   await Promise.allSettled([hostEdit.click(),helperEdit.click()]);
  249 |   await host.waitForTimeout(250);
  250 | 
  251 |   const scorerClaim=[...model.calls].reverse().find(c=>c.source==='scorer-a'&&c.name==='kotcScorer'&&c.body.action==='claim');
  252 |   const scorerClient=scorerClaim?.body.clientId;const owner=model.matches[0].scoring_lock_owner;
  253 |   expect(['host:host-e2e',scorerClient]).toContain(owner);
  254 |   if(owner==='host:host-e2e'){
  255 |     await host.getByTestId('kotc-score-1-a').fill('12');await host.getByTestId('kotc-score-1-b').fill('3');
  256 |     await host.getByTestId('kotc-score-card-1').getByRole('button',{name:'Save Correction'}).click();
  257 |   }else{
  258 |     await helperCard.locator('input').nth(0).fill('12');await helperCard.locator('input').nth(1).fill('3');
  259 |     await helperCard.getByRole('button',{name:'Save Updated Score'}).click();
  260 |   }
  261 |   await expect.poll(()=>model.matches[0].revision).toBe(2);
  262 |   expect(model.matches[0].team_a_score).toBe(12);expect(model.matches[0].team_b_score).toBe(3);expect(model.matches[0].scoring_lock_owner).toBe(null);
  263 |   await hostCtx.close();await scorerCtx.close();
  264 | });
```