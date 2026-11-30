import {test,expect} from '@playwright/test';
for(const width of [390,1280])test('24-player roster rehearsal '+width,async({page})=>{
 test.setTimeout(120000);
 await page.setViewportSize({width,height:850});
 await page.goto('/e2e/tournivalHostHarness.html');
 await page.getByRole('button',{name:'Rehearse With Roster'}).click();
 await page.getByRole('button',{name:'Check in all eligible players'}).click();
 await expect(page.getByText('Roster check-in · 24 ready')).toBeVisible();
 await page.getByRole('button',{name:'Open rehearsal host controls'}).click();
 await page.getByRole('button',{name:'Report Hazard',exact:true}).click();
 await page.getByRole('dialog').locator('textarea').fill('Fictional rehearsal hazard');
 await page.getByRole('button',{name:'Submit hazard report'}).click();
 await expect(page.getByText('Simulated report completed. Nothing saved.')).toBeVisible();
 await page.keyboard.press('Escape');
 await page.getByRole('combobox').filter({hasText:'4 rounds'}).click();
 await page.getByRole('option',{name:'2 rounds'}).click();
 await page.getByText('10-min timed').click();
 await page.getByRole('button',{name:'Confirm seed order',exact:true}).click();
 await page.getByText('Generate Fixtures & Start').click();
 await page.getByRole('button',{name:'Scores',exact:true}).click();
 await page.getByLabel('Outgoing player').selectOption('roster0');
 await page.getByLabel('Incoming player').selectOption('roster24');
 await page.getByRole('button',{name:'Replace in future fixtures'}).click();
 await expect(page.getByLabel('Outgoing player')).toHaveValue('');
 for(let i=0;i<8;i++){
 const active=page.locator('article').filter({has:page.getByText('Save score')}).first();
 if(!await active.count())await page.getByRole('button',{name:'Allocate free courts'}).click();
 await active.getByRole('spinbutton',{name:/A score/}).fill('8');
 await active.getByRole('spinbutton',{name:/B score/}).fill('4');
 await active.getByText('Save score').click();
 }
 await page.getByRole('button',{name:'Scores',exact:true}).click();
 await expect(page.getByText(/Qualification complete/)).toBeVisible();
 await page.getByText('Correct completed scores').click();
 await page.getByRole('button',{name:/Edit score qualification/}).first().click();
 await page.getByLabel('Corrected A score').fill('9');
 page.once('dialog',d=>d.accept('Rehearsal score correction'));
 await page.getByRole('button',{name:'Confirm correction'}).click();
 await expect(page.getByText(/· 9–4/).first()).toBeVisible();
 await page.getByRole('button',{name:'Standings',exact:true}).first().click();
 await page.getByRole('button',{name:'Create Cup Matches'}).click();
 await page.getByRole('button',{name:'Cup',exact:true}).click();
 for(let i=0;i<4;i++){
 const save=page.getByRole('button',{name:'Save Result'}).first();
 const card=save.locator('xpath=ancestor::div[contains(@class, "glass")][1]');
 await card.getByPlaceholder('P1').fill('8');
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
 await expect(page.getByRole('button',{name:'Rehearse With Roster'})).toBeVisible();
});
