import {test,expect} from '@playwright/test';
const prefix='http://127.0.0.1:5314';
for(const rehearsal of [false,true])test(rehearsal?'handheld yellow Spond import only updates rehearsal':'desktop Spond import applies exact selected roster',{ },async({page})=>{
  await page.setViewportSize(rehearsal?{width:390,height:844}:{width:1260,height:900});
  await page.route('**/*',route=>route.request().url().startsWith(prefix+'/')?route.continue():route.abort());
  await page.goto(prefix+'/e2e/tournivalSpondHarness.html'+(rehearsal?'?yellow=1':''));
  await page.getByRole('button',{name:'Find Spond sessions'}).click();
  await page.getByRole('button',{name:/20:30/}).click();
  await expect(page.getByText('17 Going · 2 waiting (excluded) · 16 selected')).toBeVisible();
  await expect(page.getByRole('checkbox',{name:/Unmatched Test/})).toBeDisabled();
  await page.getByRole('checkbox',{name:'Test Player 0',exact:true}).uncheck();
  await expect(page.getByText('17 Going · 2 waiting (excluded) · 15 selected')).toBeVisible();
  page.once('dialog',dialog=>dialog.dismiss());
  const go=page.getByRole('button',{name:rehearsal?'Import to yellow rehearsal':'Import to this tournament'});
  await go.click();
  expect(await page.evaluate(()=>window.spondFixture.actions.length)).toBe(2);
  page.once('dialog',dialog=>dialog.accept());
  await go.click();
  await expect(page.getByRole('status')).toContainText(rehearsal?'No live registrations changed':'15 added to this tournament');
  const data=await page.evaluate(()=>window.spondFixture);
  expect(data.actions[1].eventId).toBe('late');
  expect(data.actions[1].selectedStartTimestamp).toBe('2026-12-14T20:30:00Z');
  if(rehearsal){expect(data.actions.length).toBe(2);expect(data.rows.length).toBe(15);expect(data.rows.every(row=>row.paymentStatus==='simulated')).toBe(true);}
  else{expect(data.actions[2].eventId).toBe('late');expect(data.actions[2].selected.length).toBe(15);expect(data.actions[2].selected).not.toContain('attendee0');}
});
