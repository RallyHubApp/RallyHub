import {test,expect} from '@playwright/test';
const prefix='http://127.0.0.1:5334';
for(const rehearsal of [false,true])test('setup guide '+(rehearsal?'yellow phone':'live desktop'),async({page})=>{
 await page.setViewportSize(rehearsal?{width:390,height:844}:{width:1280,height:840});
 await page.route('**/*',route=>route.request().url().startsWith(prefix+'/')?route.continue():route.abort());
 await page.goto(prefix+'/e2e/tournivalHostGuideHarness.html'+(rehearsal?'?yellow=1':''));
 await expect(page.getByLabel('Number of players',{exact:true})).toHaveValue(rehearsal?'16':'15');
 await expect(page.getByLabel('Number of players',{exact:true})).not.toBeEditable();
 const guide=page.getByRole('region',{name:'Recommended setup'});
 if(!rehearsal){
  await expect(guide.getByText('No timed Tournival fits this booking',{exact:true})).toBeVisible();
  await expect(guide.getByText(/112 minutes.*100 minutes/)).toBeVisible();
  await expect(guide.getByText('12 can play at once; 3 sit out in a full wave.',{exact:true})).toBeVisible();
  await expect(guide.getByText(/Timed King of the Court: 5 rounds/)).toBeHidden();
  await guide.getByText('Fallback if Tournival cannot go ahead',{exact:true}).click();
  await expect(guide.getByText(/Timed King of the Court: 5 rounds on 3 courts/)).toBeVisible();
  await page.getByLabel('Plan for (optional)',{exact:true}).fill('16');
  await expect(guide.getByText('Planning for 16; the actual roster still has 15.',{exact:true})).toBeVisible();
  await expect(guide.getByRole('button',{name:'Use this setup',exact:true})).toHaveCount(0);
  await expect(page.getByLabel('Number of players',{exact:true})).toHaveValue('15');
 }else{
  await expect(guide.getByText('Tournival with full Compass',{exact:true})).toBeVisible();
  await expect(guide.getByText('Everyone plays at least 5 games (about 50 minutes on court) · no scheduled qualifying sit-outs.',{exact:true})).toBeVisible();
  await expect(guide.getByText('2 qualification matches each · 4 courts · 10 minutes per match.',{exact:true})).toBeVisible();
  await guide.getByRole('button',{name:'Use this setup',exact:true}).click();
  await expect(page.getByRole('combobox',{name:'Playoff format',exact:true})).toContainText('Compass');
  await expect(page.getByRole('combobox').filter({hasText:'2 matches'})).toBeVisible();
  await expect(page.getByText('Settings filled in. Review and save when ready. The draw has not started.',{exact:true})).toBeVisible();
 }
 expect(await page.evaluate(()=>window.guideFixture.writes)).toEqual([]);
});

