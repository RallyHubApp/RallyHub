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
