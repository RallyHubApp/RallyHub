import {test,expect} from '@playwright/test';
const prefix='http://127.0.0.1:5314';
for(const rehearsal of [false,true])test(rehearsal?'handheld yellow uses shared sign-in without a live write':'desktop Tournival uses shared sign-in and exact occurrence',async({page})=>{
  await page.setViewportSize(rehearsal?{width:390,height:844}:{width:1260,height:900});
  await page.route('**/*',route=>route.request().url().startsWith(prefix+'/')?route.continue():route.abort());
  await page.goto(prefix+'/e2e/tournivalSpondHarness.html'+(rehearsal?'?yellow=1':''));
  await page.getByRole('button',{name:'Import from Spond'}).click();
  await page.getByLabel('Spond Email').fill('fixture@example.invalid');
  await page.getByLabel('Spond Password').fill('fictional-test-value');
  await page.getByRole('button',{name:'Connect Spond'}).click();
  await page.getByRole('button',{name:/Test club/}).click();
  await page.getByRole('button',{name:/20:30/}).click();
  await expect(page.getByText('2 waiting-list members excluded from the playing roster.')).toBeVisible();
  await expect(page.getByRole('checkbox',{name:/Unmatched Test/})).toBeDisabled();
  await page.getByRole('checkbox',{name:'Include Test Player 0',exact:true}).uncheck();
  await page.getByRole('button',{name:'IMPORT 15 PLAYERS',exact:true}).click();
  await expect(page.getByText('Import complete',{exact:true})).toBeVisible();
  const data=await page.evaluate(()=>({fixture:window.spondFixture,stored:[sessionStorage.getItem('rallyhub_spond_token'),localStorage.getItem('rallyhub_spond_email')]}));
  expect(data.stored).toEqual([null,null]);const {actions,rows}=data.fixture;
  expect(actions[0]).toMatchObject({action:'tournival_spond_login',hasCredentials:true,hasSession:false});
  expect(actions[1]).toMatchObject({action:'tournival_spond_groups',hasCredentials:false,hasSession:true});
  expect(actions[3]).toMatchObject({eventId:'late',selectedStartTimestamp:'2026-12-14T20:30:00Z'});
  if(rehearsal){expect(actions.length).toBe(4);expect(rows.length).toBe(15);expect(rows.every(row=>row.paymentStatus==='simulated')).toBe(true);}
  else{expect(actions[4].eventId).toBe('late');expect(actions[4].selected.length).toBe(15);expect(actions[4].selected).not.toContain('attendee0');}
});
