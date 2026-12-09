import {test,expect} from '@playwright/test';
for(const width of [390,1280])test('isolated shared replacement '+width,async({page})=>{
 await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 await page.setViewportSize({width,height:850});
 await page.goto('/e2e/tournivalHostHarness.html?replacement=1');
 await page.getByText('Testing & Administration',{exact:true}).click();await page.getByRole('button',{name:'Rehearse This Tournament'}).click();
 await page.getByText('People & Access',{exact:true}).click();
 await page.getByRole('button',{name:'Roster Management',exact:true}).click();
 const panel=page.locator('section').filter({has:page.getByRole('heading',{name:'Player Changes & Reserves'})});
 await panel.locator('select').nth(1).selectOption('p0');
 await panel.locator('select').nth(2).selectOption('new');
 await panel.getByRole('button',{name:'Apply roster change'}).click();
 await expect(panel.getByRole('status')).toHaveText('Roster change saved.');
 await expect(page.getByLabel('Open rehearsal player preview').locator('option[value=new]')).toHaveText('Synthetic Replacement');
 const saved=await page.evaluate(()=>JSON.parse(JSON.parse(sessionStorage.getItem('synthetic-roster-record')).payload_json));
 expect(saved.state.matches[0].teamA).toEqual(['new','p1']);expect(saved.state.matches[0].court).toBe(1);
 expect(await page.evaluate(()=>window.syntheticCalls.filter(a=>a&&!['tournival_registrations','rehearsal_load','rehearsal_roster_candidates','rehearsal_roster_replace'].includes(a)))).toEqual([]);
 await page.reload();await page.getByText('Testing & Administration',{exact:true}).click();await page.getByRole('button',{name:'Rehearse This Tournament'}).click();
 await expect(page.getByLabel('Open rehearsal player preview').locator('option[value=new]')).toHaveText('Synthetic Replacement');
 await page.getByRole('button',{name:'Live Scoring',exact:true}).click();
 await expect(page.locator('article').filter({hasText:'Synthetic Replacement'}).first()).toBeVisible();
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
 await page.getByText('People & Access',{exact:true}).click();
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
