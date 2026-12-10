import {test, expect} from '@playwright/test';

test('the yellow player advances from knockout to the full podium only on confirmed medal scores',async({page,baseURL})=>{
 await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(baseURL).origin?r.continue():r.abort());
 await page.addInitScript(()=>{window.__yellowPrize={stage:'knockout',finalPending:true}});
 await page.goto('/e2e/tournivalPublicHarness.html?kind=rehearsal-player&host-prize&medal-prize&acceptance=1');
 await expect(page.getByRole('heading',{name:'Knockout draw and results'})).toBeVisible();
 await expect(page.getByTestId('tournival-podium')).toHaveCount(0);
 await page.evaluate(()=>{window.__yellowPrize.finalPending=false});
 const podium=page.getByTestId('tournival-podium');
 await expect(podium).toBeVisible({timeout:19000});
 for (const medal of ['Gold','Silver','Bronze']) await expect(podium.getByRole('heading',{name:new RegExp('^'+medal+'$','i')})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Medal match results'})).toBeVisible();
});
