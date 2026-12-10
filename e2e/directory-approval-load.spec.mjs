import { test, expect } from '@playwright/test';

async function open(page,suffix='') {
  await page.route('**/*',route=>{
    const host=new URL(route.request().url()).hostname;
    return ['localhost','127.0.0.1'].includes(host)?route.continue():route.abort();
  });
  await page.setViewportSize({width:390,height:844});
  await page.goto('/e2e/directoryApprovalHarness.html'+suffix);
}
test('mobile approval loads the pending queue only and sends one approval without a reload',async({page})=>{
  await open(page);
  await expect(page.getByRole('heading',{name:'Directory approvals'})).toBeVisible();
  await expect(page.getByText('Synthetic supplier listing')).toBeVisible();
  await expect(page.getByText('Listing categories',{exact:true})).toHaveCount(0);
  await expect(page.getByText('Coaches Review',{exact:true})).toHaveCount(0);
  expect(await page.evaluate(()=>window.directorySyntheticCalls)).toEqual([
    ['directoryAdminAccess',null],['directoryClaim','pending_admin_queue'],
  ]);
  await page.getByRole('button',{name:'Approve & publish',exact:true}).click();
  await expect(page.getByText('No new listings are waiting for review.')).toBeVisible();
  expect(await page.evaluate(()=>window.directorySyntheticCalls)).toEqual([
    ['directoryAdminAccess',null],['directoryClaim','pending_admin_queue'],['directoryClaim','review_new'],
  ]);
});
test('a provider throttle shows a recoverable wait, not a false empty queue',async({page})=>{
  await open(page,'?busy');
  const header=page.getByRole('region',{name:'Directory approvals'});
  await expect(header.getByRole('alert')).toContainText('Directory is temporarily busy');
  await expect(header.getByRole('button',{name:/Try again in/})).toBeDisabled();
  await expect(page.getByText('No new listings are waiting for review.')).toHaveCount(0);
  expect((await page.evaluate(()=>window.directorySyntheticCalls)).length).toBe(2);
  await header.getByRole('button',{name:'Refresh approvals'}).click();
  await expect(page.getByText('Synthetic supplier listing')).toBeVisible();
  expect((await page.evaluate(()=>window.directorySyntheticCalls)).filter(([,action])=>action==='pending_admin_queue').length).toBe(2);
});
