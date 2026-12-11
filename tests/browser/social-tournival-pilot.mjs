import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const file=pathToFileURL(process.env.SOCIAL_DEMO_PATH||'/tmp/social-pilot/social-tournival-practice.html').href;
const browser=await chromium.launch();
const log=[];
try{
 for(const width of [390,1280]){
  const ctx=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
  const requests=[],page=await ctx.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route(/https?:\/\//,r=>{requests.push(r.request().url());return r.abort()});
  await page.goto(file);
  await page.getByText('92 min',{exact:true}).waitFor();
  await page.getByText('Planning assumptions',{exact:true}).click();
  await page.getByLabel('Prep minutes').fill('0');
  await page.getByText('82 min',{exact:true}).waitFor();
  await page.getByLabel('Booked courts').fill('3');
  await page.getByText('82 min',{exact:true}).waitFor();
  await page.getByLabel('Booking finish (optional)').fill('');
  assert.equal(await page.getByText('Spare in booking',{exact:true}).count(),0);
  await page.getByLabel('Minutes per timed wave').fill('8');
  await page.getByRole('button',{name:'Create the draw'}).click();
  const start=()=>page.getByRole('button',{name:'Start this wave'}).click();
  const simulate=()=>page.getByRole('button',{name:'Simulate this wave'}).click();
  const court=page.getByTestId('court-1'),other=page.getByTestId('court-2');
  await start();
  await page.getByText('8 minutes on both current courts.').waitFor();
  const one=await court.getAttribute('data-cutoff');
  assert.equal(await other.getAttribute('data-cutoff'),one);
  await page.getByLabel('Next unstarted wave (minutes)').fill('10');
  assert.equal(await court.getAttribute('data-cutoff'),one);
  await court.getByLabel('Team A score').fill('8');
  await court.getByLabel('Team B score').fill('8');
  await other.getByLabel('Team A score').fill('8');
  await other.getByLabel('Team B score').fill('6');
  await page.getByRole('button',{name:'Save wave scores'}).click();
  await page.getByRole('alert').getByText(/who was serving/).waitFor();
  await court.getByLabel('Serving at the whistle').selectOption('B');
  await page.getByRole('button',{name:'Save wave scores'}).click();
  await start();
  await page.getByText('10 minutes on both current courts.').waitFor();
  const two=await court.getAttribute('data-cutoff');
  assert.equal(await other.getAttribute('data-cutoff'),two);
  await page.getByLabel('Next unstarted wave (minutes)').fill('8');
  assert.equal(await court.getAttribute('data-cutoff'),two);
  await simulate();
  await start();
  await page.getByText('8 minutes on both current courts.').waitFor();
  await simulate();
  for(let i=0;i<4;i++){await start();await simulate();}
  await page.getByRole('heading',{name:'Medal podium'}).waitFor();
  await page.getByRole('button',{name:'Player preview'}).click();
  await page.getByRole('heading',{name:'Medal podium'}).waitFor();
  await page.getByText('8–8 · serving team B wins',{exact:true}).waitFor();
  await page.getByLabel('Player name').selectOption({label:'Alex'});
  assert.equal(await page.getByRole('button',{name:'Save wave scores'}).count(),0);
  assert.equal(await page.getByRole('spinbutton').count(),0);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  log.push(width+'px: plan, faster/slower next wave, genuine tie, parallel medals and read-only personal view');
  await ctx.close();
 }
 for(const [format,scoreTo] of [['first_11_by1','11'],['first_11_by2','12']]){
  const page=await browser.newPage({serviceWorkers:'block'});
  await page.route(/https?:\/\//,r=>r.abort());
  await page.goto(file);
  await page.getByLabel('Scoring',{exact:true}).selectOption(format);
  await page.getByRole('button',{name:'Create the draw'}).click();
  await page.getByRole('button',{name:'Start this wave'}).click();
  assert.equal(await page.getByTestId('wave-timer').count(),0);
  for(const order of [1,2]){
   await page.getByTestId('court-'+order).getByLabel('Team A score').fill(scoreTo);
   await page.getByTestId('court-'+order).getByLabel('Team B score').fill('10');
  }
  await page.getByRole('button',{name:'Save wave scores'}).click();
  await page.getByRole('heading',{name:'Qualification 2',exact:true}).waitFor();
  log.push(format+' saves real points, no countdown');
  await page.close();
 }
 console.log(JSON.stringify({ok:true,log},null,2));
}finally{await browser.close();}
