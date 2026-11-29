import {test,expect} from '@playwright/test';
for(const width of [390,1280]) test('player information '+width,async({page})=>{
 await page.setViewportSize({width,height:844});
 await page.goto('/e2e/tournivalPublicHarness.html?kind=player');
 await expect(page.getByText('Payment: paid')).toBeVisible();
 await page.getByRole('button',{name:'Event Info',exact:true}).click();
 await expect(page.getByText('No ball is worth a fall.',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Venue & Contact',exact:true}).click();
 await expect(page.getByText('Simulation Hall',{exact:true}).first()).toBeVisible();
 await page.getByRole('button',{name:'Fixtures',exact:true}).click();
 await expect(page.getByText(/8–5/)).toBeVisible();
});
