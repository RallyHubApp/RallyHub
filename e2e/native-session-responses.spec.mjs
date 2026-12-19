import {test,expect} from '@playwright/test';
for(const viewport of [{width:360,height:720},{width:1440,height:900}]){
 test('member actions fit and reconcile at '+viewport.width,async({page})=>{
  await page.setViewportSize(viewport);
  await page.goto('/e2e/nativeSessionResponsesHarness.html');
  await page.getByRole('button',{name:'Decline',exact:true}).click();
  await expect(page.getByText('Declined · 0 of 18 booked',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Accept',exact:true}).click();
  await expect(page.getByText('Booked · 1 of 18 booked',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Cancel booking',exact:true}).click();
  await page.getByRole('button',{name:'Keep booking'}).click();
  await expect(page.getByText('Booked · 1 of 18 booked',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Cancel booking',exact:true}).click();
  await page.getByRole('button',{name:'Confirm cancellation'}).click();
  await expect(page.getByText('Cancelled · 0 of 18 booked',{exact:true})).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Could not verify the response');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth)).toBe(true);
 });
}
