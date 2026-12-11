import {test,expect} from '@playwright/test';
const starts=(page,mode)=>page.goto('/e2e/tournivalReplacementAccessHarness.html?mode='+mode);
const prepare=async(page,mode='replace')=>{
 await page.getByLabel('What do you need to do?').selectOption(mode);
 await page.getByLabel('Player to replace').selectOption('p0');
 await page.getByRole('searchbox',{name:'Search eligible club members'}).fill('Incoming');
 await page.getByRole('button',{name:'Incoming Example',exact:true}).click();
 await page.getByRole('button',{name:'Confirm replacement',exact:true}).click();
};
test.beforeEach(async({page})=>{
 await page.route(/https?:\/\/(?!127\.0\.0\.1:5185)/,route=>route.abort());
});
test('mobile permanent replacement saves sport first and retries access only',async({page})=>{
 await page.setViewportSize({width:390,height:850});await starts(page,'retry');await prepare(page);
 await expect(page.getByText('Draw saved. Player access needs review.')).toBeVisible();
 await page.getByRole('button',{name:'Retry player access'}).click();
 await expect(page.getByText('Personal player-link email sent.')).toBeVisible();
 await expect(page.getByRole('button',{name:'Copy personal player link'})).toBeVisible();
 expect(await page.evaluate(()=>window.handoverCalls.map(p=>[p.action,p.beforeDraw??null]))).toEqual([
  ['sporting_save',null],['tournival_replacement_access',false],['tournival_replacement_access',false]
 ]);
});
test('before fixtures one action offers the personal link without reporting an email',async({page})=>{
 await starts(page,'before');await prepare(page);
 await expect(page.getByText('No verified email on the incoming player’s profile.',{exact:false})).toBeVisible();
 await expect(page.getByRole('button',{name:'Copy personal player link'})).toBeVisible();
 expect(await page.evaluate(()=>window.handoverCalls)).toEqual([
  {action:'tournival_replacement_access',tournamentId:'local-only',outgoing:'p0',incoming:'new',beforeDraw:true}
 ]);
});
test('temporary cover and yellow rehearsal never invoke live player access',async({page})=>{
 await starts(page,'default');await prepare(page,'temporary');
 await expect(page.getByText('Roster change saved.',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>window.handoverCalls.map(p=>p.action))).toEqual(['sporting_save']);
 await starts(page,'rehearsal');await prepare(page);
 await expect(page.getByText('Roster change saved.',{exact:true})).toBeVisible();
 expect(await page.evaluate(()=>window.handoverCalls.map(p=>p.action))).toEqual(['rehearsal_only']);
});
