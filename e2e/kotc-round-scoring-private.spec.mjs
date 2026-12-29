import {test,expect} from '@playwright/test';
process.env.KOTC_BROWSER_HARNESS='1';
const m=await import('../docs/kotc-round-scoring-20261229/test-round-rehearsal.mjs');
const local='http://127.0.0.1:5173';
const capture=[];
async function install(page,role){
 await page.route('**/*',async route=>{
  const req=route.request(),u=new URL(req.url());
  if(u.pathname.includes('/api/apps/')){
   const name=u.pathname.split('/functions/')[1]?.split('/')[0];
   let body={};try{body=req.postDataJSON()||{}}catch{}
   if(m.api[name]){if(name==='kotcResultsShare'||name==='kotcPlayerScore'){body.token='share';if(body.shareToken)body.shareToken='share';}
    const res=await m.api[name](new Request('https://isolated.invalid/'+name,{method:'POST',headers:{'content-type':'application/json','x-role':role},body:JSON.stringify(body)}));
    const j=await res.json();capture.push({role,name,body,status:res.status});return route.fulfill({status:res.status,json:j});}
   if(u.pathname.endsWith('/me'))return route.fulfill({json:m.ids[role]});
   return route.fulfill({json:[]});
  }
  if(u.origin===local||u.protocol==='data:')return route.continue();
  return route.abort();
 });
 page.on('dialog',d=>d.accept());
}
test('three independent role browsers, 90 minutes, alternating modes and actual score handlers',async({browser})=>{
 test.setTimeout(90000);await m.seed(4,1);console.log('seeded');
 const context=await browser.newContext({viewport:{width:1366,height:900}});
 const mobile=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const adminContext=await browser.newContext({viewport:{width:1366,height:900}});
 const host=await context.newPage(),player=await mobile.newPage(),admin=await adminContext.newPage();console.log('three pages created'); for(const page of [host,player,admin]){page.setDefaultTimeout(5000);page.on('pageerror',e=>console.log('PAGE ERROR',e.message));}
 await Promise.all([install(host,'host'),install(player,'player'),install(admin,'admin')]);
 await Promise.all([host.goto('/e2e/kotcHarness.html',{waitUntil:'domcontentloaded',timeout:12000}),player.goto('/e2e/kotcLiveHarness.html',{waitUntil:'domcontentloaded',timeout:12000}),admin.goto('/e2e/kotcHarness.html',{waitUntil:'domcontentloaded',timeout:12000})]);console.log('three pages loaded');
 for(let i=1;i<=9;i++){
   console.log('browser round',i);const timed=i%2===1,mode=timed?'timed':'first_court_to_target';
   const toggle=host.getByTestId('kotc-prestart-scoring-mode');
   await expect(toggle).toBeVisible({timeout:8000});
   await toggle.getByRole('button',{name:timed?'Timed':'First to 11 · All Stop',exact:true}).click();
   if(i%3===0){const save=host.getByTestId('kotc-save-scoring-mode');if(await save.isEnabled())await save.click();await expect(save).toContainText('saved');await host.reload();}
   await expect(host.getByTestId('kotc-start-round')).toContainText('START ROUND '+i);
   await host.getByTestId('kotc-start-round').click();
   await expect(host.getByTestId('kotc-scores-courts')).toBeVisible({timeout:8000});
   await expect(host.getByTestId('kotc-prestart-scoring-mode')).toHaveCount(0);
   if(timed)await expect(host.getByTestId('kotc-timer-value')).toBeVisible();else await expect(host.getByText('First Court to 11 — All Courts Stop')).toBeVisible();
   expect(m.rr().scoring_profile_json).toContain(mode);
   await Promise.all([player.reload(),admin.reload()]);
   await expect(player.getByTestId('kotc-current-scoring-label')).toHaveText(timed?'Timed':'First to 11 · All Stop');
   await expect(admin.getByTestId('kotc-scores-courts')).toBeVisible();await expect(admin.getByTestId('kotc-prestart-scoring-mode')).toHaveCount(0);
   if(i===2){await host.screenshot({path:'/tmp/kotc-qa-host.png',fullPage:true});await player.screenshot({path:'/tmp/kotc-qa-player.png',fullPage:true});await admin.screenshot({path:'/tmp/kotc-qa-admin.png',fullPage:true});}
   // score alternate rounds via player link and host, not a bypassed model write.
   if(i%2===0){
    await player.getByRole('button',{name:/^Scores$/}).click();
    const card=player.getByTestId('kotc-open-player-scoring');
    await card.getByRole('button',{name:/Enter Court 1 Score/i}).click();
    await card.locator('input').nth(0).fill('11');await card.locator('input').nth(1).fill('8');
    await card.getByRole('button',{name:/Save/i}).click();
    await expect.poll(()=>m.ms()[0].status).toBe('completed');
    await host.getByTestId('kotc-refresh-player-scores').click();
   }else{
    await host.getByTestId('kotc-score-1-a').fill('13');await host.getByTestId('kotc-score-1-b').fill('8');
    await host.getByTestId('kotc-complete-1').click();
   }
   await expect(host.getByTestId('kotc-score-card-1')).toContainText('Saved',{timeout:8000});
   await admin.reload();await expect(admin.getByTestId('kotc-score-card-1')).toContainText('Saved');
   m.advanceClock();
   if(i<9){await host.getByTestId('kotc-prepare-next-round').click();await expect(host.getByTestId('kotc-start-round')).toContainText('START ROUND '+(i+1),{timeout:8000});}
 }
 await host.getByTestId('kotc-finish-after-scores').click();
 await expect.poll(()=>m.s().status).toBe('completed');
 await player.reload();await expect(player.getByTestId('public-kotc-podium')).toBeVisible({timeout:8000});
 expect(m.all('KotcMatch').filter(x=>x.status==='completed')).toHaveLength(9);
 expect(capture.filter(r=>r.name==='startKotcRound'&&r.status===200)).toHaveLength(9);
 console.log('Private role-browser rehearsal',capture.length,'actual handler requests');
 await Promise.all([context.close(),mobile.close(),adminContext.close()]);
});
test('host resumes exact interrupted court save after reload; admin and player cannot see partial draw',async({browser})=>{
 test.setTimeout(45000);await m.seed(4,1);
 const slots=m.all('KotcRoundSlot'),draft={[slots[0].id]:slots[2].participant_id,[slots[2].id]:slots[0].participant_id};
 m.injectFault('KotcMatch',(_,patch)=>!!patch.team_a_participant_ids);
 await m.call('startKotcRound','host',{roundId:m.rr().id,commandId:'browser-recovery-start',expectedProposalRevision:1,slotParticipantIds:draft,scoringMode:'first_court_to_target'},409);
 expect(m.rr().setup_write_id).toBeTruthy();
 const hc=await browser.newContext({viewport:{width:1366,height:900}}),ac=await browser.newContext({viewport:{width:1200,height:800}}),pc=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const host=await hc.newPage(),admin=await ac.newPage(),player=await pc.newPage();
 await Promise.all([install(host,'host'),install(admin,'admin'),install(player,'player')]);
 await Promise.all([host.goto('/e2e/kotcHarness.html'),admin.goto('/e2e/kotcHarness.html'),player.goto('/e2e/kotcLiveHarness.html')]);
 await expect(host.getByText('Round setup save needs confirmation')).toBeVisible({timeout:8000});await expect(host.getByTestId('kotc-start-round')).toHaveCount(0);
 await expect(admin.getByText('Round setup save needs confirmation')).toBeVisible();await expect(admin.getByRole('button',{name:'Resume exact saved setup'})).toHaveCount(0);
 await expect(player.getByText('Host is saving court assignments')).toBeVisible();
 await host.getByRole('button',{name:'Resume exact saved setup'}).click();
 await expect(host.getByTestId('kotc-scores-courts')).toBeVisible({timeout:8000});
 expect(m.rr().setup_write_id).toBeNull();expect(m.rr().scoring_start_command_id).toBe('browser-recovery-start');
 expect(m.ms()[0].team_a_participant_ids).toEqual(['p3','p2']);
 await Promise.all([admin.reload(),player.reload()]);await expect(admin.getByTestId('kotc-scores-courts')).toBeVisible();await expect(player.getByTestId('kotc-current-scoring-label')).toHaveText('First to 11 · All Stop');
 await Promise.all([hc.close(),ac.close(),pc.close()]);
});
test('failed legacy substitution recovered on real host screen, then first-to-11 start',async({browser})=>{
 test.setTimeout(45000);await m.seed(5,1);
 const ss=m.all('KotcRoundSlot'),outgoing=ss[0].participant_id,incoming=m.all('KotcSessionParticipant').find(p=>!ss.some(s=>s.participant_id===p.id)).id;
 m.injectFault('KotcRoundSlot',(_,patch)=>!!patch.participant_id);
 await m.call('kotcCommand','host',{roundId:m.rr().id,commandId:'browser-legacy-replace',commandType:'replace_proposed_player',expectedProposalRevision:1,expectedSessionRevision:m.s().revision,outgoingParticipantId:outgoing,incomingParticipantId:incoming},500);
 expect(JSON.parse(m.rr().setup_write_json).failed).toBe(true);
 const hc=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true}),pc=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const host=await hc.newPage(),player=await pc.newPage();await Promise.all([install(host,'host'),install(player,'player')]);await Promise.all([host.goto('/e2e/kotcHarness.html'),player.goto('/e2e/kotcLiveHarness.html')]);
 await expect(host.getByRole('button',{name:'Recover interrupted setup'})).toBeVisible({timeout:8000});await expect(player.getByText('Host is saving court assignments')).toBeVisible();await host.getByRole('button',{name:'Recover interrupted setup'}).click();
 await expect(host.getByTestId('kotc-start-round')).toBeVisible({timeout:8000});expect(m.rr().setup_write_id).toBeNull();expect(m.ms()[0].team_a_participant_ids).toContain(outgoing);
 await host.getByTestId('kotc-prestart-scoring-mode').getByRole('button',{name:'First to 11 · All Stop',exact:true}).click();await host.getByTestId('kotc-start-round').click();await expect(host.getByTestId('kotc-scores-courts')).toBeVisible({timeout:8000});
 await player.reload();await expect(player.getByTestId('kotc-current-scoring-label')).toHaveText('First to 11 · All Stop');await Promise.all([hc.close(),pc.close()]);
});
