import {test,expect} from '@playwright/test';
for(const width of [390,1280]){
 test(`Tournival integrated live scoring ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:900});
  await page.goto('/e2e/tournivalLiveHarness.html');
  await expect(page.getByText('Continuous Tournival Court Control')).toBeVisible();
  if(await page.getByText('Retry automatic allocation').isEnabled())await page.getByText('Retry automatic allocation').click();
  for(let i=0;i<8;i++){
    const start=page.getByRole('button',{name:'Start Match',exact:true}).first();if(await start.isVisible())await start.click();
    const card=page.locator('article').filter({has:page.getByRole('button',{name:'Save Score & End Match'})}).first();
    await expect(card).toBeVisible();
    await card.getByRole('textbox',{name:/A score/}).fill('8');
    await card.getByRole('textbox',{name:/B score/}).fill('4');
    await card.getByRole('button',{name:'Save Score & End Match'}).click();
  }
  await expect(page.getByText('Qualification complete. Review standings, then create the mandatory knockout and final.')).toBeVisible();
  await expect(page.getByText('8/8 qualification matches confirmed')).toBeVisible();
  await expect(page.getByRole('heading',{name:'Tournival Print Centre'})).toBeVisible();
  await expect(page.getByText('Cut-out Match Slips',{exact:false})).toBeVisible();
  await expect(page.getByText(/Harness · Live hall display/)).toBeVisible();
  const over=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(1);
 });
}
