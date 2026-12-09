import {test,expect} from '@playwright/test';
test('prize tab preserves results and follows new draws',async({page})=>{
 await page.addInitScript(()=>{window.__prizeTest={spotPrizeLive:true,spotPrizeWinners:[]}});
 await page.goto('/e2e/tournivalPublicHarness.html?kind=player');
 await expect(page.getByRole('heading',{name:'Live Spot Prize Draw'})).toBeVisible({timeout:20000});
 await page.getByRole('button',{name:'Results',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Live Spot Prize Draw'})).toHaveCount(0);
 await page.evaluate(()=>window.__prizeTest.spotPrizeWinners=[{playerId:'p1',revealAt:new Date(Date.now()+10000).toISOString()}]);
 await expect(page.getByRole('heading',{name:'Live Spot Prize Draw'})).toBeVisible({timeout:20000});
 await page.evaluate(()=>window.__prizeTest.spotPrizeLive=false);
 await expect(page.getByRole('heading',{name:'Live Spot Prize Draw'})).toHaveCount(0,{timeout:20000});
 await page.getByRole('button',{name:'Prize Draw',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Spot Prize Winners'})).toBeVisible();
 await expect(page.getByText('Prize 1: Test Player 2')).toBeVisible();
});
