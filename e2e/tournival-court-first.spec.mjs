import {test,expect} from '@playwright/test';
async function open(page,suffix){
 await page.route(/https?:\/\/(?!127\.0\.0\.1:5185)/,r=>r.abort());
 await page.goto('/e2e/tournivalThursdayHarness.html?'+suffix);
}
for(const [width,courts] of [[1440,4],[1440,3],[840,4],[390,4]]){
 test(`opening courts are directly editable at ${width}px / ${courts} courts`,async({page})=>{
  await page.setViewportSize({width,height:900});await open(page,'courts='+courts);
  const draft=page.getByRole('region',{name:'Private opening draw'});
  const round=draft.getByRole('region',{name:'Qualification round 1',exact:true});
  await expect(draft.getByText('Private draft · Not published',{exact:true})).toBeVisible();
  for(let court=1;court<=courts;court++) await expect(round.getByRole('button',{name:'Move whole Court '+court})).toBeVisible();
  await expect(draft.getByRole('region',{name:'Qualification round 2',exact:true})).toBeVisible();
  await expect(round.getByRole('button',{name:'Lock pair',exact:true}).first()).toBeVisible();
  await expect(draft.getByRole('button',{name:'Roster Management',exact:true})).toBeVisible();
  await expect(page.getByTestId('tournival-court-grid')).toHaveCount(0);
  await expect(page.getByText('Edit player pairings',{exact:false})).toHaveCount(0);
  await expect(page.getByTestId('stage-evidence')).toHaveText('registration');
  await expect(page.getByTestId('sporting-revision')).toHaveText('0');
  await expect(page.getByTestId('qual-count')).toHaveText('0');
 });
}
test('warn, reopen, edit Round 2, save privately and undo without disturbing Round 1',async({page})=>{
 await open(page,'published=1');
 await expect(page.getByText('Qualification draw published and locked.',{exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Opening courts · 4 courts'})).toBeVisible();
 await expect(page.getByRole('region',{name:'Private opening draw'})).toHaveCount(0);
 const reopen=page.getByRole('button',{name:'Reopen draw for edits',exact:true});
 page.once('dialog',d=>d.dismiss());await reopen.click();
 await expect(page.getByTestId('stage-evidence')).toHaveText('fixtures');
 page.once('dialog',d=>d.accept());await reopen.click();
 const draft=page.getByRole('region',{name:'Private opening draw'});
 const slots=n=>draft.getByRole('region',{name:'Qualification round '+n,exact:true}).locator('button[data-testid^="tournival-slot"]');
 const round1=await slots(1).allTextContents();
 const [a,b]=(await slots(2).allTextContents()).slice(0,2);
 await slots(2).nth(0).click();await slots(2).nth(1).click();
 const publish=draft.getByRole('button',{name:'Publish draw to players',exact:true});
 await expect(publish).toBeDisabled();
 await expect(page.getByTestId('sporting-revision')).toHaveText('0');
 await expect(slots(2).nth(0)).toHaveText(b);
 await draft.getByRole('button',{name:'Validate & save draw',exact:true}).click();
 await expect(page.getByTestId('sporting-revision')).toHaveText('1');
 await expect(page.getByTestId('stage-evidence')).toHaveText('registration');
 expect(await slots(1).allTextContents()).toEqual(round1);
 await expect(publish).toBeEnabled();
 page.once('dialog',d=>d.accept());await draft.getByRole('button',{name:'Undo last saved draw edit',exact:true}).click();
 await expect(slots(2).nth(0)).toHaveText(a);
 await expect(page.getByTestId('sporting-revision')).toHaveText('2');
 await expect(page.getByTestId('stage-evidence')).toHaveText('registration');
 await expect(page.getByTestId('qual-count')).toHaveText('0');
 expect(await slots(1).allTextContents()).toEqual(round1);
});
test('Setup opens the saved draw without generating a different preview',async({page})=>{
 await open(page,'courts=4');
 await page.getByRole('button',{name:'Event Setup',exact:true}).click();
 await page.getByRole('button',{name:'Setup',exact:true}).click();
 const saved=page.getByRole('region',{name:'Saved qualification draw'});
 await expect(saved.getByRole('button',{name:'Open saved draw',exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:/Opening court allocation preview/})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Prepare qualification draw',exact:true})).toHaveCount(0);
 await saved.getByRole('button',{name:'Open saved draw',exact:true}).click();
 await expect(page.getByRole('region',{name:'Private opening draw'})).toBeVisible();
 await expect(page.getByTestId('sporting-revision')).toHaveText('0');
 await expect(page.getByTestId('stage-evidence')).toHaveText('registration');
});
