import {test,expect} from '@playwright/test';
const prefix='http://127.0.0.1:5185';
const journey=page=>page.getByRole('region',{name:'Host journey',exact:true});
test.beforeEach(async({page})=>{
 await page.route('**/*',route=>route.request().url().startsWith(prefix+'/')?route.continue():route.abort());
});

test('desktop: live host reviews earlier steps and returns without any write',async({page})=>{
 await page.setViewportSize({width:1280,height:840});
 await page.goto(prefix+'/e2e/tournivalHostHarness.html?host-links=live');
 const j=journey(page);
 const show=j.getByText('Step 4 of 4',{exact:true});
 await expect(show).toBeVisible();
 const starting=await page.getByTestId('host-pack-sporting-state').textContent();
 const order=await page.evaluate(()=>{
  const tracker=document.querySelector('[aria-label="Tournament Time Tracker"]');
  const nav=document.querySelector('[aria-label="Host journey"]');
  const courts=document.querySelector('[data-testid="tournival-court-grid"]');
  return !!tracker&&!!nav&&!!courts&&!!(tracker.compareDocumentPosition(nav)&4)&&!!(nav.compareDocumentPosition(courts)&4);
 });
 expect(order).toBe(true);
 await j.getByRole('button',{name:/^1\. Confirm seeds/}).click();
 await expect(page.getByRole('region',{name:'Saved seed order',exact:true})).toBeVisible();
 await expect(j.getByText('Reviewing step 1 · current step 4',{exact:true})).toBeVisible();
 await j.getByRole('button',{name:'Forward a step',exact:true}).click();
 await expect(j.getByText('Reviewing step 2 · current step 4',{exact:true})).toBeVisible();
 await expect(page.getByTestId('tournival-court-grid')).toBeVisible();
 await j.getByRole('button',{name:'Return to current step',exact:true}).click();
 await expect(show).toBeVisible();
 await expect(page.getByText('Continuous Tournival Court Control',{exact:true})).toBeVisible();
 await expect(page.getByTestId('host-pack-sporting-state')).toHaveText(starting);
 expect(await page.evaluate(()=>window.hostPackCalls.filter(a=>/update|publishing|save|commence/.test(a)))).toEqual([]);
});

test('phone: yellow shows all four steps, and review does not commence or publish',async({page})=>{
 await page.setViewportSize({width:375,height:812});
 await page.goto(prefix+'/e2e/tournivalHostHarness.html?attendance=1');
 await page.getByRole('button',{name:'Testing & Admin',exact:true}).click();
 await page.getByRole('button',{name:'Rehearse This Tournament',exact:true}).click();
 const j=journey(page);
 await expect(page.getByText('REHEARSAL MODE — NO LIVE RESULTS',{exact:true})).toBeVisible();
 await expect(j.getByRole('listitem')).toHaveCount(4);
 await expect(j.getByRole('button',{name:'Commence rehearsal competition',exact:true})).toBeVisible();
 await j.getByRole('button',{name:'Back a step',exact:true}).click();
 await expect(j.getByText('Reviewing step 3 · current step 4',{exact:true})).toBeVisible();
 await expect(j.getByRole('button',{name:'Publish draw to players',exact:true})).toHaveCount(0);
 await j.getByRole('button',{name:'Forward a step',exact:true}).click();
 await expect(j.getByText('Step 4 of 4',{exact:true})).toBeVisible();
 await expect(j.getByRole('button',{name:'Commence rehearsal competition',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>window.syntheticCalls.filter(a=>/update|publishing|save|commence/.test(a)))).toEqual([]);
});
