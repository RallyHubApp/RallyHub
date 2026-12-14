import {test,expect} from '@playwright/test';
const prefix='http://127.0.0.1:5324', ranked=Array.from({length:15},(_,i)=>'player'+(15-i));
for(const [width,confirmed] of [[1280,false],[390,true]])test('yellow carries live order and retains the roster screen at '+width,async({page})=>{
 await page.setViewportSize({width,height:844});
 await page.route('**/*',route=>route.request().url().startsWith(prefix+'/')?route.continue():route.abort());
 await page.addInitScript(({ranked,confirmed})=>{
  if(!confirmed)localStorage.setItem('rallyhub:seed:live:seed-fixture',JSON.stringify({ids:ranked}));
  localStorage.setItem('rallyhub:seed:rehearsal:seed-fixture',JSON.stringify({ids:['yellow16',...ranked.slice().reverse()]}));
  localStorage.setItem('rallyhub:setup:rehearsal:seed-fixture',JSON.stringify({seedOrder:['yellow16',...ranked.slice().reverse()],seedOrderConfirmed:true}));
 },{ranked,confirmed});
 await page.goto(prefix+'/e2e/tournivalSeedHandoffHarness.html'+(confirmed?'?confirmed':''));
 await page.getByText('Testing & Admin',{exact:true}).click();
 await page.getByRole('button',{name:'Rehearse This Tournament'}).click();
 await expect(page.getByText(/1\. Fictional Player 15/)).toBeVisible();
 await expect(page.getByText(/16\. Rehearsal Player 16/)).toBeVisible();
 await page.getByRole('button',{name:'Check in all eligible players'}).click();
 await page.getByRole('button',{name:'Open rehearsal host controls'}).click();
 await page.getByRole('button',{name:'Confirm seed order',exact:true}).filter({has:page.locator('svg')}).click();
 await expect.poll(()=>page.evaluate(()=>window.fixture.writes.at(-1)?.state?.seedOrder)).toEqual([...ranked,'yellow16']);
 const fixture=await page.evaluate(()=>({calls:window.fixture.calls,original:JSON.parse(localStorage.getItem('rallyhub:seed:live:seed-fixture'))?.ids}));
 expect(fixture.calls).not.toContain('update_tournival');
 if(!confirmed)expect(fixture.original).toEqual(ranked);
});

