import {test,expect} from '@playwright/test';

async function openPeople(page){
 const secondary=page.getByTestId('secondary-host-tools');
 if(await secondary.count()&&!(await secondary.evaluate(el=>el.open)))await secondary.locator('summary').first().click();
 const people=page.getByText('People & Access',{exact:true});
 if(!(await people.evaluate(el=>el.parentElement.open)))await people.click();
}

for(const width of [390,1280])test('live host view prioritises courts and keeps essentials '+width,async({page})=>{
 await page.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
 await page.setViewportSize({width,height:820});
 await page.goto('/e2e/tournivalHostHarness.html?replacement=1&waiting-layout=1');
 await page.getByText('Testing & Administration',{exact:true}).click();
 await page.getByRole('button',{name:'Rehearse This Tournament'}).click();
 const hostTools=page.getByTestId('secondary-host-tools');
 const courtTools=page.getByTestId('secondary-court-tools');
 const rehearsalTools=page.getByTestId('rehearsal-tools');
 for(const control of [hostTools,courtTools,rehearsalTools]){
  await expect(control).toBeVisible();
  expect(await control.evaluate(el=>el.open)).toBe(false);
 }
 await expect(page.getByRole('button',{name:'Reset rehearsal',exact:true})).toBeHidden();
 await expect(page.getByRole('button',{name:'Health & Safety',exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'Pause allocations',exact:true})).toBeVisible();
 await expect(page.getByLabel('Open rehearsal player preview')).toBeVisible();
 const clock=page.getByLabel('Tournament Time Tracker',{exact:true});
 expect(await clock.evaluate(el=>el.open)).toBe(false);
 await clock.locator('summary').click();
 await expect(clock.getByText(/^Projected finish/)).toBeVisible();
 await clock.locator('summary').click();
 await courtTools.locator('summary').first().click();
 await expect(page.getByLabel('Recovery minutes')).toBeVisible();
 await courtTools.locator('summary').first().click();
 await page.getByRole('button',{name:'Manage live matches',exact:true}).click();
 const control=page.getByTestId('tournival-court-control');
 await expect(control).toBeFocused();
 const court=page.getByTestId('court-3');
 await expect(court.getByText('Waiting for eligible players')).toBeVisible();
 await expect(court.getByText(/Waiting for players on Court 1/)).toBeVisible();
 await expect(court.getByText(/Since last confirmed score:/)).toBeVisible();
 expect((await page.evaluate(()=>window.syntheticCalls)).some(action=>action==='rehearsal_save'||action==='update_tournival')).toBe(false);
 await openPeople(page);
 await expect(page.getByRole('button',{name:'Roster Management',exact:true})).toBeVisible();
});
for(const width of [390,1280])test('isolated shared replacement '+width,async({page})=>{
 await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 await page.setViewportSize({width,height:850});
 await page.goto('/e2e/tournivalHostHarness.html?replacement=1&all-rounds=1&replacement-az=1');
 await page.getByRole('button',{name:'Testing & Admin',exact:true}).click();await page.getByRole('button',{name:'Rehearse This Tournament'}).click();
 await page.getByRole('button',{name:'People & Access',exact:true}).click();
 await page.getByRole('button',{name:'Roster Management',exact:true}).click();
 const panel=page.locator('section').filter({has:page.getByRole('heading',{name:'Player Changes & Reserves'})});
 await expect(panel.getByRole('option',{name:'Replace a player',exact:true})).toHaveCount(1);
 await expect(panel.getByText(/takes this player’s place in all their unplayed matches/)).toBeVisible();
 const departing=panel.getByLabel('Player to replace');
 await expect(departing.locator('option').nth(1)).toHaveText('Áine Example');
 await expect(departing.locator('option').last()).toHaveText('Zoe Example');
 await departing.selectOption('p0');
 const search=panel.getByRole('searchbox',{name:'Search eligible club members'});
 const confirm=panel.getByRole('button',{name:'Confirm replacement'});
 await expect(confirm).toBeDisabled();
 await search.fill('Not a player');
 await expect(panel.getByText('No eligible club members match that name.')).toBeVisible();
 await search.fill('Brian');
 await expect(panel.getByRole('list',{name:'Matching club members'}).getByRole('button')).toHaveText(['Áine Brian','Brian Example','Brianna Sample']);
 await expect(panel.getByRole('button',{name:'Brian Example',exact:true})).toBeVisible();
 await expect(panel.getByRole('button',{name:'Brianna Sample',exact:true})).toBeVisible();
 await expect(panel.getByRole('button',{name:'Brian Already Playing',exact:true})).toHaveCount(0);
 await expect(confirm).toBeDisabled();
 await panel.getByRole('button',{name:'Brian Example',exact:true}).click();
 await expect(panel.getByText('Replacement: Brian Example')).toBeVisible();
 await search.fill('Brían Example');
 await expect(confirm).toBeDisabled();
 if(width===390)await panel.getByRole('button',{name:'Brian Example',exact:true}).click();
 else await search.press('Enter');
 await expect(confirm).toBeEnabled();
 expect(await page.evaluate(()=>window.syntheticCalls.includes('rehearsal_roster_replace'))).toBe(false);
 await confirm.click();
 await expect(panel.getByRole('status')).toHaveText('Roster change saved.');
 await expect(page.getByLabel('Open rehearsal player preview').locator('option[value=new]')).toHaveText('Brian Example');
 const saved=await page.evaluate(()=>JSON.parse(JSON.parse(sessionStorage.getItem('synthetic-roster-record')).payload_json));
 const original=await page.evaluate(()=>window.syntheticBeforeReplacement);
 const replaced=saved.state.matches.filter(m=>[...m.teamA,...m.teamB].includes('new'));
 expect(replaced.map(m=>m.round)).toEqual([1,2,3,4]);
 for(const old of original.matches){
   const next=saved.state.matches.find(m=>m.id===old.id);
   if(![...old.teamA,...old.teamB].includes('p0')){expect(next).toEqual(old);continue;}
   const swap=ids=>ids.map(id=>id==='p0'?'new':id);
   expect(next).toEqual({...old,teamA:swap(old.teamA),teamB:swap(old.teamB),revision:old.revision+1});
 }
 expect(saved.state.seedOrder).toEqual(original.seedOrder.map(id=>id==='p0'?'new':id));
 expect(saved.state.seedOrder).toHaveLength(20);
 expect(await page.evaluate(()=>window.syntheticCalls.filter(a=>a&&!['tournival_registrations','rehearsal_load','rehearsal_roster_candidates','rehearsal_roster_replace'].includes(a)))).toEqual([]);
 await page.reload();await page.getByRole('button',{name:'Testing & Admin',exact:true}).click();await page.getByRole('button',{name:'Rehearse This Tournament'}).click();
 await expect(page.getByLabel('Open rehearsal player preview').locator('option[value=new]')).toHaveText('Brian Example');
 await page.getByRole('button',{name:'Live Scoring',exact:true}).click();
 await expect(page.locator('article').filter({hasText:'Brian Example'}).first()).toBeVisible();
});
for(const width of [390,1280])test('whole match movement '+width,async({page})=>{
 await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 await page.setViewportSize({width,height:850});await page.goto('/e2e/tournivalHostHarness.html?replacement=1');
 await page.getByText('Testing & Administration',{exact:true}).click();await page.getByRole('button',{name:'Rehearse This Tournament'}).click();
 await page.getByRole('button',{name:'Live Scoring',exact:true}).click();
 const court=page.getByTestId('court-1');
 if(width===390){await page.getByRole('button',{name:'Select match R1 M2',exact:true}).click();await expect(page.getByTestId('court-2').getByRole('button',{name:/Move here/})).toHaveCount(0);await court.getByRole('button',{name:'Move here — Court 1'}).click();}
 else await page.getByTestId('upcoming-match').filter({hasText:'Match 2'}).dragTo(court);
 await expect(court).toContainText('Synthetic Player 4');
 const saved=await page.evaluate(()=>JSON.parse(JSON.parse(sessionStorage.getItem('synthetic-roster-record')).payload_json));
 expect(saved.state.matches.find(m=>m.id==='m1').status).toBe('waiting');expect(saved.state.matches.find(m=>m.id==='m3').actualMatchStartedAt).toBe(123);
});

async function enterAttendance(page){
 await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 await page.goto('/e2e/tournivalHostHarness.html?attendance=1');
 await page.getByText('Testing & Administration',{exact:true}).click();
 await page.getByRole('button',{name:'Rehearse This Tournament'}).click();
}
test('attendance cancellation and explicit override stay isolated',async({page})=>{
 await enterAttendance(page);
 const commence=page.getByRole('button',{name:'Commence rehearsal competition',exact:true});
 let message='';
 page.once('dialog',async d=>{message=d.message();await d.dismiss();});
 await commence.click();
 await expect(commence).toBeEnabled();
 expect(message).toContain('18/20 players checked in');
 expect(await page.evaluate(()=>window.syntheticCalls.filter(a=>a==='rehearsal_save'))).toHaveLength(0);
 page.once('dialog',d=>d.accept());
 await commence.click();
 await expect(page.getByText('Manage live matches',{exact:true})).toBeVisible();
 const saved=await page.evaluate(()=>JSON.parse(JSON.parse(sessionStorage.getItem('synthetic-roster-record')).payload_json));
 expect(saved.state.attendanceAtCommencement).toEqual({ready:18,total:20,missing:['p0','p1'],override:true});
 expect(saved.state.actualStartedAt).toBeTruthy();
 expect(await page.evaluate(()=>window.syntheticCalls.filter(a=>a==='rehearsal_save'||a==='update_tournival'))).toEqual(['rehearsal_save']);
});
test('second player can check in while the first save is pending',async({page})=>{
 await enterAttendance(page);
 await page.getByRole('button',{name:'Check in players',exact:true}).click();
 const first=page.locator('article').filter({has:page.getByText('Synthetic Player 0',{exact:true})});
 const second=page.locator('article').filter({has:page.getByText('Synthetic Player 1',{exact:true})});
 await first.getByRole('button',{name:'Check in',exact:true}).click();
 await expect(first.getByRole('button',{name:'Saving check-in…'})).toBeDisabled();
 await expect(second.getByRole('button',{name:'Check in',exact:true})).toBeEnabled();
 await second.getByRole('button',{name:'Check in',exact:true}).click();
 await expect(second.getByRole('button',{name:'Saving check-in…'})).toBeDisabled();
 await page.evaluate(()=>window.releaseFirstCheckIn());
 await expect(first.getByRole('button',{name:'Undo check-in',exact:true})).toBeEnabled();
 await expect(second.getByRole('button',{name:'Undo check-in',exact:true})).toBeEnabled();
 expect(await page.evaluate(()=>window.syntheticCalls.filter(a=>a==='rehearsal_check_in'||a==='tournival_check_in'))).toEqual(['rehearsal_check_in','rehearsal_check_in']);
});
test('host appointment and participant contacts are rehearsal-only',async({page})=>{
 await enterAttendance(page);
 await openPeople(page);
 await page.getByRole('button',{name:'Manage Hosts',exact:true}).click();
 await page.getByRole('checkbox',{name:'Synthetic Player 0',exact:true}).check();
 await page.getByRole('button',{name:'Appoint hosts (1)',exact:true}).click();
 await expect(page.getByText('Synthetic Player 0 — Active',{exact:true})).toBeVisible();
 await expect(page.getByRole('link',{name:'Host Preview'})).toHaveAttribute('href',/\/tournival\/rehearsal\/tournival-test\/host$/);
 await expect(page.locator('a[href^="mailto:"], a[href*="wa.me"]')).toHaveCount(0);
 await page.getByRole('button',{name:'Simulate email',exact:true}).click();
 await expect(page.getByText('Email rehearsal only. No message sent.')).toBeVisible();
 page.once('dialog',d=>d.accept());
 await page.getByRole('button',{name:'Revoke',exact:true}).click();
 await expect(page.getByText('Synthetic Player 0 — Revoked',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Participant Contacts',exact:true}).click();
 await page.getByRole('button',{name:'Load participant contacts',exact:true}).click();
 await expect(page.getByText('Rehearsal only · no personal contact details or calls')).toBeVisible();
 await expect(page.locator('a[href^="tel:"]')).toHaveCount(0);
 expect(await page.evaluate(()=>window.syntheticCalls.filter(a=>['appoint_tournival_host','revoke_tournival_host_links','tournival_contacts'].includes(a)))).toEqual([]);
});
test('shared composer queues a rehearsal message without external delivery',async({page})=>{
 await enterAttendance(page);
 await page.getByText('Communications',{exact:true}).click();
 await page.getByRole('button',{name:'Player Communications',exact:true}).click();
 await expect(page.getByText(/Queues and sends are simulated/)).toBeVisible();
 await expect(page.getByTitle('Branded email preview')).toBeVisible();
 await page.getByRole('checkbox',{name:'Synthetic Player 0',exact:true}).check();
 await page.locator('[contenteditable=true]').first().fill('Rehearsal message only');
 page.once('dialog',d=>d.accept());
 await page.getByRole('button',{name:'Simulate queue for selected players',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>JSON.parse(JSON.parse(sessionStorage.getItem('synthetic-roster-record')).payload_json).simulatedOperations.communications.length)).toBe(1);
 const result=await page.evaluate(()=>JSON.parse(JSON.parse(sessionStorage.getItem('synthetic-roster-record')).payload_json).simulatedOperations.communications[0]);
 expect(result.deliveryStatus).toBe('queued');expect(result.sourceRecordId).toBe('r0');
 expect(await page.evaluate(()=>window.syntheticCalls.filter(a=>['tournival_update_queue','dispatch_tournival','handoff_tournival_whatsapp'].includes(a)))).toEqual([]);
});
test('simulated payment never opens a checkout or requests a real payment',async({page})=>{
 await enterAttendance(page);
 await page.getByRole('button',{name:'Check in players',exact:true}).click();
 const row=page.locator('article').filter({hasText:'Synthetic Pending Payment'});
 page.once('dialog',d=>d.accept());
 await row.getByRole('button',{name:'Simulate payment',exact:true}).click();
 await expect(row.getByText('Payment: simulated')).toBeVisible();
 expect(await page.evaluate(()=>window.syntheticCalls.filter(a=>a==='rehearsal_payment'||a==='tournival_payment_reminder'))).toEqual(['rehearsal_payment']);
 expect(page.context().pages()).toHaveLength(1);
});
test('simulated DUPR review and submission do not contact the provider',async({page})=>{
 await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 await page.goto('/e2e/tournivalHostHarness.html?attendance=1&dupr=1');
 await page.getByText('Testing & Administration',{exact:true}).click();await page.getByRole('button',{name:'Rehearse This Tournament'}).click();
 const details=page.getByText('Testing & Administration',{exact:true});
 if(!await details.evaluate(e=>e.parentElement.open))await details.click();
 await page.getByRole('button',{name:'DUPR',exact:false}).first().click();
 await page.getByRole('button',{name:'Review DUPR-eligible results (no submission)'}).click();
 await expect(page.getByText('Eligible: 1 · Excluded: 0')).toBeVisible();
 await page.getByRole('checkbox',{name:/Confirm authorised DUPR UAT test only/}).check();
 await page.getByRole('button',{name:'Simulate selected DUPR results'}).click();
 await expect(page.locator('pre').filter({hasText:'submittedToProvider'})).toContainText('"submittedToProvider": false');
 expect(await page.evaluate(()=>window.syntheticCalls.some(a=>['preview_tournival_uat','submit_tournival_uat'].includes(a)))).toBe(false);
});
test('late withdrawal and reinstatement operate on the shared rehearsal roster',async({page})=>{
 await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 await page.goto('/e2e/tournivalHostHarness.html?replacement=1');
 await page.getByText('Testing & Administration',{exact:true}).click();
 await page.getByRole('button',{name:'Rehearse This Tournament'}).click();
 await openPeople(page);await page.getByRole('button',{name:'Roster Management',exact:true}).click();
 const panel=page.locator('section').filter({has:page.getByRole('heading',{name:'Player Changes & Reserves'})});
 const record=()=>page.evaluate(()=>JSON.parse(JSON.parse(sessionStorage.getItem('synthetic-roster-record')).payload_json).state);
 await panel.locator('select').nth(0).selectOption('late');
 await panel.locator('select').nth(1).selectOption('p0');
 await panel.getByRole('button',{name:'Apply roster change'}).click();await expect(panel.getByRole('status')).toHaveText('Roster change saved.');
 let saved=await record();expect(saved.delayedPlayerIds).toEqual(['p0']);
 expect(saved.matches.find(m=>m.id==='m2').court).toBe(1);
 expect(saved.matches.find(m=>m.id==='m3').actualMatchStartedAt).toBe(123);
 await panel.locator('select').nth(0).selectOption('withdraw');
 await panel.getByRole('button',{name:'Apply roster change'}).click();
 await expect.poll(async()=>(await record()).rosterHistory.at(-1).action).toBe('withdraw');
 await panel.locator('select').nth(0).selectOption('reinstate');
 await panel.getByRole('button',{name:'Apply roster change'}).click();
 await expect.poll(async()=>(await record()).unavailablePlayerIds).toEqual([]);
 saved=await record();expect(saved.rosterHistory.at(-1).action).toBe('reinstate');
 expect(saved.matches.find(m=>m.id==='m3').actualMatchStartedAt).toBe(123);
});
test('failed attendance lookup requires an explicit override and is recorded',async({page})=>{
 await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 await page.goto('/e2e/tournivalHostHarness.html?attendance=1&attendance-offline=1');
 await page.getByText('Testing & Administration',{exact:true}).click();await page.getByRole('button',{name:'Rehearse This Tournament'}).click();
 let dialogText='';
 page.once('dialog',async d=>{dialogText=d.message();await d.accept();});
 await page.getByRole('button',{name:'Commence rehearsal competition',exact:true}).click();
 await expect(page.getByText('Manage live matches',{exact:true})).toBeVisible();
 expect(dialogText).toContain('Attendance could not be checked');
 const saved=await page.evaluate(()=>JSON.parse(JSON.parse(sessionStorage.getItem('synthetic-roster-record')).payload_json));
 expect(saved.state.attendanceAtCommencement).toEqual({verification:'unavailable',override:true});
});

test('live host immediately shows the replacement name in every wave with a stale roster',async({page})=>{
 await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 await page.goto('/e2e/tournivalHostHarness.html?live-name-refresh=1');
 await page.getByRole('button',{name:'People & Access',exact:true}).click();
 await page.getByTestId('secondary-host-tools').getByRole('button',{name:'Roster Management',exact:true}).click();
 const panel=page.locator('section').filter({has:page.getByRole('heading',{name:'Player Changes & Reserves'})});
 await panel.getByLabel('Player to replace').selectOption('p0');
 await panel.getByRole('searchbox',{name:'Search eligible club members'}).fill('Brian');
 await panel.getByRole('button',{name:'Brian Example',exact:true}).click();
 await panel.getByRole('button',{name:'Confirm replacement',exact:true}).click();
 await expect(panel.getByRole('status')).toHaveText('Roster change saved.');
 const incoming='abcdef0123456789abcdef01';
 const {before,writes}=await page.evaluate(()=>({before:window.syntheticLiveNameBefore,writes:window.syntheticLiveNameWrites}));
 expect(writes).toHaveLength(1);
 const [after]=writes;
 const swap=ids=>ids.map(id=>id==='p0'?incoming:id);
 expect(after.seedOrder).toEqual(swap(before.seedOrder));
 expect(after.rounds).toEqual(before.rounds.map(r=>({...r,courts:r.courts.map(m=>({...m,teamA:swap(m.teamA),teamB:swap(m.teamB)}))})));
 expect(after.matches.filter(m=>[...m.teamA,...m.teamB].includes(incoming)).map(m=>m.round)).toEqual([1,2,3,4]);
 await page.getByRole('button',{name:'Draw & Courts',exact:true}).click();
 await expect(page.getByText('Brian Example',{exact:true})).toHaveCount(4);
 await expect(page.getByText(incoming,{exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Live Scoring',exact:true}).click();
 await expect(page.getByTestId('court-1')).toContainText('Brian Example');
 await expect(page.getByText(incoming,{exact:true})).toHaveCount(0);
 // Standings excludes the withdrawn player rather than showing a 21st row.
 await page.getByRole('button',{name:'Standings',exact:true}).click();
 await expect(page.getByText('Live Standings',{exact:true})).toBeVisible();
 await expect(page.getByText('Brian Example',{exact:true})).toHaveCount(1);
 await expect(page.getByText('Synthetic Player 0',{exact:true})).toHaveCount(0);
 await expect(page.getByText(incoming,{exact:true})).toHaveCount(0);
 expect(await page.evaluate(()=>window.syntheticLiveNameWrites.length)).toBe(1);
});
