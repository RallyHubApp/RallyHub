import {test,expect} from '@playwright/test';
const local='http://127.0.0.1:5185';

for(const [width,courts,columns] of [[1440,4,4],[1440,3,3],[840,4,2],[390,4,1]]){
 test(`opening court cards lead the preview at ${width}px / ${courts} courts`,async({page})=>{
  await page.setViewportSize({width,height:900});
  await page.route(/https?:\/\/(?!127\.0\.0\.1:5185)/,r=>r.abort());
  await page.goto(local+'/e2e/tournivalThursdayHarness.html?courts='+courts);
  const title=page.getByRole('heading',{name:`Opening courts · ${courts} courts`});
  await expect(title).toBeVisible();
  const grid=page.getByTestId('tournival-court-grid');
  await expect(grid.locator(':scope > *')).toHaveCount(courts);
  expect(await grid.evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length)).toBe(columns);
  await expect(grid.getByText('OPENING ALLOCATION — not started')).toHaveCount(courts);
  const edit=page.getByText('Edit player pairings',{exact:false}).first();
  const editor=page.getByRole('heading',{name:'Qualification draw editor',exact:true});
  await expect(page.getByRole('button',{name:'Roster Management',exact:true})).toBeVisible();
  await expect(editor).toBeHidden();
  expect(await title.evaluate(e=>e.getBoundingClientRect().top)).toBeLessThan(await edit.evaluate(e=>e.getBoundingClientRect().top));
  if(courts===4){
   const queue=page.getByRole('heading',{name:'Waiting for a court · 1 matches'});
   await expect(queue).toBeVisible();
   expect(await queue.evaluate(e=>e.getBoundingClientRect().top)).toBeLessThan(await edit.evaluate(e=>e.getBoundingClientRect().top));
  }
  await edit.click();
  await expect(editor).toBeVisible();
  await expect(page.getByRole('button',{name:'Validate & save draw'})).toBeVisible();
  await expect(page.getByTestId('sporting-revision')).toHaveText('0');
  await expect(page.getByTestId('stage-evidence')).toHaveText('registration');
  await expect(page.getByTestId('qual-count')).toHaveText('0');
 });
}

test('published fixtures still show the same courts but not the pairing editor',async({page})=>{
 await page.route(/https?:\/\/(?!127\.0\.0\.1:5185)/,r=>r.abort());
 await page.goto(local+'/e2e/tournivalThursdayHarness.html?published=1');
 await expect(page.getByText('Qualification draw published and locked.',{exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Opening courts · 4 courts'})).toBeVisible();
 await expect(page.getByText('Edit player pairings',{exact:false})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Roster Management',exact:true})).toBeVisible();
 await expect(page.getByTestId('sporting-revision')).toHaveText('0');
});
