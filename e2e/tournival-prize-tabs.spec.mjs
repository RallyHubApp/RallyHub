import {test,expect} from '@playwright/test';

test('player sees a full late reveal, no public prize history, and returns to results',async({page})=>{
 test.setTimeout(65000);
 await page.addInitScript(()=>{window.__prizeTest={spotPrizeLive:true,spotPrizeWinners:[]}});
 await page.goto('/e2e/tournivalPublicHarness.html?kind=player');
 await expect(page.getByRole('heading',{name:'Live Spot Prize Draw'})).toBeVisible({timeout:18000});
 await page.getByRole('button',{name:'Results',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Live Spot Prize Draw'})).toHaveCount(0);
 await page.evaluate(()=>Object.assign(window.__prizeTest,{spotPrizeNumber:2,spotPrizeCandidateIds:['p1','p2'],
  spotPrizeWinners:[{playerId:'p1',at:new Date(Date.now()-20000).toISOString(),revealAt:new Date(Date.now()-16000).toISOString()}]}));
 await expect(page.getByText('Drum spinning…',{exact:true})).toBeVisible({timeout:20000});
 await expect(page.getByText('Names out of the hat · Prize 2',{exact:true})).toBeVisible();
 await expect(page.getByTestId('spot-prize-drum-name')).toHaveText('Test Player 2');
 await expect(page.getByTestId('spot-prize-drum-name')).toHaveText('Test Player 3');
 // A late viewer must still be spinning after the previous four-second window.
 await page.waitForTimeout(5100);
 await expect(page.getByText('Drum spinning…',{exact:true})).toBeVisible();
 await expect(page.getByText('Drum spinning…',{exact:true})).toHaveCount(0,{timeout:11000});
 await expect(page.getByRole('heading',{name:'Live Spot Prize Draw'})).toBeVisible();
 await expect(page.getByTestId('spot-prize-winner')).toHaveText('Test Player 2');
 await page.evaluate(()=>Object.assign(window.__prizeTest,{spotPrizeLive:false,spotPrizeWinners:[]}));
 await expect(page.getByRole('heading',{name:'Live Spot Prize Draw'})).toHaveCount(0,{timeout:20000});
 await expect(page.getByRole('heading',{name:'Tournament results',exact:true})).toBeVisible();
 await expect(page.getByText('Spot prize winners',{exact:true})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Prize Draw',exact:true})).toHaveCount(0);
});

test('handheld Medal view plays the active disc and then restores the podium',async({page})=>{
 await page.setViewportSize({width:390,height:820});
 await page.goto('/e2e/tournivalPublicHarness.html?kind=rehearsal-host&host-prize&medal-prize');
 await expect(page.getByTestId('tournival-podium')).toBeVisible();
 await page.evaluate(()=>window.__setHostPrize({live:true,spinIds:['p1','p2'],currentPrizeOperation:'winner-2',winners:[
  {playerId:'p15',operationId:'previous'},
  {playerId:'p1',operationId:'winner-2',at:new Date(Date.now()-18000).toISOString(),revealAt:new Date(Date.now()-14000).toISOString()},
 ]}));
 await expect(page.getByText('Drum spinning…',{exact:true})).toBeVisible({timeout:15000});
 await expect(page.getByText('Names out of the hat · Prize 2',{exact:true})).toBeVisible();
 await expect(page.getByTestId('spot-prize-drum-name')).toHaveText('Test Player 2');
 await expect(page.getByTestId('spot-prize-drum-name')).toHaveText('Test Player 3');
 await expect(page.getByTestId('tournival-podium')).toHaveCount(0);
 await expect(page.getByText('Drum spinning…',{exact:true})).toHaveCount(0,{timeout:11000});
 await expect(page.getByTestId('spot-prize-winner')).toHaveText('Test Player 2');
 await expect(page.getByText('Test Player 16',{exact:true})).toHaveCount(0);
 await page.evaluate(()=>window.__setHostPrize({live:false,winners:[{playerId:'p1'}]}));
 await page.getByRole('button',{name:'Refresh authoritative scores'}).click();
 await expect(page.getByTestId('tournival-podium')).toBeVisible();
 await expect(page.getByRole('heading',{name:'Live Spot Prize Draw'})).toHaveCount(0);
});
