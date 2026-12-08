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
 await page.getByRole('button',{name:'Release live matches and scores',exact:true}).click();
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
 await page.getByRole('button',{name:'Generate recommended preview',exact:true}).click();
 await expect(page.getByRole('heading',{name:/Quarter-final [1-4]/})).toHaveCount(4);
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
