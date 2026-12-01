import {test,expect} from '@playwright/test';
for(const width of [390,1280])test('24-player roster rehearsal '+width,async({page})=>{
 test.setTimeout(120000);
 await page.setViewportSize({width,height:850});
 await page.goto('/e2e/tournivalHostHarness.html');
 await page.getByRole('button',{name:'Rehearse This Tournament'}).click();
 await page.getByRole('button',{name:'Check in all eligible players'}).click();
 await expect(page.getByText('Roster check-in · 24 ready')).toBeVisible();
 await page.getByRole('button',{name:'Open rehearsal host controls'}).click();
 await page.getByRole('button',{name:'Health & Safety',exact:true}).click();
 await page.getByRole('button',{name:'Report Hazard',exact:true}).click();
 await page.getByRole('dialog').locator('textarea').fill('Fictional rehearsal hazard');
 await page.getByRole('button',{name:'Submit hazard report'}).click();
 await expect(page.getByText('Simulated report completed. Nothing saved.')).toBeVisible();
 await page.keyboard.press('Escape');

 const seeds=page.getByTestId('seed-order-list');
 await expect(seeds.locator('select')).toHaveCount(24);
 expect(await seeds.evaluate(el=>el.scrollHeight<=el.clientHeight+1)).toBeTruthy();
 const first=seeds.locator('select').first();
 const name=await first.getAttribute('aria-label');
 await first.selectOption('24');
 await expect(seeds.locator('select').last()).toHaveAttribute('aria-label',name);
 await seeds.getByRole('button',{name:'Move '+name.replace('Seed position for ','')+' up',exact:true}).click();
 await expect(seeds.getByLabel(name,{exact:true})).toHaveValue('23');
 await page.reload();
 await page.getByRole('button',{name:'Rehearse This Tournament'}).click();
 await page.getByRole('button',{name:'Check in all eligible players'}).click();
 await page.getByRole('button',{name:'Open rehearsal host controls'}).click();
 await expect(seeds.getByLabel(name,{exact:true})).toHaveValue('23');
 await seeds.getByLabel(name,{exact:true}).selectOption('1');

 await page.getByRole('button',{name:'Confirm seed order',exact:true}).click();
 await page.getByText('Generate Fixtures & Start').click();
 await page.getByRole('button',{name:'Live Scoring',exact:true}).click();

 await expect(page.getByLabel('Tournament Time Tracker')).toBeVisible();
 await expect(page.getByRole('button',{name:'Live Scoring',exact:true})).toHaveCount(1);
 await page.getByRole('button',{name:'Allocate free courts'}).click();
 await expect(page.getByText('Recommended next — get ready')).toBeVisible();
 await expect(page.getByText('All four players ready').first()).toBeVisible();
 await expect(page.getByText(/Proceed to Court 1/)).toBeVisible();
 for(let i=0;i<24;i++){
 const active=page.locator('article').filter({has:page.getByText('Save score')}).first();
 if(!await active.count())await page.getByRole('button',{name:'Allocate free courts'}).click();
 await active.getByRole('spinbutton',{name:/A score/}).fill('11');
 await active.getByRole('spinbutton',{name:/B score/}).fill('4');
 await active.getByText('Save score').click();
 }
 await page.getByRole('button',{name:'Live Scoring',exact:true}).click();
 await expect(page.getByText(/Qualification complete/)).toBeVisible();
 await page.getByText('Correct completed scores').click();
 await page.getByRole('button',{name:/Edit score qualification/}).first().click();
 await page.getByLabel('Corrected A score').fill('11');
 await page.getByLabel('Corrected B score').fill('5');
 page.once('dialog',d=>d.accept('Rehearsal score correction'));
 await page.getByRole('button',{name:'Confirm correction'}).click();
 await expect(page.getByText(/· 11–5/).first()).toBeVisible();
 await page.getByRole('button',{name:'Standings',exact:true}).first().click();
 await expect(page.getByRole('button',{name:'Confirm & Generate Knockout Draw'})).toHaveCount(0);
 await page.getByRole('button',{name:'Validate qualification results'}).click();
 await expect(page.getByText(/Scores and match counts validated/)).toBeVisible();
 await page.getByRole('button',{name:'Confirm & Generate Knockout Draw'}).click();
 await page.getByRole('button',{name:'Knockout',exact:true}).click();
 for(let i=0;i<8;i++){
 const save=page.getByRole('button',{name:'Save Result'}).first();
 const card=save.locator('xpath=ancestor::div[contains(@class, "glass")][1]');
 await card.getByPlaceholder('P1').fill('11');
 await card.getByPlaceholder('P2').fill('4');
 await save.click();
 }
 await expect(page.getByTestId('tournival-podium')).toContainText('Gold:');
 await expect(page.getByTestId('tournival-podium')).toContainText('Silver:');
 await expect(page.getByTestId('tournival-podium')).toContainText('Bronze:');
 await expect(page.getByTestId('server-revision')).toHaveText('0');
 await page.getByRole('button',{name:'Reset rehearsal'}).click();
 await expect(page.getByText('Roster check-in · 0 ready')).toBeVisible();
 await page.getByRole('button',{name:'Exit rehearsal'}).click();
 await expect(page.getByRole('button',{name:'Rehearse This Tournament'})).toBeVisible();
});
