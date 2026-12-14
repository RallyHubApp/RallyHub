import {test,expect} from '@playwright/test';
import {gunzipSync} from 'node:zlib';
const fixture=process.env.THURSDAY_REHEARSAL_GZIP?.split(':')[1];
for(const width of [390,1280])test('Thursday host, draw to medals at '+width,async({page})=>{
 test.setTimeout(80000);
 await page.setViewportSize({width,height:900});
 await page.route(/https?:\/\/(?!127\.0\.0\.1:5185)/,route=>route.abort());
 if(fixture){
   const source=JSON.parse(gunzipSync(Buffer.from(fixture,'base64')));
   if(source.state.seedOrder.length!==20)throw Error('Wrong seed fixture');
   await page.addInitScript(ids=>{window.__rallyhubThursdayFixture=ids;},source.state.seedOrder);
 }
 page.on('dialog',dialog=>dialog.accept());
 await page.goto('/e2e/tournivalThursdayHarness.html');
 await page.getByRole('button',{name:'Publish draw to players',exact:true}).click();
 await expect(page.getByTestId('stage-evidence')).toHaveText('fixtures');
 await page.getByRole('button',{name:'Commence live competition',exact:true}).click();
 // Commencement automatically releases the live player stage.
 await expect(page.getByTestId('stage-evidence')).toHaveText('live');
 for(let i=0;i<20;i++){
  const start=page.getByRole('button',{name:'Start Match',exact:true}).first();
  await start.click();
  const active=page.locator('article').filter({has:page.getByRole('button',{name:'Save Score & End Match',exact:true})}).first();
  await active.getByRole('textbox',{name:/A score/}).fill('11');
  await active.getByRole('textbox',{name:/B score/}).fill(String(5+i%5));
  await active.getByRole('button',{name:'Save Score & End Match',exact:true}).click();
  await expect(page.getByTestId('qual-count')).toHaveText(String(i+1));
 }
 await page.getByRole('button',{name:'Review standings & knockout',exact:true}).click();
 await page.getByRole('button',{name:'Preview knockout draw',exact:true}).click();
 await expect(page.getByTestId('tournival-whole-court-4')).toBeVisible();
 await page.getByRole('button',{name:'Confirm and lock knockout draw',exact:true}).click();
 await expect(page.getByTestId('stage-evidence')).toHaveText('knockout');
 for(let i=0;i<8;i++){
  const start=page.getByRole('button',{name:'Start Match',exact:true}).first();
  await start.click();
  const active=page.locator('article').filter({has:page.getByRole('button',{name:'Save Score & End Match',exact:true})}).first();
  await active.getByRole('textbox',{name:'Pair 1 score',exact:true}).fill('11');
  await active.getByRole('textbox',{name:'Pair 2 score',exact:true}).fill('8');
  await active.getByRole('button',{name:'Save Score & End Match',exact:true}).click();
  await expect(page.getByTestId('cup-count')).toHaveText(String(i+1));
 }
 await expect(page.getByTestId('stage-evidence')).toHaveText('results');
 await expect(page.getByTestId('tournival-podium')).toBeVisible();
});

test('Ennistymon three courts: fourth quarter-final waits without changing the bracket',async({page})=>{
 test.setTimeout(80000);
 await page.setViewportSize({width:390,height:900});
 await page.route(/https?:\/\/(?!127\.0\.0\.1:5185)/,route=>route.abort());
 page.on('dialog',dialog=>dialog.accept());
 await page.goto('/e2e/tournivalThursdayHarness.html?courts=3&players=16&prizes=early');
 const nav=page.getByLabel('Match day controls');
 await nav.getByRole('button',{name:'Standings',exact:true}).click();
 await page.getByRole('button',{name:'Preview knockout draw',exact:true}).click();
 await expect(page.getByTestId('tournival-whole-court-4')).toContainText('waiting for a court');
 await page.getByRole('button',{name:'Confirm and lock knockout draw',exact:true}).click();
 await expect(page.getByTestId('stage-evidence')).toHaveText('knockout');
 const fourth=page.locator('article').filter({has:page.locator('header strong').filter({hasText:/Quarter-final 4$/})});
 await expect(fourth.getByRole('button',{name:'Waiting for a court'})).toBeDisabled();
 for(let i=0;i<3;i++)await page.getByRole('button',{name:'Start Match',exact:true}).first().click();
 await expect(fourth.getByRole('button',{name:'Waiting for a court'})).toBeDisabled();
 const finish=async card=>{
  await card.getByRole('textbox',{name:'Pair 1 score',exact:true}).fill('11');
  await card.getByRole('textbox',{name:'Pair 2 score',exact:true}).fill('8');
  await card.getByRole('button',{name:'Save Score & End Match',exact:true}).click();
 };
 const current=()=>page.locator('article').filter({has:page.getByRole('button',{name:'Save Score & End Match',exact:true})});
 await finish(current().first());
 await expect(fourth.locator('header')).toContainText('Court 1');
 await fourth.getByRole('button',{name:'Start Match',exact:true}).click();
 await expect(fourth.getByRole('button',{name:'Save Score & End Match',exact:true})).toBeVisible();
 for(let i=1;i<8;i++){
  if(await current().count()===0)await page.getByRole('button',{name:'Start Match',exact:true}).first().click();
  await finish(current().first());
  await expect(page.getByTestId('cup-count')).toHaveText(String(i+1));
 }
 await expect(page.getByTestId('stage-evidence')).toHaveText('results');
 await expect(page.getByTestId('tournival-podium')).toBeVisible();
 await page.getByRole('button',{name:'Displays & Reports',exact:true}).click();
 await page.getByRole('button',{name:'Match History',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Match history',exact:true})).toBeVisible();
 await expect(page.getByText('24 confirmed match results',{exact:true})).toBeVisible();
 await page.emulateMedia({colorScheme:'dark'});
 await page.evaluate(()=>document.documentElement.classList.add('dark'));
 const win=page.getByText('WINNERS',{exact:true}).first();
 await expect(win).toBeVisible();
 await expect(win.locator('..')).toHaveCSS('color','rgb(236, 253, 245)');

});
