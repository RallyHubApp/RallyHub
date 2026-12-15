import {test,expect} from '@playwright/test';
for(const [kind,width] of [['host',390],['rehearsal-host',1280]]) {
 test(`Open knockout automatically after the organiser locks the draw (${kind})`,async({page})=>{
  await page.setViewportSize({width,height:844});
  await page.goto(`/e2e/tournivalPublicHarness.html?kind=${kind}&handover`);
  await expect(page.getByText('Continuous Tournival Court Control')).toBeVisible();
  await expect(page.getByRole('button',{name:'Knockout',exact:true})).toHaveCount(0);
  await page.evaluate(()=>window.__releaseHostKnockout());
  await expect(page.getByText('Quarter-Finals',{exact:true})).toBeVisible({timeout:15000});
  await expect(page.getByRole('button',{name:'Start Match',exact:true})).toHaveCount(4);
  await expect(page.getByText('Continuous Tournival Court Control')).toHaveCount(0);
  await page.getByRole('button',{name:'Courts & Scores',exact:true}).click();
  await expect(page.getByText('Continuous Tournival Court Control')).toBeVisible();
  // A later poll must not undo the host's deliberate choice to review qualification.
  await page.getByRole('button',{name:'Refresh authoritative scores'}).click();
  await expect(page.getByText('Continuous Tournival Court Control')).toBeVisible();
  await page.getByRole('button',{name:'Open knockout matches'}).click();
  await expect(page.getByText('Quarter-Finals',{exact:true})).toBeVisible();
 });
}
test('An already locked draw opens on page load without disturbing deliberate tabs',async({page})=>{
 await page.goto('/e2e/tournivalPublicHarness.html?kind=host&handover&locked');
 await expect(page.getByText('Quarter-Finals',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Schedule',exact:true}).click();
 await page.getByRole('button',{name:'Refresh authoritative scores'}).click();
 await expect(page.getByText('Quarter-Finals',{exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Knockout',exact:true}).click();
 await expect(page.getByText('Quarter-Finals',{exact:true})).toBeVisible();
 await page.reload();
 await expect(page.getByText('Quarter-Finals',{exact:true})).toBeVisible();
});
for(const viewport of [{width:390,height:844},{width:1280,height:850}]) {
 test(`Tournival delegated host bearer-link UI ${viewport.width}px`,async({page})=>{
  await page.setViewportSize(viewport);
  await page.goto('/e2e/tournivalPublicHarness.html?kind=host');
  await expect(page.getByText(/Limited host link/)).toBeVisible();
  await expect(page.getByText(/Revision 1/)).toBeVisible();
  await page.getByRole('button',{name:'Retry automatic allocation'}).click();
  await expect(page.getByText(/Revision 2/)).toBeVisible();
  const card=page.locator('article').filter({has:page.getByRole('heading',{name:'Court 1',exact:true})});
  await card.getByRole('button',{name:'Start Match',exact:true}).click();
  await expect(page.getByText(/Revision 3/)).toBeVisible();
  await card.getByLabel(/A score/).fill('11');
  await card.getByLabel(/B score/).fill('7');
  await card.getByRole('button',{name:'Save Score & End Match',exact:true}).click();
  await expect(page.getByText(/Revision 4/)).toBeVisible();
  await page.getByRole('button',{name:'Hall View'}).click();
  await expect(page.getByText(/Tournival Sandbox Event · Live hall display/)).toBeVisible();
  await expect(page.getByRole('heading',{name:'Recent results'})).toBeVisible();
  expect(await page.getByText('Payment checkout').count()).toBe(0);
  expect(await page.getByRole('button',{name:'DU PR'}).count()).toBe(0);
  const overflow=await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
 });
}

test('delegated Host help is role and format scoped and does not save',async({page})=>{
 await page.route('**/*',r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());
 for(const format of ['timed_10','timed_15','first_11_by1']){
  await page.goto('/e2e/tournivalPublicHarness.html?kind=host&help-format='+format);
  const help=page.locator('details').filter({has:page.locator('summary').filter({hasText:'Host help'})});
  await help.locator('summary').click();
  await expect(help.getByText('Live competition.',{exact:true})).toBeVisible();
  if(format.startsWith('timed')) await expect(help.getByText(/If it was tied at the whistle/)).toBeVisible();
  else {
   await expect(help.getByText(/Play to 11, win by one/)).toBeVisible();
   await expect(help.getByText(/If it was tied at the whistle/)).toHaveCount(0);
  }
  expect(await page.evaluate(()=>window.hostPreviewCalls.filter(x=>x.action!=='get'))).toEqual([]);
 }
 await page.goto('/e2e/tournivalPublicHarness.html?kind=host-preview');
 await expect(page.getByText(/Host Link Preview · Read-only/)).toBeVisible();
 await expect(page.locator('summary').filter({hasText:'Host help'})).toHaveCount(0);
});
